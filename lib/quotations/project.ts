import type { PriceBookEntry, PricingProfile, QuoteLine } from "@/lib/pricing/types";
import { divide, formatDecimal, isZero, parseDecimal, parseQuantity } from "@/lib/pricing/decimal";
import { normalizeStoredProfile, runQuotationPricing } from "@/lib/quotations/defaults";
import type { Prisma } from "@/lib/prisma/client/client";

function computeDecimalUnitPrice(totalStr: string, qtyStr: string): string {
  const qty = parseQuantity(qtyStr);
  if (isZero(qty)) return "0.00";
  return formatDecimal(divide(parseDecimal(totalStr), qty), 2);
}

export interface QuotationAccess {
  canViewCost: boolean;
  canViewMargin: boolean;
}

export interface RawQuotationLine {
  id: string;
  revisionId: string;
  optionGroupId: string | null;
  sortOrder: number;
  section: string;
  category: string;
  subcategory: string | null;
  area: string | null;
  description: string;
  quantity: unknown;
  unit: string;
  equipmentType: string | null;
  internalMaterialUnitCost: unknown;
  internalLaborUnitCost: unknown;
  supplier: string | null;
  leadTimeDays: number | null;
  itemMasterId: string | null;
  vendorId: string | null;
  brand: string | null;
  priceBookEntryId: string | null;
  materialMarkupBpsOverride: number | null;
  laborMarkupBpsOverride: number | null;
  clientUnitPrice: unknown;
  clientLineTotal: unknown;
  internalLineTotal: unknown;
  createdAt?: Date | string;
}

export interface RawOptionGroup {
  id: string;
  revisionId: string;
  name: string;
  sortOrder: number;
  isSelected: boolean;
}

export interface RawQuotationRevision {
  id: string;
  quotationId: string;
  revisionNumber: number;
  label: string | null;
  isFrozen: boolean;
  pricingProfile: unknown;
  totals: unknown;
  netExclusive: unknown;
  vatAmount: unknown;
  discountAmount: unknown;
  grossInclusive: unknown;
  internalCost: unknown;
  marginAmount: unknown;
  engineVersion: string;
  profileHash: string | null;
  lintWarnings: number;
  lintErrors: number;
  createdById: string | null;
  createdAt: Date | string;
  optionGroups?: RawOptionGroup[];
  lines?: RawQuotationLine[];
}

function toStr(value: unknown, fallback = "0.00"): string {
  if (value === null || value === undefined || value === "") return fallback;
  return String(value);
}

function toNum(value: unknown): number {
  if (value === null || value === undefined || value === "") return 0;
  const n = Number(String(value));
  return Number.isFinite(n) ? n : 0;
}

export function sanitizePricingProfileForViewer(
  rawProfile: unknown,
  access: QuotationAccess
): Record<string, unknown> {
  const profile = normalizeStoredProfile(rawProfile);
  if (access.canViewCost) {
    return profile as unknown as Record<string, unknown>;
  }

  return {
    currency: profile.currency,
    quoteDate: profile.quoteDate,
    vatRateBps: profile.vatRateBps,
    vatDisplayMode: profile.vatDisplayMode,
    applyClientDiscount: profile.applyClientDiscount,
    extraDiscount: profile.extraDiscount,
    roundingMode: profile.roundingMode,
    sections: profile.sections,
    categories: profile.categories.map((cat) => ({
      category: cat.category,
      order: cat.order,
      isEquipment: cat.isEquipment,
      showHeader: cat.showHeader,
    })),
    equipmentDiscounts: profile.equipmentDiscounts.map((rule) => ({
      equipmentType: rule.equipmentType,
      clientDiscountBps: rule.clientDiscountBps,
      brand: rule.brand,
      effectiveFrom: rule.effectiveFrom,
      effectiveTo: rule.effectiveTo,
    })),
    units: profile.units,
  };
}

