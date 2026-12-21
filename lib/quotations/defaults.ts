import type { PricingProfile, QuoteLine, QuotePricingResult, PriceBookEntry } from "@/lib/pricing/types";
import { todayPH } from "@/lib/dates";
import { priceQuote } from "@/lib/pricing/engine";
import { validateQuote } from "@/lib/pricing/linter";

export const DEFAULT_SECTIONS = [
  { id: "sec-general", name: "General Requirements", order: 1 },
  { id: "sec-ground", name: "Ground Floor", order: 2 },
  { id: "sec-second", name: "Second Floor", order: 3 },
  { id: "sec-roof", name: "Roof Deck", order: 4 },
];

export const DEFAULT_CATEGORIES = [
  {
    category: "General Requirements",
    order: 1,
    materialMarkupBps: 5000,
    laborMarkupBps: 6000,
    isEquipment: false,
  },
  {
    category: "A. EQUIPMENT",
    order: 2,
    materialMarkupBps: 0,
    laborMarkupBps: 6000,
    isEquipment: true,
  },
  {
    category: "B. REFRIGERANT PIPES",
    order: 3,
    materialMarkupBps: 5000,
    laborMarkupBps: 6000,
    isEquipment: false,
  },
  {
    category: "C. ELECTRICAL WORKS",
    order: 4,
    materialMarkupBps: 5000,
    laborMarkupBps: 6000,
    isEquipment: false,
  },
  {
    category: "D. DUCTING WORKS",
    order: 5,
    materialMarkupBps: 5000,
    laborMarkupBps: 6000,
    isEquipment: false,
  },
  {
    category: "E. TESTING AND COMMISSIONING",
    order: 6,
    materialMarkupBps: 5000,
    laborMarkupBps: 6000,
    isEquipment: false,
  },
];

export const DEFAULT_EQUIPMENT_DISCOUNTS = [
  { equipmentType: "VRV", vendorDiscountBps: 6000, clientDiscountBps: 4000 },
  { equipmentType: "SPLIT - RA", vendorDiscountBps: 4500, clientDiscountBps: 2500 },
  { equipmentType: "SPLIT - SA", vendorDiscountBps: 4000, clientDiscountBps: 2000 },
  { equipmentType: "WINDOW", vendorDiscountBps: 3000, clientDiscountBps: 2000 },
];

export function buildDefaultPricingProfile(
  overrides: Partial<PricingProfile> = {}
): PricingProfile {
  return {
    currency: "PHP",
    quoteDate: todayPH(),
    vatRateBps: 1200,
    vatDisplayMode: "exclusive",
    applyClientDiscount: true,
    extraDiscount: "0.00",
    roundingMode: "centavo-per-line",
    sections: DEFAULT_SECTIONS,
    categories: DEFAULT_CATEGORIES,
    equipmentDiscounts: DEFAULT_EQUIPMENT_DISCOUNTS,
    units: ["unit", "set", "lot", "pcs", "m", "length", "roll", "ls"],
    ...overrides,
  };
}

export function normalizeStoredProfile(raw: unknown): PricingProfile {
  const base = buildDefaultPricingProfile();
  if (!raw || typeof raw !== "object") return base;
  const obj = raw as Partial<PricingProfile>;
  return {
    ...base,
    ...obj,
    sections: Array.isArray(obj.sections) && obj.sections.length > 0 ? obj.sections : base.sections,
    categories: Array.isArray(obj.categories) && obj.categories.length > 0 ? obj.categories : base.categories,
    equipmentDiscounts:
      Array.isArray(obj.equipmentDiscounts) && obj.equipmentDiscounts.length > 0
        ? obj.equipmentDiscounts
        : base.equipmentDiscounts,
  };
}

export function runQuotationPricing(input: {
  lines: QuoteLine[];
  profile: PricingProfile;
  priceBookEntries?: PriceBookEntry[];
}): {
  pricing: QuotePricingResult;
  lintWarnings: number;
  lintErrors: number;
  findings: ReturnType<typeof validateQuote>;
} {
  const effectiveProfile: PricingProfile = {
    ...input.profile,
    ...(input.priceBookEntries ? { priceBookEntries: input.priceBookEntries } : {}),
  };

  // Ensure all custom sections present in lines are represented in profile.sections
  const sectionNames = new Set(effectiveProfile.sections.map((s) => s.name.trim().toLowerCase()));
  const extraSections = [...effectiveProfile.sections];
  for (const line of input.lines) {
    const key = line.section.trim().toLowerCase();
    if (!sectionNames.has(key)) {
      sectionNames.add(key);
      extraSections.push({
        id: `sec-${extraSections.length + 1}`,
        name: line.section.trim(),
        order: extraSections.length + 1,
      });
    }
  }
  effectiveProfile.sections = extraSections;

  // Ensure custom categories present in lines fall back gracefully
  const categoryNames = new Set(effectiveProfile.categories.map((c) => c.category.trim().toLowerCase()));
  const extraCategories = [...effectiveProfile.categories];
  for (const line of input.lines) {
    const key = line.category.trim().toLowerCase();
    if (!categoryNames.has(key)) {
      categoryNames.add(key);
      extraCategories.push({
        category: line.category.trim(),
        order: extraCategories.length + 1,
        materialMarkupBps: 5000,
        laborMarkupBps: 6000,
        isEquipment: Boolean(line.equipmentType),
      });
    }
  }
  effectiveProfile.categories = extraCategories;

  const pricing = priceQuote({
    lines: input.lines,
    profile: effectiveProfile,
  });

  const findings = validateQuote({
    lines: input.lines,
    profile: effectiveProfile,
  });

  const lintErrors = findings.filter((f) => f.severity === "error").length;
  const lintWarnings = findings.filter((f) => f.severity === "warning").length;

  return {
    pricing,
    lintWarnings,
    lintErrors,
    findings,
  };
}
