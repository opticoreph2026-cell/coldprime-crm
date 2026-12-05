// Amount in words for quotation totals. The workbook prints "Pesos" and
// "Centavos"; this module follows that format and rounds to centavos first.

import { abs, formatDecimal, isNegative, toCentavos } from "./decimal";
import type { DecimalValue } from "./decimal";

const ZERO = BigInt(0);
const ONE = BigInt(1);
const THOUSAND = BigInt(1000);
const HUNDRED = BigInt(100);

const ONES = [
  "",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
  "Seventeen",
  "Eighteen",
  "Nineteen",
];

const TENS = [
  "",
  "",
  "Twenty",
  "Thirty",
  "Forty",
  "Fifty",
  "Sixty",
  "Seventy",
  "Eighty",
  "Ninety",
];

const SCALES = [
  "",
  "Thousand",
  "Million",
  "Billion",
  "Trillion",
  "Quadrillion",
  "Quintillion",
  "Sextillion",
];

function underOneThousand(value: number): string {
  const parts: string[] = [];
  const hundreds = Math.floor(value / 100);
  const remainder = value % 100;
  if (hundreds > 0) parts.push(`${ONES[hundreds]} Hundred`);
  if (remainder > 0) {
    if (remainder < 20) {
      parts.push(ONES[remainder]);
    } else {
      const tens = Math.floor(remainder / 10);
      const ones = remainder % 10;
      parts.push(ones === 0 ? TENS[tens] : `${TENS[tens]}-${ONES[ones]}`);
    }
  }
  return parts.join(" ");
}

function integerWords(value: bigint): string {
  if (value === ZERO) return "Zero";
  const groups: number[] = [];
  let remainder = value;
  while (remainder > ZERO) {
    groups.push(Number(remainder % THOUSAND));
    remainder /= THOUSAND;
  }
  if (groups.length > SCALES.length) {
    throw new Error("Amount is too large to express in words");
  }
  const parts: string[] = [];
  for (let index = groups.length - 1; index >= 0; index -= 1) {
    const group = groups[index];
    if (group === 0) continue;
    const suffix = SCALES[index];
    parts.push(suffix === "" ? underOneThousand(group) : `${underOneThousand(group)} ${suffix}`);
  }
  return parts.join(" ");
}

function centavosWords(centavos: bigint): string {
  return underOneThousand(Number(centavos));
}

/** Render an amount as "One Hundred Pesos and 25 Centavos". */
export function amountInWords(value: DecimalValue): string {
  const negative = isNegative(value);
  const centavos = toCentavos(abs(value));
  const pesos = centavos / HUNDRED;
  const cents = centavos % HUNDRED;
  const pesoWords = `${integerWords(pesos)} ${pesos === ONE ? "Peso" : "Pesos"}`;
  const words =
    cents === ZERO
      ? pesoWords
      : `${pesoWords} and ${centavosWords(cents)} ${cents === ONE ? "Centavo" : "Centavos"}`;
  return negative ? `Minus ${words}` : words;
}

export function formatMoney(value: DecimalValue): string {
  return formatDecimal(value, 2);
}
