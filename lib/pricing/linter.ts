// Quotation linter (Phase 3a). The 13 workbook Checks become L-01..L-13;
// spec rules are L-14..L-18. Severity and mapping are recorded in
// docs/DECISIONS.md §9.6.

import {
  compare,
  parseDecimal,
  parseQuantity,
  PricingInputError,
  sumDecimals,
} from "./decimal";
import type { DecimalValue } from "./decimal";
import { priceQuote } from "./engine";
import { profileHash } from "./hash";
import {
  findCategory,
  hasSection,
  resolveEquipmentRule,
  resolvePriceBookEntry,
} from "./rules";
import { quotePricingInputSchema } from "./types";
import type {
  LintFinding,
  QuotePricingInput,
  QuoteValidationOptions,
} from "./types";

function finding(
  code: LintFinding["code"],
  severity: LintFinding["severity"],
  message: string,
  extra: { lineId?: string; field?: string } = {}
): LintFinding {
  return {
    code,
    severity,
    blocking: severity === "error",
    message,
    ...extra,
  };
}

function sumMoney(values: string[]): DecimalValue {
  return sumDecimals(values.map(parseDecimal));
}

function finalise(findings: LintFinding[]): LintFinding[] {
  const blocking = findings.filter((item) => item.blocking && item.code !== "L-01");
  if (blocking.length > 0) {
    findings.unshift(
      finding(
        "L-01",
        "error",
        `${blocking.length} blocking quotation finding(s); resolve them before issue.`
      )
    );
  }
  return findings;
}