export function projectQuotationLineForViewer(
  line: RawQuotationLine,
  access: QuotationAccess
): Record<string, unknown> {
  const base: Record<string, unknown> = {
    id: line.id,
    revisionId: line.revisionId,
    optionGroupId: line.optionGroupId,
    sortOrder: line.sortOrder,
    section: line.section,
    category: line.category,
    subcategory: line.subcategory,
    area: line.area,
    description: line.description,
    quantity: toStr(line.quantity, "0"),
    unit: line.unit,
    equipmentType: line.equipmentType,
    leadTimeDays: line.leadTimeDays,
    itemMasterId: line.itemMasterId,
    brand: line.brand,
    clientUnitPrice: toStr(line.clientUnitPrice, "0.00"),
    clientLineTotal: toStr(line.clientLineTotal, "0.00"),
  };

  if (access.canViewCost) {
    base.internalMaterialUnitCost = toStr(line.internalMaterialUnitCost, "0.00");
    base.internalLaborUnitCost = toStr(line.internalLaborUnitCost, "0.00");
    base.internalLineTotal = toStr(line.internalLineTotal, "0.00");
    base.supplier = line.supplier;
    base.vendorId = line.vendorId;
    base.priceBookEntryId = line.priceBookEntryId;
    base.materialMarkupBpsOverride = line.materialMarkupBpsOverride;
    base.laborMarkupBpsOverride = line.laborMarkupBpsOverride;
  }

  return base;
}

export function projectQuotationRevisionForViewer(
  revision: RawQuotationRevision,
  access: QuotationAccess
): Record<string, unknown> {
  const rawTotals =
    revision.totals && typeof revision.totals === "object"
      ? { ...(revision.totals as Record<string, unknown>) }
      : {};

  if (!access.canViewCost) {
    delete rawTotals.internalMaterial;
    delete rawTotals.internalLabor;
    delete rawTotals.internalTotal;
    if (Array.isArray(rawTotals.sections)) {
      rawTotals.sections = rawTotals.sections.map((sec) => {
        if (!sec || typeof sec !== "object") return sec;
        const copy = { ...(sec as Record<string, unknown>) };
        delete copy.internalTotal;
        return copy;
      });
    }
  }
  if (!access.canViewMargin) {
    delete rawTotals.margin;
  }

  const netExclusiveNum = toNum(revision.netExclusive);
  const marginNum = toNum(revision.marginAmount);
  const marginPct =
    access.canViewMargin && netExclusiveNum > 0
      ? ((marginNum / netExclusiveNum) * 100).toFixed(2)
      : null;

  const out: Record<string, unknown> = {
    id: revision.id,
    quotationId: revision.quotationId,
    revisionNumber: revision.revisionNumber,
    label: revision.label,
    isFrozen: revision.isFrozen,
    pricingProfile: sanitizePricingProfileForViewer(revision.pricingProfile, access),
    totals: rawTotals,
    netExclusive: toStr(revision.netExclusive, "0.00"),
    vatAmount: toStr(revision.vatAmount, "0.00"),
    discountAmount: toStr(revision.discountAmount, "0.00"),
    grossInclusive: toStr(revision.grossInclusive, "0.00"),
    engineVersion: revision.engineVersion,
    profileHash: revision.profileHash,
    lintWarnings: revision.lintWarnings,
    lintErrors: revision.lintErrors,
    createdById: revision.createdById,
    createdAt: revision.createdAt,
  };

  if (access.canViewCost) {
    out.internalCost = toStr(revision.internalCost, "0.00");
  }
  if (access.canViewMargin) {
    out.marginAmount = toStr(revision.marginAmount, "0.00");
    out.marginPct = marginPct;
  }
  if (revision.optionGroups) {
    out.optionGroups = revision.optionGroups.map((g) => ({
      id: g.id,
      revisionId: g.revisionId,
      name: g.name,
      sortOrder: g.sortOrder,
      isSelected: g.isSelected,
    }));
  }
  if (revision.lines) {
    out.lines = revision.lines.map((l) => projectQuotationLineForViewer(l, access));
  }

  return out;
}

