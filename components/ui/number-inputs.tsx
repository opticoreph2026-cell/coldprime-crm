"use client";

import { useState } from "react";
import {
  clampIntegerString,
  finalizeMoneyString,
  formatDecimalForDisplay,
  normalizeDecimalString,
  normalizeIntegerString,
} from "@/lib/format-number";

export interface MoneyInputProps {
  value: string;
  onChange: (normalizedValue: string) => void;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  required?: boolean;
  allowNegative?: boolean;
  decimals?: number;
  prefix?: string | null;
  ariaLabel?: string;
}

export function MoneyInput({
  value,
  onChange,
  placeholder = "0.00",
  className = "w-full",
  disabled = false,
  required = false,
  allowNegative = false,
  decimals = 2,
  prefix = "₱",
  ariaLabel,
}: MoneyInputProps) {
  const [focused, setFocused] = useState(false);

  const displayValue = focused
    ? value
    : formatDecimalForDisplay(value, { decimals, padDecimals: true, allowNegative });

  const inputEl = (
    <input
      type="text"
      inputMode="decimal"
      aria-label={ariaLabel}
      disabled={disabled}
      required={required}
      placeholder={placeholder}
      className={`${className} ${prefix ? "pl-6" : ""}`}
      value={displayValue}
      onFocus={() => setFocused(true)}
      onChange={(e) => {
        onChange(normalizeDecimalString(e.target.value, { decimals, allowNegative }));
      }}
      onBlur={() => {
        setFocused(false);
        const finalized = finalizeMoneyString(value, {
          decimals,
          allowNegative,
          padDecimals: true,
        });
        if (finalized !== value) {
          onChange(finalized);
        }
      }}
    />
  );

  if (!prefix) return inputEl;

  return (
    <div className="relative w-full">
      <span
        aria-hidden="true"
        className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[12px] font-medium text-ink-muted"
      >
        {prefix}
      </span>
      {inputEl}
    </div>
  );
}

export interface IntegerInputProps {
  value: string;
  onChange: (normalizedValue: string) => void;
  min?: number;
  max?: number;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  required?: boolean;
  ariaLabel?: string;
}

export function IntegerInput({
  value,
  onChange,
  min,
  max,
  placeholder,
  className = "w-full",
  disabled = false,
  required = false,
  ariaLabel,
}: IntegerInputProps) {
  const allowNegative = min !== undefined && min < 0;

  return (
    <input
      type="text"
      inputMode="numeric"
      aria-label={ariaLabel}
      disabled={disabled}
      required={required}
      placeholder={placeholder}
      className={className}
      value={value}
      onChange={(e) => {
        onChange(normalizeIntegerString(e.target.value, { allowNegative }));
      }}
      onBlur={() => {
        const clamped = clampIntegerString(value, min, max);
        if (clamped !== value) {
          onChange(clamped);
        }
      }}
    />
  );
}
