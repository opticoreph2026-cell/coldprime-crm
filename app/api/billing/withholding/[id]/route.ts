import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getBranchFilter } from "@/lib/branch";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";
import { parseOr400, readJson } from "@/lib/validations";
import { withholdingUpdateSchema } from "@/lib/validations/phase6";
import { toDateOrNull } from "@/lib/opportunities/util";
import { logAudit } from "@/lib/audit";

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireRouteAccess(request, "PUT");
    const branchFilter = await getBranchFilter();
    const { id } = await params;

    const existing = await prisma.withholdingTaxRecord.findFirst({
      where: { id, ...branchFilter },
    });
    if (!existing) {
      return NextResponse.json({ error: "Form 2307 record not found" }, { status: 404 });
    }

    const parsed = parseOr400(withholdingUpdateSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    const updated = await prisma.withholdingTaxRecord.update({
      where: { id },
      data: {
        ...(body.certificateNumber !== undefined && {
          certificateNumber: body.certificateNumber?.trim() || null,
        }),
        ...(body.status !== undefined && { status: body.status }),
        ...(body.receivedDate !== undefined && {
          receivedDate: body.receivedDate ? toDateOrNull(body.receivedDate) : null,
        }),
        ...(body.notes !== undefined && { notes: body.notes?.trim() || null }),
      },
    });

    await logAudit({
      userId: session.id,
      branchId: existing.branchId,
      action: "UPDATE",
      entity: "withholding_tax_record",
      entityId: id,
      details: { status: updated.status, certificateNumber: updated.certificateNumber },
    });

    return NextResponse.json({
      ...updated,
      taxBase: Number(updated.taxBase),
      taxWithheld: Number(updated.taxWithheld),
    });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error updating 2307 CWT record:", error);
    return NextResponse.json({ error: "Failed to update Form 2307 record" }, { status: 500 });
  }
}
