// Pure quotation pricing engine (Phase 3a).
//
// Signature: priceQuote({ lines, profile }) -> QuotePricingResult
// No database, React, Next or Prisma imports. See docs/DECISIONS.md §9 for the
// rounding and discount rules.

import {
  add,
  applyMarkup,
  formatDecimal,
  fromInt,
  grossUp,
  multiply,
  parseDecimal,
  parseQuantity,
  percentOf,
  roundTo,
  subtract,
  sumDecimals,
  ZERO,
} from "./decimal";
import type { DecimalValue } from "./decimal";
import { profileHash } from "./hash";
import { findCategory, resolveEquipmentRule, resolvePriceBookEntry } from "./rules";
import {
  PRICING_ENGINE_VERSION,
  quotePricingInputSchema,
} from "./types";
import type {
  AppliedDiscount,
  PricedLine,
  PricingProfile,
  QuoteLine,
  QuotePricingInput,
  QuotePricingResult,
  SectionSubtotal,
} from "./types";
import { amountInWords } from "./words";

interface ComputedLine {
  priced: PricedLine;
  sectionOrder: number;
  categoryOrder: number;
  subFirst: number;
  sourceIndex: number;
  internalMaterial: DecimalValue;
  internalLabor: DecimalValue;
  internalTotal: DecimalValue;
  clientMaterial: DecimalValue;
  clientLabor: DecimalValue;
  clientTotalBeforeDiscount: DecimalValue;
  clientDiscount: DecimalValue;
  clientNet: DecimalValue;
}

function money(value: DecimalValue): string {
  return formatDecimal(value, 2);
}

function effectiveMarkup(
  line: QuoteLine,
  category: { materialMarkupBps: number; laborMarkupBps: number } | undefined
): { material: number; labor: number } {
  return {
    material: line.markupOverride?.materialMarkupBps ?? category?.materialMarkupBps ?? 0,
    labor: line.markupOverride?.laborMarkupBps ?? category?.laborMarkupBps ?? 0,
  };
}

function orderMap(values: { name: string; order: number }[]): Map<string, number> {
  return new Map(values.map((value) => [value.name.trim().toLowerCase(), value.order]));
}

function subcategoryKey(line: QuoteLine): string {
  return `${line.section.trim().toLowerCase()}\u0000${line.category
    .trim()
    .toLowerCase()}\u0000${(line.subcategory ?? "").trim().toLowerCase()}`;
}

