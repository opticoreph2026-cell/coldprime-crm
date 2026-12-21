/**
 * Shared money and integer formatting/parsing utilities.
 * Keeps centavos intact (2 decimal places) and ensures pasted formatted
 * strings (e.g. "₱1,250,000.50") normalize cleanly before API submission.
 */

export function fmtMoney(
  value?: number | string | null,
  currency = "PHP"
): string {
  if (value === null || value === undefined || value === "") return "—";
  const num = typeof value === "number" ? value : Number(String(value).replace(/,/g, ""));
  if (!Number.isFinite(num)) return "—";
  return new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

/** Remove formatting noise (currency prefixes, commas, whitespace) while preserving sign and decimals. */
export function normalizeDecimalString(
  raw: string,
  opts: { decimals?: number; allowNegative?: boolean } = {}
): string {
  const { decimals = 2, allowNegative = false } = opts;
  const trimmed = raw.trim();
  if (!trimmed) return "";

  const isNegative = allowNegative && trimmed.startsWith("-");
  // Strip currency signs, letters, commas, and whitespace.
  const cleaned = trimmed.replace(/[^0-9.]/g, "");
  if (!cleaned) return isNegative ? "-" : "";

  const firstDot = cleaned.indexOf(".");
  let intPart = firstDot === -1 ? cleaned : cleaned.slice(0, firstDot);
  let fracPart = firstDot === -1 ? "" : cleaned.slice(firstDot + 1).replace(/\./g, "");

  if (decimals >= 0 && fracPart.length > decimals) {
    fracPart = fracPart.slice(0, decimals);
  }

  // Collapse excess leading zeros while keeping "0" or "0.xx"
  if (intPart.length > 1) {
    intPart = intPart.replace(/^0+(?=\d)/, "");
  }
  if (intPart === "" && firstDot !== -1) {
    intPart = "0";
  }

  const sign = isNegative ? "-" : "";
  if (decimals === 0 || firstDot === -1) {
    return `${sign}${intPart}`;
  }
  return `${sign}${intPart}.${fracPart}`;
}

/** Format a clean decimal string with comma grouping for display (on blur). */
export function formatDecimalForDisplay(
  raw: string,
  opts: { decimals?: number; padDecimals?: boolean; allowNegative?: boolean } = {}
): string {
  const { decimals = 2, padDecimals = true, allowNegative = false } = opts;
  const normalized = normalizeDecimalString(raw, { decimals, allowNegative });
  if (!normalized || normalized === "-") return "";

  const negative = normalized.startsWith("-");
  const unsigned = negative ? normalized.slice(1) : normalized;
  const [intRaw = "0", fracRaw = ""] = unsigned.split(".");

  const intGrouped = intRaw.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const sign = negative ? "-" : "";

  if (decimals <= 0) return `${sign}${intGrouped}`;
  if (padDecimals) {
    return `${sign}${intGrouped}.${fracRaw.padEnd(decimals, "0")}`;
  }
  return fracRaw ? `${sign}${intGrouped}.${fracRaw}` : `${sign}${intGrouped}`;
}

/** Final normalized numeric string suitable for API submission / blur sync. */
export function finalizeMoneyString(
  raw: string,
  opts: { decimals?: number; allowNegative?: boolean; padDecimals?: boolean } = {}
): string {
  const { decimals = 2, allowNegative = false, padDecimals = false } = opts;
  const normalized = normalizeDecimalString(raw, { decimals, allowNegative });
  if (!normalized || normalized === "-") return "";
  const negative = normalized.startsWith("-");
  const unsigned = negative ? normalized.slice(1) : normalized;
  const [intRaw = "0", fracRaw = ""] = unsigned.split(".");
  const sign = negative ? "-" : "";
  if (decimals <= 0) return `${sign}${intRaw}`;
  if (padDecimals) {
    return `${sign}${intRaw}.${fracRaw.padEnd(decimals, "0")}`;
  }
  return fracRaw ? `${sign}${intRaw}.${fracRaw}` : `${sign}${intRaw}`;
}

/** Normalize pasted/typed integer strings cleanly (supports "1,250" and "1200.00"). */
export function normalizeIntegerString(
  raw: string,
  opts: { allowNegative?: boolean } = {}
): string {
  const { allowNegative = false } = opts;
  const trimmed = raw.trim();
  if (!trimmed) return "";

  const isNegative = allowNegative && trimmed.startsWith("-");
  // If formatted as decimal (e.g. pasted "1,200.00"), drop fractional tail cleanly first.
  const withoutGrouping = trimmed.replace(/[,\s]/g, "");
  const dotIdx = withoutGrouping.indexOf(".");
  const integerSlice = dotIdx >= 0 ? withoutGrouping.slice(0, dotIdx) : withoutGrouping;
  const digits = integerSlice.replace(/\D/g, "");
  if (!digits) return isNegative ? "-" : "";

  const collapsed = digits.length > 1 ? digits.replace(/^0+(?=\d)/, "") : digits;
  return `${isNegative ? "-" : ""}${collapsed}`;
}

/** Clamp normalized integer string to optional [min, max] bounds on blur. */
export function clampIntegerString(
  raw: string,
  min?: number,
  max?: number
): string {
  const normalized = normalizeIntegerString(raw, { allowNegative: min !== undefined && min < 0 });
  if (!normalized || normalized === "-") return "";
  let num = Number.parseInt(normalized, 10);
  if (!Number.isFinite(num)) return "";
  if (min !== undefined && num < min) num = min;
  if (max !== undefined && num > max) num = max;
  return String(num);
}
