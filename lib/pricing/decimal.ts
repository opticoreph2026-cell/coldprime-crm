// Exact decimal arithmetic for the pricing engine.
//
// Money and percentages are never represented as binary floats. A value is a
// bigint coefficient plus a decimal scale, e.g. 12.34 is { coefficient: 1234n,
// scale: 2 }. Division rounds half away from zero (Excel ROUND), which is the
// rounding rule recorded in docs/DECISIONS.md §9.
//
// The project targets ES2017, so this file uses BigInt(...) calls rather than
// bigint literals.

export interface DecimalValue {
  coefficient: bigint;
  scale: number;
}

export const ZERO = BigInt(0);
const ONE = BigInt(1);
const TWO = BigInt(2);
const TEN = BigInt(10);
const HUNDRED = BigInt(100);
const TEN_THOUSAND = BigInt(10000);

/** Calculation precision for repeating divisions; final money rounds to 2. */
export const CALC_SCALE = 18;

export class PricingInputError extends Error {
  readonly lineId?: string;
  readonly field?: string;

  constructor(message: string, options: { lineId?: string; field?: string } = {}) {
    super(message);
    this.name = "PricingInputError";
    this.lineId = options.lineId;
    this.field = options.field;
  }
}

export function pow10(exponent: number): bigint {
  if (!Number.isInteger(exponent) || exponent < 0) {
    throw new Error(`Invalid power of ten: ${exponent}`);
  }
  let result = ONE;
  for (let i = 0; i < exponent; i += 1) result *= TEN;
  return result;
}

function normalize(value: DecimalValue): DecimalValue {
  let { coefficient, scale } = value;
  if (coefficient === ZERO) return { coefficient: ZERO, scale: 0 };
  while (scale > 0 && coefficient % TEN === ZERO) {
    coefficient /= TEN;
    scale -= 1;
  }
  return { coefficient, scale };
}

/**
 * Parse a plain decimal string. Exponents, commas and currency symbols are
 * rejected on purpose: callers must pass normalised data.
 */
export function parseDecimal(value: string | number): DecimalValue {
  const text = typeof value === "number" ? String(value) : value.trim();
  const match = /^([+-]?)(\d*)(?:\.(\d*))?$/.exec(text);
  if (!match || (match[2] === "" && (match[3] ?? "") === "")) {
    throw new PricingInputError(`Invalid decimal value: "${String(value)}"`);
  }
  const sign = match[1] === "-" ? -ONE : ONE;
  const integerPart = match[2] === "" ? "0" : match[2];
  const fractionPart = match[3] ?? "";
  const digits = `${integerPart}${fractionPart}`.replace(/^0+(?=\d)/, "");
  return normalize({
    coefficient: sign * BigInt(digits === "" ? "0" : digits),
    scale: fractionPart.length,
  });
}

export function fromInt(value: bigint | number): DecimalValue {
  if (typeof value === "number" && !Number.isSafeInteger(value)) {
    throw new PricingInputError(`Integer is outside the safe range: ${value}`);
  }
  return { coefficient: BigInt(value), scale: 0 };
}

export function fromCentavos(centavos: bigint): DecimalValue {
  return { coefficient: centavos, scale: 2 };
}

export function add(left: DecimalValue, right: DecimalValue): DecimalValue {
  const scale = Math.max(left.scale, right.scale);
  return normalize({
    coefficient:
      left.coefficient * pow10(scale - left.scale) +
      right.coefficient * pow10(scale - right.scale),
    scale,
  });
}

export function subtract(left: DecimalValue, right: DecimalValue): DecimalValue {
  return add(left, negate(right));
}

export function negate(value: DecimalValue): DecimalValue {
  return { coefficient: -value.coefficient, scale: value.scale };
}

export function abs(value: DecimalValue): DecimalValue {
  return value.coefficient < ZERO ? negate(value) : value;
}

export function multiply(left: DecimalValue, right: DecimalValue): DecimalValue {
  return normalize({
    coefficient: left.coefficient * right.coefficient,
    scale: left.scale + right.scale,
  });
}

/** Divide and round half away from zero at the requested scale. */
export function divide(
  left: DecimalValue,
  right: DecimalValue,
  scale: number = CALC_SCALE
): DecimalValue {
  if (right.coefficient === ZERO) {
    throw new PricingInputError("Division by zero");
  }
  const numerator = left.coefficient * pow10(right.scale + scale);
  const denominator = right.coefficient * pow10(left.scale);
  return { coefficient: divideRound(numerator, denominator), scale };
}

