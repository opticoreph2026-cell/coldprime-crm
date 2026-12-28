import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@/lib/prisma/client/client";
import { getBranchFilter } from "@/lib/branch";
import { parseOr400, readJson } from "@/lib/validations";
import { quotationRevisionActionSchema } from "@/lib/validations/phase4";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";
import { logAudit } from "@/lib/audit";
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
    const branchFilter = await getBranchFilter();
    const canViewCost = session.capabilities.has("cost.view");
    const canViewMargin = session.capabilities.has("margin.view");
    const { id } = await params;

    const existing = await prisma.quotation.findFirst({
      where: { id, ...branchFilter, deletedAt: null },
      include: {
        revisions: {
          orderBy: [{ revisionNumber: "desc" }],
          include: {
            optionGroups: { orderBy: [{ sortOrder: "asc" }] },
            lines: { orderBy: [{ sortOrder: "asc" }] },
          },
        },
      },
    });

    if (!existing) {
      return NextResponse.json({ error: "Quotation not found" }, { status: 404 });
    }

    const parsed = parseOr400(quotationRevisionActionSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    const targetRevNumber = body.revisionNumber ?? existing.currentRevisionNumber;
    const sourceRevision =
      existing.revisions.find((r) => r.revisionNumber === targetRevNumber) ??
      existing.revisions[0];

    if (!sourceRevision) {
      return NextResponse.json({ error: "Source revision not found" }, { status: 404 });
    }

    // Cost guard for users without cost.view
    if (!canViewCost && body.lines) {
      const existingLineMap = new Map(sourceRevision.lines.map((l) => [l.id, l]));
      for (const l of body.lines) {
        const prev = l.id ? existingLineMap.get(l.id) : undefined;
        const matVal = Number(l.internalMaterialUnitCost);
        const labVal = Number(l.internalLaborUnitCost);
        const matChanged = prev
          ? matVal !== 0 && matVal !== Number(prev.internalMaterialUnitCost)
          : matVal > 0;
        const labChanged = prev
          ? labVal !== 0 && labVal !== Number(prev.internalLaborUnitCost)
          : labVal > 0;
        if (
          matChanged ||
          labChanged ||
          l.materialMarkupBpsOverride !== undefined ||
          l.laborMarkupBpsOverride !== undefined
        ) {
          return NextResponse.json(
            { error: "Forbidden: cost.view capability required to modify cost or markup fields" },
            { status: 403 }
          );
        }
      }
    }

    if (body.action === "save" && sourceRevision.isFrozen) {
      return NextResponse.json(
        {
          error: "This revision is frozen and read-only. Create a new revision to make edits.",
          code: "REVISION_FROZEN",
        },
        { status: 409 }
      );
    }

    // Preload ItemMaster defaults if any line references itemMasterId without explicit cost permission
    const referencedItemIds = Array.from(
      new Set((body.lines ?? []).map((l) => l.itemMasterId).filter((v): v is string => Boolean(v)))
    );
    const itemDefaultsMap = new Map<
      string,
      { defaultMaterialCost: string; defaultLaborCost: string; defaultLeadTimeDays: number | null }
    >();
    if (referencedItemIds.length > 0) {
      const items = await prisma.itemMaster.findMany({
        where: { id: { in: referencedItemIds }, branchId: existing.branchId, deletedAt: null },
        select: {
          id: true,
          defaultMaterialCost: true,
          defaultLaborCost: true,
          defaultLeadTimeDays: true,
        },
      });
      for (const item of items) {
        itemDefaultsMap.set(item.id, {
          defaultMaterialCost: item.defaultMaterialCost ? String(item.defaultMaterialCost) : "0",
          defaultLaborCost: item.defaultLaborCost ? String(item.defaultLaborCost) : "0",
          defaultLeadTimeDays: item.defaultLeadTimeDays ?? null,
        });
      }
    }

    const baseProfile = normalizeStoredProfile(sourceRevision.pricingProfile);
    const normalizedExtraDiscount =
      body.extraDiscount !== undefined
        ? finalizeMoneyString(String(body.extraDiscount), { decimals: 2, padDecimals: true }) || "0.00"
        : baseProfile.extraDiscount;

    const mergedProfile = {
      ...baseProfile,
      ...(body.applyClientDiscount !== undefined && {
        applyClientDiscount: body.applyClientDiscount,
      }),
      extraDiscount: normalizedExtraDiscount,
      ...(body.vatRateBps !== undefined && { vatRateBps: body.vatRateBps }),
      ...(body.vatDisplayMode !== undefined && { vatDisplayMode: body.vatDisplayMode }),
      ...(body.roundingMode !== undefined && { roundingMode: body.roundingMode }),
      ...(body.sections !== undefined && { sections: body.sections }),
    };

    const result = await prisma.$transaction(async (tx) => {
      if (body.action === "freeze" && sourceRevision.isFrozen) {
        const recomputed = await recomputeAndPersistRevision(
          tx,
          sourceRevision.id,
          existing.branchId,
          normalizeStoredProfile(sourceRevision.pricingProfile)
        );
        return {
          blocked: false as const,
          revision: recomputed.revision,
          findings: recomputed.findings,
        };
      }

      let targetRevisionId = sourceRevision.id;
      let targetRevNum = sourceRevision.revisionNumber;
      const oldLineMap = new Map(sourceRevision.lines.map((l) => [l.id, l]));
      const oldGroupIdToNewId = new Map<string, string>();

      if (body.action === "new_revision") {
        const maxRev = Math.max(...existing.revisions.map((r) => r.revisionNumber), 0);
        targetRevNum = maxRev + 1;
        const createdRev = await tx.quotationRevision.create({
          data: {
            quotationId: existing.id,
            revisionNumber: targetRevNum,
            label: body.label?.trim() || `Rev ${targetRevNum}`,
            pricingProfile: mergedProfile as unknown as Prisma.InputJsonValue,
            createdById: session.id,
          },
        });
        targetRevisionId = createdRev.id;

        const groupsToCreate = body.optionGroups ?? sourceRevision.optionGroups;
        for (let i = 0; i < groupsToCreate.length; i++) {
          const g = groupsToCreate[i];
          const newGroup = await tx.quotationOptionGroup.create({
            data: {
              revisionId: targetRevisionId,
              name: g.name,
              sortOrder: g.sortOrder ?? i,
              isSelected: g.isSelected,
            },
          });
          if (g.id) oldGroupIdToNewId.set(g.id, newGroup.id);
        }

        if (!body.lines) {
          await tx.quotationLine.createMany({
            data: sourceRevision.lines.map((l, idx) => ({
              revisionId: targetRevisionId,
              optionGroupId: l.optionGroupId ? oldGroupIdToNewId.get(l.optionGroupId) ?? null : null,
              sortOrder: idx,
              section: l.section,
              category: l.category,
              subcategory: l.subcategory,
              area: l.area,
              description: l.description,
              quantity: String(l.quantity),
              unit: l.unit,
              equipmentType: l.equipmentType,
              internalMaterialUnitCost: String(l.internalMaterialUnitCost),
              internalLaborUnitCost: String(l.internalLaborUnitCost),
              supplier: l.supplier,
              leadTimeDays: l.leadTimeDays,
              itemMasterId: l.itemMasterId,
              vendorId: l.vendorId,
              brand: l.brand,
              priceBookEntryId: l.priceBookEntryId,
              materialMarkupBpsOverride: l.materialMarkupBpsOverride,
              laborMarkupBpsOverride: l.laborMarkupBpsOverride,
            })),
          });
        }

        await tx.quotation.update({
          where: { id: existing.id },
          data: {
            currentRevisionNumber: targetRevNum,
            ...(body.vatDisplayMode !== undefined && { vatDisplayMode: body.vatDisplayMode }),
            version: { increment: 1 },
          },
        });
      } else {
        // action === "save"
        if (body.label !== undefined) {
          await tx.quotationRevision.update({
            where: { id: targetRevisionId },
            data: { label: body.label?.trim() || null },
          });
        }

        if (body.optionGroups !== undefined) {
          // Clear group links before replacing groups
          await tx.quotationLine.updateMany({
            where: { revisionId: targetRevisionId },
            data: { optionGroupId: null },
          });
          await tx.quotationOptionGroup.deleteMany({
            where: { revisionId: targetRevisionId },
          });
          for (let i = 0; i < body.optionGroups.length; i++) {
            const g = body.optionGroups[i];
            const createdGroup = await tx.quotationOptionGroup.create({
              data: {
                revisionId: targetRevisionId,
                name: g.name,
                sortOrder: g.sortOrder ?? i,
                isSelected: g.isSelected,
              },
            });
            if (g.id) oldGroupIdToNewId.set(g.id, createdGroup.id);
          }
        } else {
          for (const g of sourceRevision.optionGroups) {
            oldGroupIdToNewId.set(g.id, g.id);
          }
        }
      }

      if (body.lines !== undefined) {
        await tx.quotationLine.deleteMany({ where: { revisionId: targetRevisionId } });
        if (body.lines.length > 0) {
          await tx.quotationLine.createMany({
            data: body.lines.map((line, index) => {
              const prev = line.id ? oldLineMap.get(line.id) : undefined;
              const masterDef = line.itemMasterId ? itemDefaultsMap.get(line.itemMasterId) : undefined;
              const qtyNormalized =
                finalizeMoneyString(String(line.quantity), { decimals: 4 }) || "0";
              const matCost = canViewCost
                ? finalizeMoneyString(String(line.internalMaterialUnitCost), {
                    decimals: 2,
                    padDecimals: true,
                  }) || "0.00"
                : prev
                ? String(prev.internalMaterialUnitCost)
                : masterDef?.defaultMaterialCost ?? "0.00";
              const labCost = canViewCost
                ? finalizeMoneyString(String(line.internalLaborUnitCost), {
                    decimals: 2,
                    padDecimals: true,
                  }) || "0.00"
                : prev
                ? String(prev.internalLaborUnitCost)
                : masterDef?.defaultLaborCost ?? "0.00";

              return {
                revisionId: targetRevisionId,
                optionGroupId: line.optionGroupId
                  ? oldGroupIdToNewId.get(line.optionGroupId) ?? null
                  : null,
                sortOrder: index,
                section: line.section.trim(),
                category: line.category.trim(),
                subcategory: line.subcategory?.trim() || null,
                area: line.area?.trim() || null,
                description: line.description.trim(),
                quantity: qtyNormalized,
                unit: line.unit.trim(),
                equipmentType: line.equipmentType?.trim() || null,
                internalMaterialUnitCost: matCost,
                internalLaborUnitCost: labCost,
                supplier: canViewCost ? line.supplier?.trim() || null : prev?.supplier ?? null,
                leadTimeDays: line.leadTimeDays ?? masterDef?.defaultLeadTimeDays ?? null,
                itemMasterId: line.itemMasterId || null,
                vendorId: canViewCost ? line.vendorId || null : prev?.vendorId ?? null,
                brand: line.brand?.trim() || null,
                priceBookEntryId: canViewCost
                  ? line.priceBookEntryId || null
                  : prev?.priceBookEntryId ?? null,
                materialMarkupBpsOverride: canViewCost
                  ? line.materialMarkupBpsOverride ?? null
                  : prev?.materialMarkupBpsOverride ?? null,
                laborMarkupBpsOverride: canViewCost
                  ? line.laborMarkupBpsOverride ?? null
                  : prev?.laborMarkupBpsOverride ?? null,
              };
            }),
          });
        }
      }

      if (body.vatDisplayMode !== undefined && (body.action === "save" || body.action === "freeze")) {
        await tx.quotation.update({
          where: { id: existing.id },
          data: { vatDisplayMode: body.vatDisplayMode, version: { increment: 1 } },
        });
      }

      const recomputed = await recomputeAndPersistRevision(
        tx,
        targetRevisionId,
        existing.branchId,
        mergedProfile
      );

      if (existing.opportunityId) {
        await syncOpportunityEstimatedValueFromQuotes(tx, existing.opportunityId);
      }

      if (body.action === "freeze") {
        const hasBlocking = recomputed.findings.some(
          (f) => f.blocking || f.severity === "error"
        );
        if (hasBlocking) {
          return {
            blocked: true as const,
            revision: recomputed.revision,
            findings: recomputed.findings,
          };
        }
        const branchProf = await tx.branchProfile.findUnique({
          where: { branchId: existing.branchId },
          select: { termsTitle: true, termsItems: true },
        });
        const frozen = await tx.quotationRevision.update({
          where: { id: targetRevisionId },
          data: {
            isFrozen: true,
            ...(branchProf
              ? {
                  termsSnapshot: {
                    termsTitle: branchProf.termsTitle,
                    termsItems: branchProf.termsItems,
                  } as unknown as Prisma.InputJsonValue,
                }
              : {}),
          },
          include: {
            optionGroups: { orderBy: [{ sortOrder: "asc" }] },
            lines: { orderBy: [{ sortOrder: "asc" }] },
          },
        });
        return {
          blocked: false as const,
          revision: frozen,
          findings: recomputed.findings,
        };
      }

      return {
        blocked: false as const,
        revision: recomputed.revision,
        findings: recomputed.findings,
      };
    });

    if (result.blocked) {
      return NextResponse.json(
        {
          error: "Cannot freeze revision while blocking linter errors exist.",
          ...(result.revision
            ? {
                activeRevision: projectQuotationRevisionForViewer(
                  result.revision as unknown as RawQuotationRevision,
                  { canViewCost, canViewMargin }
                ),
              }
            : {}),
          findings: result.findings,
        },
        { status: 422 }
      );
    }

    await logAudit({
      userId: session.id,
      branchId: existing.branchId,
      action: body.action === "freeze" ? "FREEZE_REVISION" : body.action === "new_revision" ? "NEW_REVISION" : "UPDATE_REVISION",
      entity: "quotation",
      entityId: existing.id,
      details: {
        quoteNumber: existing.quoteNumber,
        revisionNumber: result.revision.revisionNumber,
        lineCount: result.revision.lines.length,
        label: `${existing.quoteNumber} rev ${result.revision.revisionNumber}`,
      },
    });

    return NextResponse.json({
      activeRevision: projectQuotationRevisionForViewer(
        result.revision as unknown as RawQuotationRevision,
        { canViewCost, canViewMargin }
      ),
      findings: result.findings,
    });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error updating quotation revision:", error);
    return NextResponse.json({ error: "Failed to save revision" }, { status: 500 });
  }
}
