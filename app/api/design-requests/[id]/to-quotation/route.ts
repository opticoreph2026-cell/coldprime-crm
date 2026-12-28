import { NextResponse } from "next/server";
import { Prisma } from "@/lib/prisma/client/client";
import { prisma } from "@/lib/prisma";
import { getBranchFilter } from "@/lib/branch";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";
import { allocateDocumentNumber } from "@/lib/sequence";
import { buildDefaultPricingProfile } from "@/lib/quotations/defaults";
import { recomputeAndPersistRevision } from "@/lib/quotations/project";
import { logAudit } from "@/lib/audit";

/**
 * Generates a commercial Quotation draft directly from a DesignRequest's equipment schedule.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireRouteAccess(request, "POST");
    const branchFilter = await getBranchFilter();
    const { id } = await params;

    const designReq = await prisma.designRequest.findFirst({
      where: { id, ...branchFilter, deletedAt: null },
      include: {
        scheduleItems: {
          orderBy: [{ sortOrder: "asc" }],
          include: {
            itemMaster: {
              select: { id: true, defaultMaterialCost: true, defaultLaborCost: true },
            },
          },
        },
      },
    });
    if (!designReq) {
      return NextResponse.json({ error: "Design request not found" }, { status: 404 });
    }
    if (designReq.scheduleItems.length === 0) {
      return NextResponse.json(
        { error: "Add at least one equipment schedule line before creating a Quotation." },
        { status: 400 }
      );
    }

    const quotation = await prisma.$transaction(async (tx) => {
      const alloc = await allocateDocumentNumber("quote:CEC", tx);
      const profile = buildDefaultPricingProfile();

      const createdQuote = await tx.quotation.create({
        data: {
          branchId: designReq.branchId,
          quoteNumber: alloc.number,
          title: `${designReq.title} (${designReq.requestNumber})`,
          opportunityId: designReq.opportunityId,
          companyId: designReq.companyId,
          ownerId: session.id,
          status: "DRAFT",
          currentRevisionNumber: 1,
          revisions: {
            create: {
              revisionNumber: 1,
              label: `Generated from ${designReq.requestNumber}`,
              pricingProfile: profile as unknown as Prisma.InputJsonValue,
              createdById: session.id,
            },
          },
        },
        include: { revisions: true },
      });

      const rev = createdQuote.revisions[0];
      await tx.quotationLine.createMany({
        data: designReq.scheduleItems.map((item, idx) => ({
          revisionId: rev.id,
          sortOrder: idx,
          section: item.area || "General Requirements",
          category: "A. EQUIPMENT",
          area: item.area || null,
          description: `[${item.tagCode}] ${item.description}`,
          quantity: Number(item.quantity),
          unit: item.unit || "unit",
          equipmentType: item.equipmentType || "VRV",
          itemMasterId: item.itemMasterId,
          internalMaterialUnitCost:
            item.estimatedUnitCost !== null
              ? Number(item.estimatedUnitCost)
              : Number(item.itemMaster?.defaultMaterialCost ?? 0),
          internalLaborUnitCost: Number(item.itemMaster?.defaultLaborCost ?? 0),
        })),
      });

      await recomputeAndPersistRevision(tx, rev.id, designReq.branchId, profile);
      return createdQuote;
    });

    await logAudit({
      userId: session.id,
      branchId: designReq.branchId,
      action: "CREATE",
      entity: "quotation",
      entityId: quotation.id,
      details: {
        quoteNumber: quotation.quoteNumber,
        fromDesignRequest: designReq.requestNumber,
      },
    });

    return NextResponse.json(quotation, { status: 201 });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error converting design schedule to quotation:", error);
    return NextResponse.json({ error: "Failed to convert design schedule" }, { status: 500 });
  }
}