export function dbLineToQuoteLine(line: {
  id: string;
  section: string;
  category: string;
  subcategory?: string | null;
  area?: string | null;
  description: string;
  quantity: unknown;
  unit: string;
  equipmentType?: string | null;
  internalMaterialUnitCost: unknown;
  internalLaborUnitCost: unknown;
  supplier?: string | null;
  leadTimeDays?: number | null;
  itemMasterId?: string | null;
  vendorId?: string | null;
  brand?: string | null;
  priceBookEntryId?: string | null;
  materialMarkupBpsOverride?: number | null;
  laborMarkupBpsOverride?: number | null;
}, index: number): QuoteLine {
  const matOverride = line.materialMarkupBpsOverride;
  const labOverride = line.laborMarkupBpsOverride;
  return {
    id: line.id,
    section: line.section,
    category: line.category,
    subcategory: line.subcategory ?? undefined,
    area: line.area ?? undefined,
    description: line.description,
    quantity: String(line.quantity),
    unit: line.unit,
    equipmentType: line.equipmentType ?? undefined,
    internalMaterialUnitCost: String(line.internalMaterialUnitCost ?? "0"),
    internalLaborUnitCost: String(line.internalLaborUnitCost ?? "0"),
    supplier: line.supplier ?? undefined,
    leadTimeDays: line.leadTimeDays ?? undefined,
    itemMasterId: line.itemMasterId ?? undefined,
    vendorId: line.vendorId ?? undefined,
    brand: line.brand ?? undefined,
    priceBookEntryId: line.priceBookEntryId ?? undefined,
    ...(matOverride !== null && matOverride !== undefined ||
    (labOverride !== null && labOverride !== undefined)
      ? {
          markupOverride: {
            ...(matOverride !== null && matOverride !== undefined
              ? { materialMarkupBps: matOverride }
              : {}),
            ...(labOverride !== null && labOverride !== undefined
              ? { laborMarkupBps: labOverride }
              : {}),
          },
        }
      : {}),
    sourceRow: index + 1,
  };
}

export async function loadActivePriceBookEntries(
  tx: Prisma.TransactionClient,
  branchId: string
): Promise<PriceBookEntry[]> {
  const rows = await tx.priceBookEntry.findMany({
    where: { branchId, isActive: true },
    orderBy: [{ effectiveFrom: "desc" }, { updatedAt: "desc" }],
  });
  return rows.map((row) => ({
    id: row.id,
    itemMasterId: row.itemMasterId,
    vendorId: row.vendorId ?? undefined,
    brand: row.brand ?? undefined,
    equipmentType: row.equipmentType ?? undefined,
    netUnitPrice: String(row.netUnitPrice),
    vendorDiscountBps: row.vendorDiscountBps ?? undefined,
    clientDiscountBps: row.clientDiscountBps ?? undefined,
    effectiveFrom: row.effectiveFrom ? row.effectiveFrom.toISOString().slice(0, 10) : undefined,
    effectiveTo: row.effectiveTo ? row.effectiveTo.toISOString().slice(0, 10) : undefined,
  }));
}

/**
 * Recompute pricing totals and line-level client/internal amounts for a revision,
 * respecting active OptionGroup selections, and persist results into PostgreSQL.
 */
