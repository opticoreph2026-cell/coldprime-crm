import { NextResponse } from "next/server";
import { Prisma } from "@/lib/prisma/client/client";
import { prisma } from "@/lib/prisma";
import { getBranchFilter } from "@/lib/branch";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";
import { parseOr400, readJson } from "@/lib/validations";
import { approvalCreateSchema } from "@/lib/validations/phase5";
import { logAudit } from "@/lib/audit";
import { evaluateQuotationApprovalPolicy } from "@/lib/quotations/approvals";
import { notifyRecordUpdate } from "@/lib/notifications";

export async function GET(request: Request) {
  try {
    await requireRouteAccess(request, "GET");
    const branchFilter = await getBranchFilter();
    const { searchParams } = new URL(request.url);
    const quotationId = searchParams.get("quotationId") || undefined;
    const status = searchParams.get("status") || undefined;

    const rows = await prisma.approvalRequest.findMany({
      where: {
        ...branchFilter,
        ...(quotationId ? { quotationId } : {}),
        ...(status ? { status } : {}),
      },
      include: {
        quotation: { select: { id: true, quoteNumber: true, title: true, status: true } },
        requestedBy: { select: { id: true, name: true, email: true } },
        approver: { select: { id: true, name: true, email: true } },
      },
      orderBy: [{ createdAt: "desc" }],
      take: 100,
    });

    return NextResponse.json({ data: rows });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error listing approval requests:", error);
    return NextResponse.json({ error: "Failed to load approval requests" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireRouteAccess(request, "POST");
    const branchFilter = await getBranchFilter();

    const parsed = parseOr400(approvalCreateSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    const quotation = await prisma.quotation.findFirst({
      where: { id: body.quotationId, ...branchFilter, deletedAt: null },
      include: {
        revisions: { orderBy: [{ revisionNumber: "desc" }] },
      },
    });
    if (!quotation) {
      return NextResponse.json({ error: "Quotation not found" }, { status: 404 });
    }

    const activeRev =
      quotation.revisions.find((r) => r.revisionNumber === quotation.currentRevisionNumber) ??
      quotation.revisions[0];

    const branchProfile = await prisma.branchProfile.findUnique({
      where: { branchId: quotation.branchId },
    });

    const totals = (activeRev?.totals ?? {}) as {
      clientTotalBeforeDiscount?: string;
      totalDiscount?: string;
      netExclusive?: string;
      margin?: string;
    };

    const evalResult = evaluateQuotationApprovalPolicy(totals, {
      discountApprovalEnabled: branchProfile?.discountApprovalEnabled ?? false,
      maxAutoDiscountBps: branchProfile?.maxAutoDiscountBps ?? 2500,
      minAutoMarginBps: branchProfile?.minAutoMarginBps ?? 1500,
      poApprovalThreshold: Number(branchProfile?.poApprovalThreshold ?? 500000),
      approverRole: branchProfile?.approverRole ?? "HEAD_ADMIN",
    });

    const existingPending = await prisma.approvalRequest.findFirst({
      where: {
        quotationId: quotation.id,
        status: "PENDING",
      },
    });
    if (existingPending) {
      return NextResponse.json(
        { error: "An approval request is already pending for this quotation.", code: "ALREADY_PENDING" },
        { status: 409 }
      );
    }

    const created = await prisma.approvalRequest.create({
      data: {
        branchId: quotation.branchId,
        quotationId: quotation.id,
        type: body.type,
        status: "PENDING",
        requestedById: session.id,
        approverId: body.approverId || null,
        reason: body.reason,
        metrics: {
          revisionNumber: activeRev?.revisionNumber ?? quotation.currentRevisionNumber,
          discountBps: evalResult.discountBps,
          marginBps: evalResult.marginBps,
          netExclusive: evalResult.netExclusive,
          totalDiscount: evalResult.totalDiscount,
        } as unknown as Prisma.InputJsonValue,
      },
      include: {
        quotation: { select: { id: true, quoteNumber: true, title: true } },
        requestedBy: { select: { id: true, name: true } },
        approver: { select: { id: true, name: true } },
      },
    });

    // Notify explicit approver or branch/head admins
    let recipientIds: string[] = body.approverId ? [body.approverId] : [];
    if (recipientIds.length === 0) {
      const targetRole = branchProfile?.approverRole === "BRANCH_ADMIN" ? ["HEAD_ADMIN", "BRANCH_ADMIN"] : ["HEAD_ADMIN"];
      const managers = await prisma.user.findMany({
        where: {
          isActive: true,
          role: { in: targetRole as never },
          OR: [{ branchId: quotation.branchId }, { branchId: null }, { role: "HEAD_ADMIN" }],
        },
        select: { id: true },
      });
      recipientIds = managers.map((m) => m.id);
    }

    await notifyRecordUpdate({
      branchId: quotation.branchId,
      actorId: session.id,
      actorName: session.name,
      recipientIds,
      includeBranchAdminsFallback: true,
      type: "QUOTATION_APPROVAL_REQUESTED",
      severity: "warning",
      recordName: `${quotation.quoteNumber} — ${quotation.title}`,
      changeSummary: `requested ${body.type.replace(/_/g, " ")} approval on ${quotation.quoteNumber}: "${body.reason}"`,
      recordUrl: `/quotations/${quotation.id}`,
    });

    await logAudit({
      userId: session.id,
      branchId: quotation.branchId,
      action: "CREATE",
      entity: "approval_request",
      entityId: created.id,
      details: {
        quotationId: quotation.id,
        quoteNumber: quotation.quoteNumber,
        type: body.type,
        discountBps: evalResult.discountBps,
        marginBps: evalResult.marginBps,
      },
    });

    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error creating approval request:", error);
    return NextResponse.json({ error: "Failed to submit approval request" }, { status: 500 });
  }
}
