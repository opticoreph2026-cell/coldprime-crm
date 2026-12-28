import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getBranchFilter } from "@/lib/branch";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";
import { logAudit } from "@/lib/audit";
import { parseBoqWorkbookBuffer, type BoqRowInput } from "@/lib/quotations/boq-excel";
import { normalizeStoredProfile } from "@/lib/quotations/defaults";
import { finalizeMoneyString } from "@/lib/format-number";
import {
  projectQuotationRevisionForViewer,
  recomputeAndPersistRevision,
  type RawQuotationRevision,
} from "@/lib/quotations/project";
import { syncOpportunityEstimatedValueFromQuotes } from "@/lib/sales-automation";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireRouteAccess(request, "POST");
    if (!session.capabilities.has("crm.write")) {
      return NextResponse.json(
        { error: "Forbidden: crm.write capability required to import BOQ lines" },
        { status: 403 }
      );
    }
    const branchFilter = await getBranchFilter();
    const canViewCost = session.capabilities.has("cost.view");
    const canViewMargin = session.capabilities.has("margin.view");
    const { id } = await params;

    const existing = await prisma.quotation.findFirst({
      where: { id, ...branchFilter, deletedAt: null },
      include: {
        revisions: { orderBy: [{ revisionNumber: "desc" }] },
      },
    });
    if (!existing) {
      return NextResponse.json({ error: "Quotation not found" }, { status: 404 });
    }

    const contentType = request.headers.get("content-type") || "";
    let rows: BoqRowInput[] = [];
    let parseErrors: { row: number; reason: string }[] = [];
    let revisionNumber = existing.currentRevisionNumber;
    let replaceExisting = false;

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const file = formData.get("file");
      const revRaw = formData.get("revisionNumber");
      const replaceRaw = formData.get("replaceExisting");
      if (revRaw) revisionNumber = parseInt(String(revRaw), 10) || revisionNumber;
      if (replaceRaw === "true") replaceExisting = true;
      if (!(file instanceof File)) {
        return NextResponse.json({ error: "Excel file is required" }, { status: 400 });
      }
      const buf = Buffer.from(await file.arrayBuffer());
      const parsed = await parseBoqWorkbookBuffer(buf);
      rows = parsed.rows;
      parseErrors = parsed.errors;
    } else {
      const body = (await request.json().catch(() => null)) as {
        rows?: BoqRowInput[];
        revisionNumber?: number;
        replaceExisting?: boolean;
      } | null;
      if (!body || !Array.isArray(body.rows)) {
        return NextResponse.json({ error: "rows array is required" }, { status: 400 });
      }
      rows = body.rows;
      if (body.revisionNumber) revisionNumber = body.revisionNumber;
      if (body.replaceExisting) replaceExisting = true;
    }

    if (rows.length === 0) {
      return NextResponse.json(
        { error: "No valid BOQ rows found in workbook", parseErrors },
        { status: 400 }
      );
    }

    if (
      !canViewCost &&
      rows.some(
        (r) =>
          Number(r.internalMaterialUnitCost || 0) > 0 ||
          Number(r.internalLaborUnitCost || 0) > 0 ||
          Boolean(r.supplier)
      )
    ) {
      return NextResponse.json(
        { error: "Forbidden: cost.view capability required to import unit cost or supplier columns" },
        { status: 403 }
      );
    }

    const revision =
      existing.revisions.find((r) => r.revisionNumber === revisionNumber) ??
      existing.revisions[0];
    if (!revision) {
      return NextResponse.json({ error: "Target revision not found" }, { status: 404 });
    }
    if (revision.isFrozen) {
      return NextResponse.json(
        {
          error: "Target revision is frozen. Create a new revision before importing BOQ rows.",
          code: "REVISION_FROZEN",
        },
        { status: 409 }
      );
    }

    const profile = normalizeStoredProfile(revision.pricingProfile);

    const recomputed = await prisma.$transaction(async (tx) => {
      let startOrder = 0;
      if (replaceExisting) {
        await tx.quotationLine.deleteMany({ where: { revisionId: revision.id } });
      } else {
        startOrder = await tx.quotationLine.count({ where: { revisionId: revision.id } });
      }

      await tx.quotationLine.createMany({
        data: rows.map((row, idx) => ({
          revisionId: revision.id,
          sortOrder: startOrder + idx,
          section: String(row.section || "General Requirements").trim(),
          category: String(row.category || "General Requirements").trim(),
          subcategory: row.subcategory ? String(row.subcategory).trim() : null,
          area: row.area ? String(row.area).trim() : null,
          description: String(row.description).trim(),
          quantity: finalizeMoneyString(String(row.quantity ?? "1"), { decimals: 4 }) || "0",
          unit: String(row.unit || "lot").trim(),
          equipmentType: row.equipmentType ? String(row.equipmentType).trim() : null,
          internalMaterialUnitCost: canViewCost
            ? finalizeMoneyString(String(row.internalMaterialUnitCost ?? "0"), {
                decimals: 2,
                padDecimals: true,
              }) || "0.00"
            : "0.00",
          internalLaborUnitCost: canViewCost
            ? finalizeMoneyString(String(row.internalLaborUnitCost ?? "0"), {
                decimals: 2,
                padDecimals: true,
              }) || "0.00"
            : "0.00",
          supplier: canViewCost && row.supplier ? String(row.supplier).trim() : null,
          leadTimeDays:
            typeof row.leadTimeDays === "number" && Number.isInteger(row.leadTimeDays)
              ? row.leadTimeDays
              : null,
        })),
      });

      const res = await recomputeAndPersistRevision(tx, revision.id, existing.branchId, profile);
      if (existing.opportunityId) {
        await syncOpportunityEstimatedValueFromQuotes(tx, existing.opportunityId);
      }
      return res;
    });

    await logAudit({
      userId: session.id,
      branchId: existing.branchId,
      action: "IMPORT_BOQ",
      entity: "quotation",
      entityId: existing.id,
      details: {
        quoteNumber: existing.quoteNumber,
        revisionNumber: revision.revisionNumber,
        importedCount: rows.length,
        replaceExisting,
        label: `${existing.quoteNumber} rev ${revision.revisionNumber} (+${rows.length} lines)`,
      },
    });

    return NextResponse.json({
      importedCount: rows.length,
      parseErrors,
      activeRevision: projectQuotationRevisionForViewer(
        recomputed.revision as unknown as RawQuotationRevision,
        { canViewCost, canViewMargin }
      ),
      findings: recomputed.findings,
    });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error importing BOQ:", error);
    return NextResponse.json({ error: "Failed to import BOQ workbook" }, { status: 500 });
  }
}
