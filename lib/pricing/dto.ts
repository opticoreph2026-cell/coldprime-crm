// Client/internal projections. Cost, margin, vendor-discount and price-book
// fields are never included in the client DTO; the internal projection requires
// the cost-view capability at the call site.

import type {
  AppliedDiscount,
  PricedLine,
  QuotePricingResult,
  SectionSubtotal,
} from "./types";

export interface ClientQuoteLineDTO {
  lineId: string;
  section: string;
  category: string;
  subcategory?: string;
  area?: string;
  description: string;
  quantity: string;
  unit: string;
  materialUnitPrice: string;
  materialTotal: string;
  laborUnitPrice: string;
  laborTotal: string;
  total: string;
}

export interface ClientQuoteSectionDTO {
  section: string;
  lineCount: number;
  total: string;
}

export interface ClientQuoteTotalsDTO {
  clientBeforeDiscount: string;
  discount: string;
  netExclusive: string;
  vat: string;
  grossInclusive: string;
  amountInWordsExclusive: string;
  amountInWordsInclusive: string;
}

export interface ClientQuoteDTO {
  engineVersion: string;
  currency: "PHP";
  vatDisplayMode: QuotePricingResult["vatDisplayMode"];
  lines: ClientQuoteLineDTO[];
  sections: ClientQuoteSectionDTO[];
  totals: ClientQuoteTotalsDTO;
}

export interface InternalQuoteLineDTO extends ClientQuoteLineDTO {
  isEquipment: boolean;
  equipmentType?: string;
  priceBookEntryId?: string;
  appliedDiscount?: AppliedDiscount;
  internalMaterialUnit: string;
  internalMaterialTotal: string;
  internalLaborUnit: string;
  internalLaborTotal: string;
  internalTotal: string;
  margin: string;
}

export interface InternalQuoteDTO extends Omit<ClientQuoteDTO, "lines"> {
  profileHash: string;
  lines: InternalQuoteLineDTO[];
  totals: ClientQuoteTotalsDTO & { internalTotal: string; margin: string };
}

function clientLine(line: PricedLine): ClientQuoteLineDTO {
  return {
    lineId: line.lineId,
    section: line.section,
    category: line.category,
    subcategory: line.subcategory,
    area: line.area,
    description: line.description,
    quantity: line.quantity,
    unit: line.unit,
    materialUnitPrice: line.client.materialUnit,
    materialTotal: line.client.materialTotal,
    laborUnitPrice: line.client.laborUnit,
    laborTotal: line.client.laborTotal,
    total: line.client.totalBeforeDiscount,
  };
}

function clientSection(section: SectionSubtotal): ClientQuoteSectionDTO {
  return {
    section: section.section,
    lineCount: section.lineCount,
    total: section.clientTotalBeforeDiscount,
  };
}

function clientTotals(result: QuotePricingResult): ClientQuoteTotalsDTO {
  return {
    clientBeforeDiscount: result.totals.clientTotalBeforeDiscount,
    discount: result.totals.totalDiscount,
    netExclusive: result.totals.netExclusive,
    vat: result.totals.vat,
    grossInclusive: result.totals.grossInclusive,
    amountInWordsExclusive: result.totals.amountInWordsExclusive,
    amountInWordsInclusive: result.totals.amountInWordsInclusive,
  };
}

export function projectClientQuote(result: QuotePricingResult): ClientQuoteDTO {
  return {
    engineVersion: result.engineVersion,
    currency: result.currency,
    vatDisplayMode: result.vatDisplayMode,
    lines: result.lines.map(clientLine),
    sections: result.sections.map(clientSection),
    totals: clientTotals(result),
  };
}

export function projectInternalQuote(result: QuotePricingResult): InternalQuoteDTO {
  return {
    engineVersion: result.engineVersion,
    currency: result.currency,
    vatDisplayMode: result.vatDisplayMode,
    profileHash: result.profileHash,
    lines: result.lines.map((line) => ({
      ...clientLine(line),
      isEquipment: line.isEquipment,
      equipmentType: line.equipmentType,
      priceBookEntryId: line.priceBookEntryId,
      appliedDiscount: line.appliedDiscount,
      internalMaterialUnit: line.internal.materialUnit,
      internalMaterialTotal: line.internal.materialTotal,
      internalLaborUnit: line.internal.laborUnit,
      internalLaborTotal: line.internal.laborTotal,
      internalTotal: line.internal.total,
      margin: line.margin,
    })),
    sections: result.sections.map(clientSection),
    totals: {
      ...clientTotals(result),
      internalTotal: result.totals.internalTotal,
      margin: result.totals.margin,
    },
  };
}

export function projectQuote(
  result: QuotePricingResult,
  options: { canViewCost: boolean }
): ClientQuoteDTO | InternalQuoteDTO {
  return options.canViewCost ? projectInternalQuote(result) : projectClientQuote(result);
}
