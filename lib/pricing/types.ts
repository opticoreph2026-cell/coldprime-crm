// Public contract for the pure pricing engine (Phase 3a).
//
// Inputs are plain JSON-compatible values so a quote snapshot can be stored,
// hashed and replayed later. Money and quantity fields are strings; percentages
// are integer basis points (1% = 100 bps).

import { z } from "zod";

export const PRICING_ENGINE_VERSION = "3a.1.0";

export const ROUNDING_MODES = ["centavo-per-line", "legacy-unrounded"] as const;
export type RoundingMode = (typeof ROUNDING_MODES)[number];

export const VAT_DISPLAY_MODES = ["exclusive", "inclusive", "both"] as const;
export type VatDisplayMode = (typeof VAT_DISPLAY_MODES)[number];

export type LintCode =
  | "L-01"
  | "L-02"
  | "L-03"
  | "L-04"
  | "L-05"
  | "L-06"
  | "L-07"
  | "L-08"
  | "L-09"
  | "L-10"
  | "L-11"
  | "L-12"
  | "L-13"
  | "L-14"
  | "L-15"
  | "L-16"
  | "L-17"
  | "L-18";

export type LintSeverity = "error" | "warning" | "advisory";

export interface LintFinding {
  code: LintCode;
  severity: LintSeverity;
  blocking: boolean;
  message: string;
  lineId?: string;
  field?: string;
}

export interface SectionDefinition {
  id: string;
  name: string;
  order: number;
  showHeader?: boolean;
  subtotalLabel?: string;
}

export interface CategoryDefinition {
  category: string;
  order: number;
  materialMarkupBps: number;
  laborMarkupBps: number;
  isEquipment: boolean;
  showHeader?: boolean;
}

export interface EquipmentDiscountRule {
  equipmentType: string;
  vendorDiscountBps: number;
  clientDiscountBps: number;
  brand?: string;
  vendorId?: string;
  effectiveFrom?: string;
  effectiveTo?: string;
}

export interface PriceBookEntry {
  id: string;
  itemMasterId: string;
  vendorId?: string;
  brand?: string;
  equipmentType?: string;
  netUnitPrice: string;
  vendorDiscountBps?: number;
  clientDiscountBps?: number;
  effectiveFrom?: string;
  effectiveTo?: string;
}

export interface MarkupOverride {
  materialMarkupBps?: number;
  laborMarkupBps?: number;
}

export interface QuoteLine {
  id: string;
  section: string;
  category: string;
  subcategory?: string;
  area?: string;
  description: string;
  quantity: string;
  unit: string;
  equipmentType?: string;
  internalMaterialUnitCost: string;
  internalLaborUnitCost: string;
  supplier?: string;
  leadTimeDays?: number;
  itemMasterId?: string;
  vendorId?: string;
  brand?: string;
  priceBookEntryId?: string;
  markupOverride?: MarkupOverride;
  /** Used by L-15 to detect a line priced against an older profile snapshot. */
  pricingProfileHash?: string;
  sourceRow?: number;
}

export interface PricingProfile {
  currency: "PHP";
  quoteDate: string;
  vatRateBps: number;
  vatDisplayMode: VatDisplayMode;
  applyClientDiscount: boolean;
  extraDiscount: string;
  roundingMode: RoundingMode;
  sections: SectionDefinition[];
  categories: CategoryDefinition[];
  equipmentDiscounts: EquipmentDiscountRule[];
  priceBookEntries?: PriceBookEntry[];
  units?: string[];
}

export interface QuotePricingInput {
  lines: QuoteLine[];
  profile: PricingProfile;
}

export interface PricedLineInternal {
  materialUnit: string;
  laborUnit: string;
  materialTotal: string;
  laborTotal: string;
  total: string;
}

export interface PricedLineClient {
  materialUnit: string;
  laborUnit: string;
  materialTotal: string;
  laborTotal: string;
  discount: string;
  totalBeforeDiscount: string;
  total: string;
}

export interface AppliedDiscount {
  vendorDiscountBps: number;
  clientDiscountBps: number;
  source: "price-book" | "brand-vendor" | "vendor" | "brand" | "equipment-type" | "category-fallback";
}

export interface PricedLine {
  lineId: string;
  section: string;
  category: string;
  subcategory?: string;
  area?: string;
  description: string;
  quantity: string;
  unit: string;
  equipmentType?: string;
  isEquipment: boolean;
  sourceRow?: number;
  priceBookEntryId?: string;
  appliedDiscount?: AppliedDiscount;
  internal: PricedLineInternal;
  client: PricedLineClient;
  margin: string;
}

export interface SectionSubtotal {
  section: string;
  order: number;
  lineCount: number;
  internalTotal: string;
  clientMaterial: string;
  clientLabor: string;
  clientTotalBeforeDiscount: string;
  clientDiscount: string;
  clientNet: string;
}

