import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getBranchFilter } from "@/lib/branch";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";
import { buildBoqWorkbookBuffer } from "@/lib/quotations/boq-excel";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const viewer = await requireRouteAccess(request, "GET");
    const branchFilter = await getBranchFilter();
    const includeCost = viewer.capabilities.has("cost.view");
    const { id } = await params;

    const { searchParams } = new URL(request.url);
    const revParam = searchParams.get("revision");

    const quotation = await prisma.quotation.findFirst({
      where: { id, ...branchFilter, deletedAt: null },
      include: {
        revisions: {
          orderBy: [{ revisionNumber: "desc" }],
          include: {
            lines: { orderBy: [{ sortOrder: "asc" }] },
          },
        },
      },
    });

    if (!quotation) {
      return NextResponse.json({ error: "Quotation not found" }, { status: 404 });
    }

    const revNumber = revParam
      ? parseInt(revParam, 10) || quotation.currentRevisionNumber
      : quotation.currentRevisionNumber;

    const revision =
      quotation.revisions.find((r) => r.revisionNumber === revNumber) ??
      quotation.revisions[0];

    if (!revision) {
      return NextResponse.json({ error: "No revision found to export" }, { status: 404 });
    }

    const buffer = await buildBoqWorkbookBuffer({
      quoteNumber: quotation.quoteNumber,
      title: quotation.title,
      revisionNumber: revision.revisionNumber,
      includeCost,
      rows: revision.lines.map((line) => ({
        section: line.section,
        category: line.category,
        subcategory: line.subcategory,
        area: line.area,
        description: line.description,
        quantity: String(line.quantity),
        unit: line.unit,
        equipmentType: line.equipmentType,
        internalMaterialUnitCost: includeCost ? String(line.internalMaterialUnitCost) : "0",
        internalLaborUnitCost: includeCost ? String(line.internalLaborUnitCost) : "0",
        supplier: includeCost ? line.supplier : null,
        leadTimeDays: line.leadTimeDays,
        clientUnitPrice: String(line.clientUnitPrice),
        clientLineTotal: String(line.clientLineTotal),
      })),
    });

    const filename = `${quotation.quoteNumber}-rev${revision.revisionNumber}-boq.xlsx`;
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error exporting BOQ:", error);
    return NextResponse.json({ error: "Failed to export BOQ workbook" }, { status: 500 });
  }
}