/** Round to `scale` decimal places, half away from zero. */
export function roundTo(value: DecimalValue, scale = 2): DecimalValue {
  if (value.scale === scale) return value;
  if (value.scale < scale) {
    return {
      coefficient: value.coefficient * pow10(scale - value.scale),
      scale,
    };
  }
  return {
    coefficient: divideRound(value.coefficient, pow10(value.scale - scale)),
    scale,
  };
}

export function divideRound(numerator: bigint, denominator: bigint): bigint {
  if (denominator === ZERO) throw new PricingInputError("Division by zero");
  const negative = (numerator < ZERO) !== (denominator < ZERO);
  const absoluteNumerator = numerator < ZERO ? -numerator : numerator;
  const absoluteDenominator = denominator < ZERO ? -denominator : denominator;
  const quotient = absoluteNumerator / absoluteDenominator;
  const remainder = absoluteNumerator % absoluteDenominator;
  const rounded = remainder * TWO >= absoluteDenominator ? quotient + ONE : quotient;
  return negative ? -rounded : rounded;
}

export function compare(left: DecimalValue, right: DecimalValue): number {
  const scale = Math.max(left.scale, right.scale);
  const a = left.coefficient * pow10(scale - left.scale);
  const b = right.coefficient * pow10(scale - right.scale);
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

export function isZero(value: DecimalValue): boolean {
  return value.coefficient === ZERO;
}

export function isNegative(value: DecimalValue): boolean {
  return value.coefficient < ZERO;
}

/** amount × bps / 10,000, unrounded. */
export function percentOf(amount: DecimalValue, basisPoints: number): DecimalValue {
  return divide(
    multiply(amount, fromInt(BigInt(basisPoints))),
    fromInt(TEN_THOUSAND),
    CALC_SCALE
  );
}

/** amount × (1 + bps / 10,000), unrounded. */
export function applyMarkup(amount: DecimalValue, basisPoints: number): DecimalValue {
  return add(amount, percentOf(amount, basisPoints));
}

/** amount ÷ (1 − bps / 10,000), unrounded. */
export function grossUp(amount: DecimalValue, discountBasisPoints: number): DecimalValue {
  if (discountBasisPoints < 0 || discountBasisPoints >= 10000) {
    throw new PricingInputError(`Invalid gross-up discount: ${discountBasisPoints} bps`);
  }
  return divide(
    multiply(amount, fromInt(TEN_THOUSAND)),
    fromInt(TEN_THOUSAND - BigInt(discountBasisPoints)),
    CALC_SCALE
  );
}

/** Format a decimal as a fixed-scale string, rounding half away from zero. */
export function formatDecimal(value: DecimalValue, scale = 2): string {
  const rounded = roundTo(value, scale);
  const negative = rounded.coefficient < ZERO;
  const digits = (negative ? -rounded.coefficient : rounded.coefficient).toString();
  const padded = digits.padStart(scale + 1, "0");
  const integerPart = padded.slice(0, padded.length - scale);
  const fractionPart = scale === 0 ? "" : padded.slice(padded.length - scale);
  const sign = negative && rounded.coefficient !== ZERO ? "-" : "";
  return scale === 0 ? `${sign}${integerPart}` : `${sign}${integerPart}.${fractionPart}`;
}

/** Convert to integer centavos, rounding half away from zero. */
export function toCentavos(value: DecimalValue): bigint {
  return roundTo(value, 2).coefficient;
}

/** Parse a money string to centavos (via exact decimal, then rounding). */
export function parseMoneyToCentavos(value: string | number): bigint {
  return toCentavos(parseDecimal(value));
}

/** Parse a quantity with up to six fractional digits. */
export function parseQuantity(value: string | number): DecimalValue {
  const parsed = parseDecimal(value);
  if (parsed.scale <= 6) return parsed;
  return roundTo(parsed, 6);
}

export function multiplyByQuantity(amount: DecimalValue, quantity: DecimalValue): DecimalValue {
  return multiply(amount, quantity);
}

export function minDecimal(left: DecimalValue, right: DecimalValue): DecimalValue {
  return compare(left, right) <= 0 ? left : right;
}

export function maxDecimal(left: DecimalValue, right: DecimalValue): DecimalValue {
  return compare(left, right) >= 0 ? left : right;
}

export function sumDecimals(values: DecimalValue[]): DecimalValue {
  return values.reduce((total, value) => add(total, value), fromInt(ZERO));
}

export { HUNDRED, TEN_THOUSAND };
