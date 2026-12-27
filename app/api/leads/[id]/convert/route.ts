import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getBranchFilter } from "@/lib/branch";
import { parseOr400, readJson } from "@/lib/validations";
import { leadConvertSchema } from "@/lib/validations/lead";
import { convertLeadInTransaction, LeadConversionError } from "@/lib/leads/convert";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";
import { notifyRecordUpdate } from "@/lib/notifications";

/**
 * Atomically convert a Lead (Inquiry) into Account + Contact + Opportunity.
 * All writes run in one interactive transaction: if any step fails, nothing
 * is persisted. Returns 409 with `duplicates` when an account match is found
 * and the caller has not linked an account or set confirmDuplicate.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireRouteAccess(request, "POST");
    const branchFilter = await getBranchFilter();
    const { id } = await params;

    const lead = await prisma.lead.findFirst({
      where: { id, ...branchFilter, deletedAt: null },
      select: { id: true, branchId: true },
    });
    if (!lead) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const parsed = parseOr400(leadConvertSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;

    const result = await prisma.$transaction((tx) =>
      convertLeadInTransaction(tx, {
        leadId: id,
        branchId: lead.branchId,
        userId: session.id,
        input: parsed.data,
      })
    );

    await notifyRecordUpdate({
      branchId: lead.branchId,
      actorId: session.id,
      actorName: session.name,
      type: "LEAD_CONVERTED",
      severity: "info",
      recordName: result.company.name || "Converted Lead",
      changeSummary: "Lead converted to Opportunity",
      recordUrl: `/opportunities/${result.opportunity.id}`,
    });

    const assignedOwnerId = parsed.data.opportunity?.ownerId;
    if (assignedOwnerId && assignedOwnerId !== session.id) {
      await notifyRecordUpdate({
        branchId: lead.branchId,
        actorId: session.id,
        actorName: session.name,
        recipientIds: [assignedOwnerId],
        includeBranchAdminsFallback: false,
        type: "OPPORTUNITY_ASSIGNED",
        severity: "info",
        recordName: result.company.name || "Converted Opportunity",
        changeSummary: "assigned converted Opportunity to you",
        recordUrl: `/opportunities/${result.opportunity.id}`,
      });
    }

    return NextResponse.json({ success: true, ...result }, { status: 201 });
  } catch (error) {
    if (error instanceof LeadConversionError) {
      return NextResponse.json(
        {
          error: error.message,
          code: error.code,
          ...(error.duplicates ? { duplicates: error.duplicates } : {}),
        },
        { status: error.status }
      );
    }
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error converting lead:", error);
    return NextResponse.json({ error: "Failed to convert lead" }, { status: 500 });
  }
}