export function validateQuote(
  input: QuotePricingInput,
  options: QuoteValidationOptions = {}
): LintFinding[] {
  const parsed = quotePricingInputSchema.parse(input) as QuotePricingInput;
  const { lines, profile } = parsed;
  const findings: LintFinding[] = [];
  const hash = profileHash(profile);

  lines.forEach((line) => {
    if (!hasSection(profile, line.section)) {
      findings.push(
        finding("L-02", "error", `Section "${line.section}" is not in the profile.`, {
          lineId: line.id,
        })
      );
    }
    const category = findCategory(profile, line.category);
    if (!category) {
      findings.push(
        finding("L-02", "error", `Category "${line.category}" is not in the profile.`, {
          lineId: line.id,
        })
      );
    }
    if (line.description.trim() === "") {
      findings.push(finding("L-02", "error", "Description is required.", { lineId: line.id }));
    }

    const priceBook = resolvePriceBookEntry(profile, line);
    if (category?.isEquipment) {
      const priceBookDiscount = priceBook.entry?.vendorDiscountBps !== undefined;
      if (!line.equipmentType) {
        findings.push(
          finding("L-03", "error", "Equipment line needs an equipment type.", { lineId: line.id })
        );
      } else if (!resolveEquipmentRule(profile, line) && !priceBookDiscount) {
        findings.push(
          finding(
            "L-03",
            "error",
            `Equipment type "${line.equipmentType}" has no effective discount rule.`,
            { lineId: line.id }
          )
        );
      }
    }

    let quantity: DecimalValue | undefined;
    let material: DecimalValue | undefined;
    let labor: DecimalValue | undefined;
    try {
      quantity = parseQuantity(line.quantity);
      material = parseDecimal(line.internalMaterialUnitCost);
      labor = parseDecimal(line.internalLaborUnitCost);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Invalid numeric value.";
      findings.push(
        finding("L-04", "error", message, {
          lineId: line.id,
          field: error instanceof PricingInputError ? error.field : undefined,
        })
      );
    }

    if (quantity && material && labor) {
      if (compare(quantity, parseDecimal("0")) <= 0) {
        findings.push(
          finding("L-05", "warning", "Quantity is zero or negative.", { lineId: line.id })
        );
      }
      if (compare(material, parseDecimal("0")) === 0 && compare(labor, parseDecimal("0")) === 0) {
        findings.push(
          finding("L-05", "warning", "No material or labor price entered.", { lineId: line.id })
        );
      }
    }

    if (profile.units && profile.units.length > 0) {
      const allowed = profile.units.some(
        (unit) => unit.trim().toLowerCase() === line.unit.trim().toLowerCase()
      );
      if (!allowed) {
        findings.push(
          finding("L-14", "error", `Unit "${line.unit}" is not in the allowed unit list.`, {
            lineId: line.id,
          })
        );
      }
    }

    if (line.pricingProfileHash && line.pricingProfileHash !== hash) {
      findings.push(
        finding(
          "L-15",
          "warning",
          "Line was priced against a different profile snapshot; reprice before issue.",
          { lineId: line.id }
        )
      );
    }

    if (priceBook.expired) {
      findings.push(
        finding("L-17", "error", `Price-book entry "${priceBook.expired.id}" has expired.`, {
          lineId: line.id,
        })
      );
    }

    if (!line.supplier || line.supplier.trim() === "" || line.leadTimeDays === undefined || line.leadTimeDays <= 0) {
      findings.push(
        finding("L-18", "warning", "Supplier and lead time should be filled for procurement.", {
          lineId: line.id,
        })
      );
    }
  });

  if (lines.length > 1700) {
    findings.push(
      finding(
        "L-06",
        "advisory",
        "Quote has more than 1,700 lines; the Excel limit no longer applies, but check rendering performance."
      )
    );
  }
  const displayRows = lines.length + profile.sections.length + profile.categories.length;
  if (displayRows > 2200) {
    findings.push(
      finding(
        "L-07",
        "advisory",
        "Quote has more than 2,200 estimated display rows; the Excel limit no longer applies."
      )
    );
  }
  if (profile.sections.length > 15 || profile.categories.length > 15) {
    findings.push(
      finding(
        "L-13",
        "advisory",
        "Profile has more than 15 sections or categories; the Excel limit no longer applies."
      )
    );
  }

  let result: ReturnType<typeof priceQuote> | undefined;
  try {
    result = priceQuote(parsed);
  } catch (error) {
    if (error instanceof PricingInputError) {
      findings.push(finding("L-04", "error", error.message));
    } else {
      throw error;
    }
  }

  if (result) {
    const internalLineTotal = sumMoney(result.lines.map((line) => line.internal.total));
    const clientLineTotal = sumMoney(
      result.lines.map((line) => line.client.totalBeforeDiscount)
    );
    const sectionTotal = sumMoney(
      result.sections.map((section) => section.clientTotalBeforeDiscount)
    );

    if (compare(internalLineTotal, parseDecimal(result.totals.internalTotal)) !== 0) {
      findings.push(
        finding("L-08", "error", "Internal line totals do not tie to the quote total.")
      );
    }
    if (compare(clientLineTotal, parseDecimal(result.totals.clientTotalBeforeDiscount)) !== 0) {
      findings.push(
        finding("L-09", "error", "Client line totals do not tie to the quote total.")
      );
    }
    if (compare(sectionTotal, parseDecimal(result.totals.clientTotalBeforeDiscount)) !== 0) {
      findings.push(
        finding("L-10", "error", "Section subtotals do not tie to the client total.")
      );
    }
    if (options.procurementMaterialTotal !== undefined) {
      const procurement = parseDecimal(options.procurementMaterialTotal);
      if (compare(procurement, parseDecimal(result.totals.internalMaterial)) !== 0) {
        findings.push(
          finding("L-11", "error", "Procurement total does not tie to the BOQ material cost.")
        );
      }
    }

    for (const line of result.lines) {
      if (compare(parseDecimal(line.client.totalBeforeDiscount), parseDecimal(line.internal.total)) < 0) {
        findings.push(
          finding("L-12", "error", "Client price is below internal cost.", {
            lineId: line.lineId,
          })
        );
      }
      if (compare(parseDecimal(line.client.total), parseDecimal(line.internal.total)) < 0) {
        findings.push(
          finding("L-16", "warning", "Client net price is below internal cost after discount.", {
            lineId: line.lineId,
          })
        );
      }
    }
  }

  return finalise(findings);
}

export function hasBlockingFindings(findings: LintFinding[]): boolean {
  return findings.some((item) => item.blocking);
}

export function summariseFindings(findings: LintFinding[]): {
  errors: number;
  warnings: number;
  advisory: number;
} {
  return findings.reduce(
    (counts, item) => {
      if (item.severity === "error") counts.errors += 1;
      else if (item.severity === "warning") counts.warnings += 1;
      else counts.advisory += 1;
      return counts;
    },
    { errors: 0, warnings: 0, advisory: 0 }
  );
}

export function formatFinding(item: LintFinding): string {
  return `${item.code} ${item.severity}: ${item.message}`;
}
