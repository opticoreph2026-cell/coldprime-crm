// Rule resolution for equipment discounts and vendor price-book entries.
// Precedence: price book net price > brand/vendor override > equipment type
// table > category markup fallback. See docs/DECISIONS.md §9.4.

import type {
  CategoryDefinition,
  EquipmentDiscountRule,
  PriceBookEntry,
  PricingProfile,
  QuoteLine,
} from "./types";

function sameName(left: string | undefined, right: string | undefined): boolean {
  if (!left || !right) return false;
  return left.trim().toLowerCase() === right.trim().toLowerCase();
}

export function isEffective(
  rule: { effectiveFrom?: string; effectiveTo?: string },
  quoteDate: string
): boolean {
  if (rule.effectiveFrom && quoteDate < rule.effectiveFrom) return false;
  if (rule.effectiveTo && quoteDate > rule.effectiveTo) return false;
  return true;
}

export interface ResolvedEquipmentRule {
  rule: EquipmentDiscountRule;
  source: "brand-vendor" | "vendor" | "brand" | "equipment-type";
}

export function resolveEquipmentRule(
  profile: PricingProfile,
  line: QuoteLine
): ResolvedEquipmentRule | null {
  if (!line.equipmentType) return null;
  const candidates = profile.equipmentDiscounts
    .map((rule, index) => ({ rule, index }))
    .filter(({ rule }) => sameName(rule.equipmentType, line.equipmentType))
    .filter(({ rule }) => isEffective(rule, profile.quoteDate))
    .filter(({ rule }) => {
      if (rule.brand && !sameName(rule.brand, line.brand)) return false;
      if (rule.vendorId && !sameName(rule.vendorId, line.vendorId)) return false;
      return true;
    })
    .map(({ rule, index }) => {
      const brand = Boolean(rule.brand);
      const vendor = Boolean(rule.vendorId);
      return {
        rule,
        index,
        specificity: (brand ? 1 : 0) + (vendor ? 1 : 0),
        brand,
        vendor,
      };
    })
    .sort((left, right) => {
      if (left.specificity !== right.specificity) return right.specificity - left.specificity;
      const leftFrom = left.rule.effectiveFrom ?? "";
      const rightFrom = right.rule.effectiveFrom ?? "";
      if (leftFrom !== rightFrom) return rightFrom.localeCompare(leftFrom);
      return right.index - left.index;
    });

  const winner = candidates[0];
  if (!winner) return null;
  const source = winner.brand && winner.vendor
    ? "brand-vendor"
    : winner.vendor
      ? "vendor"
      : winner.brand
        ? "brand"
        : "equipment-type";
  return { rule: winner.rule, source };
}

export interface ResolvedPriceBook {
  entry?: PriceBookEntry;
  expired?: PriceBookEntry;
}

export function resolvePriceBookEntry(
  profile: PricingProfile,
  line: QuoteLine
): ResolvedPriceBook {
  const entries = profile.priceBookEntries ?? [];
  if (line.priceBookEntryId) {
    const exact = entries.find((entry) => entry.id === line.priceBookEntryId);
    if (!exact) return {};
    return isEffective(exact, profile.quoteDate)
      ? { entry: exact }
      : { expired: exact };
  }
  if (!line.itemMasterId) return {};

  const candidates = entries
    .map((entry, index) => ({ entry, index }))
    .filter(({ entry }) => sameName(entry.itemMasterId, line.itemMasterId))
    .filter(({ entry }) => {
      if (entry.vendorId && line.vendorId && !sameName(entry.vendorId, line.vendorId)) return false;
      if (entry.brand && line.brand && !sameName(entry.brand, line.brand)) return false;
      if (entry.equipmentType && line.equipmentType && !sameName(entry.equipmentType, line.equipmentType)) {
        return false;
      }
      return true;
    })
    .sort((left, right) => {
      const leftFrom = left.entry.effectiveFrom ?? "";
      const rightFrom = right.entry.effectiveFrom ?? "";
      if (leftFrom !== rightFrom) return rightFrom.localeCompare(leftFrom);
      return right.index - left.index;
    });

  const active = candidates.find(({ entry }) => isEffective(entry, profile.quoteDate));
  if (active) return { entry: active.entry };
  const expired = candidates.find(({ entry }) => !isEffective(entry, profile.quoteDate));
  return expired ? { expired: expired.entry } : {};
}

export function findCategory(
  profile: PricingProfile,
  categoryName: string
): CategoryDefinition | undefined {
  return profile.categories.find((category) => sameName(category.category, categoryName));
}

export function hasSection(profile: PricingProfile, sectionName: string): boolean {
  return profile.sections.some((section) => sameName(section.name, sectionName));
}