export function priceQuote(input: QuotePricingInput): QuotePricingResult {
  const parsed = quotePricingInputSchema.parse(input) as QuotePricingInput;
  const { lines, profile } = parsed;
  const hash = profileHash(profile);
  const production = profile.roundingMode === "centavo-per-line";
  const sectionOrders = orderMap(profile.sections);
  const categoryOrders = orderMap(
    profile.categories.map((category) => ({
      name: category.category,
      order: category.order,
    }))
  );

  const subFirst = new Map<string, number>();
  lines.forEach((line, index) => {
    const key = subcategoryKey(line);
    if (!subFirst.has(key)) subFirst.set(key, index);
  });

  const extraDiscount = profile.applyClientDiscount
    ? production
      ? roundTo(parseDecimal(profile.extraDiscount), 2)
      : parseDecimal(profile.extraDiscount)
    : fromInt(ZERO);

  const computed: ComputedLine[] = lines.map((line, index) => {
    const category = findCategory(profile, line.category);
    const isEquipment = category?.isEquipment ?? Boolean(line.equipmentType);
    const priceBook = resolvePriceBookEntry(profile, line);
    const equipmentRule = isEquipment ? resolveEquipmentRule(profile, line) : null;
    const quantity = parseQuantity(line.quantity);
    const markups = effectiveMarkup(line, category);

    const materialUnitRaw = parseDecimal(
      priceBook.entry?.netUnitPrice ?? line.internalMaterialUnitCost
    );
    const laborUnitRaw = parseDecimal(line.internalLaborUnitCost);
    const internalMaterialUnit = production ? roundTo(materialUnitRaw, 2) : materialUnitRaw;
    const internalLaborUnit = production ? roundTo(laborUnitRaw, 2) : laborUnitRaw;
    const internalMaterial = production
      ? roundTo(multiply(internalMaterialUnit, quantity), 2)
      : multiply(internalMaterialUnit, quantity);
    const internalLabor = production
      ? roundTo(multiply(internalLaborUnit, quantity), 2)
      : multiply(internalLaborUnit, quantity);
    const internalTotal = add(internalMaterial, internalLabor);

    let clientMaterialUnitRaw: DecimalValue;
    let appliedDiscount: AppliedDiscount | undefined;

    if (isEquipment) {
      const vendorDiscountBps =
        priceBook.entry?.vendorDiscountBps ?? equipmentRule?.rule.vendorDiscountBps;
      const clientDiscountBps =
        priceBook.entry?.clientDiscountBps ?? equipmentRule?.rule.clientDiscountBps ?? 0;

      if (vendorDiscountBps !== undefined) {
        clientMaterialUnitRaw = grossUp(internalMaterialUnit, vendorDiscountBps);
        appliedDiscount = {
          vendorDiscountBps,
          clientDiscountBps: profile.applyClientDiscount ? clientDiscountBps : 0,
          source: priceBook.entry?.vendorDiscountBps !== undefined
            ? "price-book"
            : equipmentRule?.source ?? "equipment-type",
        };
      } else {
        clientMaterialUnitRaw = applyMarkup(internalMaterialUnit, markups.material);
        appliedDiscount = {
          vendorDiscountBps: 0,
          clientDiscountBps: 0,
          source: "category-fallback",
        };
      }
    } else {
      clientMaterialUnitRaw = applyMarkup(internalMaterialUnit, markups.material);
    }

    const clientMaterialUnit = production
      ? roundTo(clientMaterialUnitRaw, 2)
      : clientMaterialUnitRaw;
    const clientLaborUnitRaw = applyMarkup(internalLaborUnit, markups.labor);
    const clientLaborUnit = production ? roundTo(clientLaborUnitRaw, 2) : clientLaborUnitRaw;

    const clientMaterial = production
      ? roundTo(multiply(clientMaterialUnit, quantity), 2)
      : multiply(clientMaterialUnit, quantity);
    const clientLabor = production
      ? roundTo(multiply(clientLaborUnit, quantity), 2)
      : multiply(clientLaborUnit, quantity);
    const clientTotalBeforeDiscount = add(clientMaterial, clientLabor);
    const clientDiscount =
      appliedDiscount && appliedDiscount.clientDiscountBps > 0
        ? production
          ? roundTo(percentOf(clientMaterial, appliedDiscount.clientDiscountBps), 2)
          : percentOf(clientMaterial, appliedDiscount.clientDiscountBps)
        : fromInt(ZERO);
    const clientNet = subtract(clientTotalBeforeDiscount, clientDiscount);

    const priced: PricedLine = {
      lineId: line.id,
      section: line.section,
      category: line.category,
      subcategory: line.subcategory,
      area: line.area,
      description: line.description,
      quantity: line.quantity,
      unit: line.unit,
      equipmentType: line.equipmentType,
      isEquipment,
      sourceRow: line.sourceRow,
      priceBookEntryId: priceBook.entry?.id,
      appliedDiscount,
      internal: {
        materialUnit: money(internalMaterialUnit),
        laborUnit: money(internalLaborUnit),
        materialTotal: money(internalMaterial),
        laborTotal: money(internalLabor),
        total: money(internalTotal),
      },
      client: {
        materialUnit: money(clientMaterialUnit),
        laborUnit: money(clientLaborUnit),
        materialTotal: money(clientMaterial),
        laborTotal: money(clientLabor),
        discount: money(clientDiscount),
        totalBeforeDiscount: money(clientTotalBeforeDiscount),
        total: money(clientNet),
      },
      margin: money(subtract(clientNet, internalTotal)),
    };

    return {
      priced,
      sectionOrder: sectionOrders.get(line.section.trim().toLowerCase()) ?? Number.MAX_SAFE_INTEGER,
      categoryOrder:
        categoryOrders.get(line.category.trim().toLowerCase()) ?? Number.MAX_SAFE_INTEGER,
      subFirst: subFirst.get(subcategoryKey(line)) ?? index,
      sourceIndex: index,
      internalMaterial,
      internalLabor,
      internalTotal,
      clientMaterial,
      clientLabor,
      clientTotalBeforeDiscount: clientTotalBeforeDiscount,
      clientDiscount,
      clientNet,
    };
  });

  computed.sort((left, right) => {
    if (left.sectionOrder !== right.sectionOrder) return left.sectionOrder - right.sectionOrder;
    if (left.categoryOrder !== right.categoryOrder) return left.categoryOrder - right.categoryOrder;
    if (left.subFirst !== right.subFirst) return left.subFirst - right.subFirst;
    return left.sourceIndex - right.sourceIndex;
  });

  interface SectionAccumulator {
    section: string;
    order: number;
    lineCount: number;
    internalTotal: DecimalValue;
    clientMaterial: DecimalValue;
    clientLabor: DecimalValue;
    clientTotalBeforeDiscount: DecimalValue;
    clientDiscount: DecimalValue;
    clientNet: DecimalValue;
  }

  const sectionAccumulators = new Map<string, SectionAccumulator>();
  for (const line of computed) {
    const key = line.priced.section.trim().toLowerCase();
    let current = sectionAccumulators.get(key);
    if (!current) {
      current = {
        section: line.priced.section,
        order: line.sectionOrder,
        lineCount: 0,
        internalTotal: fromInt(ZERO),
        clientMaterial: fromInt(ZERO),
        clientLabor: fromInt(ZERO),
        clientTotalBeforeDiscount: fromInt(ZERO),
        clientDiscount: fromInt(ZERO),
        clientNet: fromInt(ZERO),
      };
      sectionAccumulators.set(key, current);
    }
    current.lineCount += 1;
    current.internalTotal = add(current.internalTotal, line.internalTotal);
    current.clientMaterial = add(current.clientMaterial, line.clientMaterial);
    current.clientLabor = add(current.clientLabor, line.clientLabor);
    current.clientTotalBeforeDiscount = add(
      current.clientTotalBeforeDiscount,
      line.clientTotalBeforeDiscount
    );
    current.clientDiscount = add(current.clientDiscount, line.clientDiscount);
    current.clientNet = add(current.clientNet, line.clientNet);
  }

  const sections: SectionSubtotal[] = [...sectionAccumulators.values()]
    .sort((left, right) => left.order - right.order)
    .map((section) => ({
      section: section.section,
      order: section.order,
      lineCount: section.lineCount,
      internalTotal: money(section.internalTotal),
      clientMaterial: money(section.clientMaterial),
      clientLabor: money(section.clientLabor),
      clientTotalBeforeDiscount: money(section.clientTotalBeforeDiscount),
      clientDiscount: money(section.clientDiscount),
      clientNet: money(section.clientNet),
    }));

  const internalMaterial = sumDecimals(computed.map((line) => line.internalMaterial));
  const internalLabor = sumDecimals(computed.map((line) => line.internalLabor));
  const internalTotal = add(internalMaterial, internalLabor);
  const clientMaterial = sumDecimals(computed.map((line) => line.clientMaterial));
  const clientLabor = sumDecimals(computed.map((line) => line.clientLabor));
  const clientTotalBeforeDiscount = add(clientMaterial, clientLabor);
  const equipmentDiscount = sumDecimals(computed.map((line) => line.clientDiscount));
  const totalDiscount = add(equipmentDiscount, extraDiscount);
  const netExclusive = subtract(clientTotalBeforeDiscount, totalDiscount);
  const vat = production
    ? roundTo(percentOf(netExclusive, profile.vatRateBps), 2)
    : percentOf(netExclusive, profile.vatRateBps);
  const grossInclusive = add(netExclusive, vat);
  const margin = subtract(netExclusive, internalTotal);

  return {
    engineVersion: PRICING_ENGINE_VERSION,
    profileHash: hash,
    currency: "PHP",
    roundingMode: profile.roundingMode,
    vatDisplayMode: profile.vatDisplayMode,
    lines: computed.map((line) => line.priced),
    sections,
    totals: {
      internalMaterial: money(internalMaterial),
      internalLabor: money(internalLabor),
      internalTotal: money(internalTotal),
      clientMaterialBeforeDiscount: money(clientMaterial),
      clientLabor: money(clientLabor),
      clientTotalBeforeDiscount: money(clientTotalBeforeDiscount),
      equipmentDiscount: money(equipmentDiscount),
      extraDiscount: money(extraDiscount),
      totalDiscount: money(totalDiscount),
      netExclusive: money(netExclusive),
      vat: money(vat),
      grossInclusive: money(grossInclusive),
      margin: money(margin),
      amountInWordsExclusive: amountInWords(netExclusive),
      amountInWordsInclusive: amountInWords(grossInclusive),
    },
  };
}

export function buildProfileHash(profile: PricingProfile): string {
  return profileHash(profile);
}