export interface QuoteTotals {
  internalMaterial: string;
  internalLabor: string;
  internalTotal: string;
  clientMaterialBeforeDiscount: string;
  clientLabor: string;
  clientTotalBeforeDiscount: string;
  equipmentDiscount: string;
  extraDiscount: string;
  totalDiscount: string;
  netExclusive: string;
  vat: string;
  grossInclusive: string;
  margin: string;
  amountInWordsExclusive: string;
  amountInWordsInclusive: string;
}

export interface QuotePricingResult {
  engineVersion: string;
  profileHash: string;
  currency: "PHP";
  roundingMode: RoundingMode;
  vatDisplayMode: VatDisplayMode;
  lines: PricedLine[];
  sections: SectionSubtotal[];
  totals: QuoteTotals;
}

export interface QuoteValidationOptions {
  /**
   * Phase 3b/4 procurement total. When omitted, L-11 is not evaluated.
   */
  procurementMaterialTotal?: string;
}

const dateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Expected YYYY-MM-DD");
const moneyString = z.string().regex(/^[+-]?\d+(\.\d+)?$/, "Expected a decimal string");
const basisPoints = z.number().int().min(0).max(1_000_000);

const sectionSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  order: z.number().int(),
  showHeader: z.boolean().optional(),
  subtotalLabel: z.string().optional(),
});

const categorySchema = z.object({
  category: z.string().min(1),
  order: z.number().int(),
  materialMarkupBps: basisPoints,
  laborMarkupBps: basisPoints,
  isEquipment: z.boolean(),
  showHeader: z.boolean().optional(),
});

const equipmentDiscountSchema = z.object({
  equipmentType: z.string().min(1),
  vendorDiscountBps: z.number().int().min(0).max(9999),
  clientDiscountBps: z.number().int().min(0).max(10000),
  brand: z.string().optional(),
  vendorId: z.string().optional(),
  effectiveFrom: dateString.optional(),
  effectiveTo: dateString.optional(),
});

const priceBookEntrySchema = z.object({
  id: z.string().min(1),
  itemMasterId: z.string().min(1),
  vendorId: z.string().optional(),
  brand: z.string().optional(),
  equipmentType: z.string().optional(),
  netUnitPrice: moneyString,
  vendorDiscountBps: z.number().int().min(0).max(9999).optional(),
  clientDiscountBps: z.number().int().min(0).max(10000).optional(),
  effectiveFrom: dateString.optional(),
  effectiveTo: dateString.optional(),
});

const markupOverrideSchema = z.object({
  materialMarkupBps: basisPoints.optional(),
  laborMarkupBps: basisPoints.optional(),
});

export const quoteLineSchema = z.object({
  id: z.string().min(1),
  section: z.string().min(1),
  category: z.string().min(1),
  subcategory: z.string().optional(),
  area: z.string().optional(),
  description: z.string(),
  // Numeric validation is deliberately deferred to the engine/linter so a
  // text-entered number becomes L-04 instead of a schema failure.
  quantity: z.string().min(1),
  unit: z.string().min(1),
  equipmentType: z.string().optional(),
  internalMaterialUnitCost: z.string().min(1),
  internalLaborUnitCost: z.string().min(1),
  supplier: z.string().optional(),
  leadTimeDays: z.number().int().min(0).optional(),
  itemMasterId: z.string().optional(),
  vendorId: z.string().optional(),
  brand: z.string().optional(),
  priceBookEntryId: z.string().optional(),
  markupOverride: markupOverrideSchema.optional(),
  pricingProfileHash: z.string().optional(),
  sourceRow: z.number().int().optional(),
});

export const pricingProfileSchema = z.object({
  currency: z.literal("PHP"),
  quoteDate: dateString,
  vatRateBps: z.number().int().min(0).max(10000),
  vatDisplayMode: z.enum(VAT_DISPLAY_MODES),
  applyClientDiscount: z.boolean(),
  extraDiscount: moneyString,
  roundingMode: z.enum(ROUNDING_MODES),
  sections: z.array(sectionSchema),
  categories: z.array(categorySchema),
  equipmentDiscounts: z.array(equipmentDiscountSchema),
  priceBookEntries: z.array(priceBookEntrySchema).optional(),
  units: z.array(z.string().min(1)).optional(),
});

export const quotePricingInputSchema = z.object({
  lines: z.array(quoteLineSchema),
  profile: pricingProfileSchema,
});

export function parsePricingProfile(input: unknown): PricingProfile {
  return pricingProfileSchema.parse(input) as PricingProfile;
}

export function parseQuoteLine(input: unknown): QuoteLine {
  return quoteLineSchema.parse(input) as QuoteLine;
}

export function parseQuotePricingInput(input: unknown): QuotePricingInput {
  return quotePricingInputSchema.parse(input) as QuotePricingInput;
}