export async function recomputeAndPersistRevision(
  tx: Prisma.TransactionClient,
  revisionId: string,
  branchId: string,
  profileInput: PricingProfile
) {
  const [optionGroups, dbLines, priceBookEntries] = await Promise.all([
    tx.quotationOptionGroup.findMany({
      where: { revisionId },
      orderBy: [{ sortOrder: "asc" }],
    }),
    tx.quotationLine.findMany({
      where: { revisionId },
      orderBy: [{ sortOrder: "asc" }],
    }),
    loadActivePriceBookEntries(tx, branchId),
  ]);

  const unselectedGroupIds = new Set(
    optionGroups.filter((g) => !g.isSelected).map((g) => g.id)
  );

  const selectedDbLines = dbLines.filter(
    (l) => !l.optionGroupId || !unselectedGroupIds.has(l.optionGroupId)
  );
  const unselectedDbLines = dbLines.filter(
    (l) => Boolean(l.optionGroupId && unselectedGroupIds.has(l.optionGroupId))
  );

  const selectedResult = runQuotationPricing({
    lines: selectedDbLines.map((l, idx) => dbLineToQuoteLine(l, idx)),
    profile: profileInput,
    priceBookEntries,
  });

  // Also price unselected option lines individually so users see their prices in UI
  const unselectedResult =
    unselectedDbLines.length > 0
      ? runQuotationPricing({
          lines: unselectedDbLines.map((l, idx) => dbLineToQuoteLine(l, idx)),
          profile: { ...profileInput, extraDiscount: "0.00" },
          priceBookEntries,
        })
      : null;

  const dbLineById = new Map(dbLines.map((l) => [l.id, l]));
  const pricedByLineId = new Map<
    string,
    {
      clientUnitPrice: string;
      clientLineTotal: string;
      internalLineTotal: string;
      priceBookEntryId: string | null;
    }
  >();

  for (const pl of selectedResult.pricing.lines) {
    pricedByLineId.set(pl.lineId, {
      clientUnitPrice: computeDecimalUnitPrice(pl.client.total, pl.quantity),
      clientLineTotal: pl.client.total,
      internalLineTotal: pl.internal.total,
      priceBookEntryId: pl.priceBookEntryId ?? dbLineById.get(pl.lineId)?.priceBookEntryId ?? null,
    });
  }

  if (unselectedResult) {
    for (const pl of unselectedResult.pricing.lines) {
      pricedByLineId.set(pl.lineId, {
        clientUnitPrice: computeDecimalUnitPrice(pl.client.total, pl.quantity),
        clientLineTotal: pl.client.total,
        internalLineTotal: pl.internal.total,
        priceBookEntryId: pl.priceBookEntryId ?? dbLineById.get(pl.lineId)?.priceBookEntryId ?? null,
      });
    }
  }

  await Promise.all(
    dbLines.map((line) => {
      const computed = pricedByLineId.get(line.id);
      if (!computed) return Promise.resolve();
      return tx.quotationLine.update({
        where: { id: line.id },
        data: {
          clientUnitPrice: computed.clientUnitPrice,
          clientLineTotal: computed.clientLineTotal,
          internalLineTotal: computed.internalLineTotal,
          priceBookEntryId: computed.priceBookEntryId,
        },
      });
    })
  );

  const totals = {
    ...selectedResult.pricing.totals,
    sections: selectedResult.pricing.sections,
  };
  const updatedRevision = await tx.quotationRevision.update({
    where: { id: revisionId },
    data: {
      pricingProfile: profileInput as unknown as Prisma.InputJsonValue,
      totals: totals as unknown as Prisma.InputJsonValue,
      netExclusive: selectedResult.pricing.totals.netExclusive,
      vatAmount: selectedResult.pricing.totals.vat,
      discountAmount: selectedResult.pricing.totals.totalDiscount,
      grossInclusive: selectedResult.pricing.totals.grossInclusive,
      internalCost: selectedResult.pricing.totals.internalTotal,
      marginAmount: selectedResult.pricing.totals.margin,
      engineVersion: selectedResult.pricing.engineVersion,
      profileHash: selectedResult.pricing.profileHash,
      lintWarnings: selectedResult.lintWarnings,
      lintErrors: selectedResult.lintErrors,
    },
    include: {
      optionGroups: { orderBy: [{ sortOrder: "asc" }] },
      lines: { orderBy: [{ sortOrder: "asc" }] },
    },
  });

  return {
    revision: updatedRevision,
    findings: selectedResult.findings,
  };
}
