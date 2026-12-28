import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getBranchFilter } from "@/lib/branch";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";
import { parseOr400, readJson } from "@/lib/validations";
import { approvalDecisionSchema } from "@/lib/validations/phase5";
import { logAudit } from "@/lib/audit";
import { notifyRecordUpdate } from "@/lib/notifications";

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireRouteAccess(request, "PUT");
    const branchFilter = await getBranchFilter();
    const { id } = await params;

    const existing = await prisma.approvalRequest.findFirst({
      where: { id, ...branchFilter },
      include: {
        quotation: { select: { id: true, quoteNumber: true, title: true } },
      },
    });
    if (!existing) {
      return NextResponse.json({ error: "Approval request not found" }, { status: 404 });
    }
    if (existing.status !== "PENDING") {
      return NextResponse.json(
        { error: `Approval request was already ${existing.status.toLowerCase()}.` },
        { status: 409 }
      );
    }

    const parsed = parseOr400(approvalDecisionSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const { decision, decisionNotes } = parsed.data;

    // Enforce approver role from branch profile when configured as HEAD_ADMIN only
    const branchProfile = await prisma.branchProfile.findUnique({
      where: { branchId: existing.branchId },
      select: { approverRole: true },
    });
    if (
      decision !== "CANCELLED" &&
      branchProfile?.approverRole === "HEAD_ADMIN" &&
      session.role !== "HEAD_ADMIN"
    ) {
      return NextResponse.json(
        { error: "Forbidden: Head Admin approval is required for this branch policy." },
        { status: 403 }
      );
    }

    const now = new Date();
    const updated = await prisma.$transaction(async (tx) => {
      const reqRow = await tx.approvalRequest.update({
        where: { id },
        data: {
          status: decision,
          approverId: session.id,
          decisionNotes: decisionNotes?.trim() || null,
          decidedAt: now,
        },
        include: {
          quotation: { select: { id: true, quoteNumber: true, title: true } },
          requestedBy: { select: { id: true, name: true } },
          approver: { select: { id: true, name: true } },
        },
      });

      if (decision === "APPROVED" && existing.quotationId) {
        await tx.quotation.update({
          where: { id: existing.quotationId },
          data: {
            approvedAt: now,
            approvedById: session.id,
            version: { increment: 1 },
          },
        });
      }

      return reqRow;
    });

    await notifyRecordUpdate({
      branchId: existing.branchId,
      actorId: session.id,
      actorName: session.name,
      recipientIds: [existing.requestedById],
      includeBranchAdminsFallback: false,
      type: `QUOTATION_APPROVAL_${decision}`,
      severity: decision === "APPROVED" ? "info" : "warning",
      recordName: existing.quotation?.quoteNumber ?? "Approval Request",
      changeSummary: `${decision.toLowerCase()} approval request${existing.quotation ? ` for ${existing.quotation.quoteNumber}` : ""}${decisionNotes ? `: "${decisionNotes}"` : ""}`,
      recordUrl: existing.quotationId ? `/quotations/${existing.quotationId}` : "/admin/company-setup",
    });

    await logAudit({
      userId: session.id,
      branchId: existing.branchId,
      action: "UPDATE",
      entity: "approval_request",
      entityId: id,
      details: {
        decision,
        decisionNotes: decisionNotes || null,
        quotationId: existing.quotationId,
        quoteNumber: existing.quotation?.quoteNumber,
      },
    });

    return NextResponse.json(updated);
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error updating approval request:", error);
    return NextResponse.json({ error: "Failed to record approval decision" }, { status: 500 });
  }
}
