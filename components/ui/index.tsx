"use client";

import React, { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, CheckCircle2, ChevronDown, Search, X } from "lucide-react";
import { useDialogFocus } from "@/lib/dialog-focus";
import { IaqLoader } from "@/components/brand/iaq-loader";

export function Modal({ open, title, subtitle, onClose, children, footer, width = 560 }: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  width?: number;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogFocus(open, onClose, dialogRef);

  if (!open) return null;

  const dialog = (
    <div
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-ink/40 p-4 backdrop-blur-[2px]"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="flex max-h-[90vh] w-full flex-col overflow-hidden rounded-xl border border-line bg-white shadow-[0_24px_48px_rgba(17,24,39,0.2)] focus:outline-none"
        style={{ maxWidth: width }}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-line bg-white px-5 py-3.5">
          <div className="min-w-0">
            <h2 className="m-0 text-[14px] font-semibold text-ink">{title}</h2>
            {subtitle && <p className="mt-0.5 text-[12px] text-ink-muted">{subtitle}</p>}
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="shell-icon-btn"
          >
            <X size={16} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-5">{children}</div>
        {footer && (
          <div className="flex shrink-0 justify-end gap-2 border-t border-line bg-[#f9fafb] px-5 py-3">
            {footer}
          </div>
        )}
      </div>
    </div>
  );

  if (typeof document === "undefined") return dialog;
  return createPortal(dialog, document.body);
}

/**
 * ClickUp-style slide-over Drawer for compact Create/Edit workflows without
 * blocking the context behind a heavy centered dialog.
 */
export function Drawer({
  open,
  title,
  subtitle,
  onClose,
  children,
  footer,
  width = 520,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  width?: number;
}) {
  const drawerRef = useRef<HTMLDivElement>(null);
  useDialogFocus(open, onClose, drawerRef);

  if (!open) return null;

  const panel = (
    <div
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex justify-end bg-ink/35 backdrop-blur-[1px]"
    >
      <div
        ref={drawerRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="drawer-slide-in flex h-full w-full flex-col border-l border-line bg-white shadow-[-16px_0_40px_rgba(17,24,39,0.16)] focus:outline-none"
        style={{ maxWidth: width }}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-line bg-white px-5 py-3.5">
          <div className="min-w-0">
            <h2 className="m-0 truncate text-[14px] font-semibold text-ink">{title}</h2>
            {subtitle && <p className="mt-0.5 truncate text-[12px] text-ink-muted">{subtitle}</p>}
          </div>
          <button type="button" aria-label="Close" onClick={onClose} className="shell-icon-btn">
            <X size={16} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && (
          <div className="flex shrink-0 justify-end gap-2 border-t border-line bg-[#f9fafb] px-5 py-3">
            {footer}
          </div>
        )}
      </div>
    </div>
  );

  if (typeof document === "undefined") return panel;
  return createPortal(panel, document.body);
}

/**
 * Collapsible secondary section for forms (keeps Essential fields up top and
 * optional / advanced details compactly tucked away until needed).
 */
export function CollapsibleSection({
  title = "More details",
  hint,
  defaultOpen = false,
  className = "",
  children,
}: {
  title?: string;
  hint?: string;
  defaultOpen?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  const [expanded, setExpanded] = useState(defaultOpen);
  return (
    <div className={`rounded-lg border border-line bg-[#f9fafb] ${className}`}>
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-[12px] font-medium text-ink-muted hover:text-ink"
      >
        <span>
          {title}
          {hint && <span className="ml-1.5 text-[11px] font-normal text-ink-muted/80">({hint})</span>}
        </span>
        <ChevronDown
          size={14}
          className={`shrink-0 transition-transform ${expanded ? "rotate-180" : ""}`}
        />
      </button>
      {expanded && <div className="border-t border-line bg-white p-3">{children}</div>}
    </div>
  );
}

export function ConfirmDialog({ open, title = "Are you sure?", message, confirmLabel = "Delete", cancelLabel = "Cancel", danger = true, busy = false, onConfirm, onCancel }: {
  open: boolean;
  title?: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal
      open={open}
      title={title}
      onClose={onCancel}
      width={420}
      footer={
        <>
          <Button variant="secondary" onClick={onCancel} disabled={busy}>{cancelLabel}</Button>
          <Button variant={danger ? "danger" : "primary"} onClick={onConfirm} busy={busy}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <p className="m-0 text-[13px] leading-relaxed text-ink">{message}</p>
    </Modal>
  );
}

export function PageHeader({ title, subtitle, actions }: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0">
        <h1 className="m-0 text-[18px] font-bold tracking-tight text-ink">{title}</h1>
        {subtitle && <p className="mt-0.5 text-[12px] text-ink-muted">{subtitle}</p>}
      </div>
      {actions && <div className="ml-auto flex flex-wrap items-center justify-end gap-2">{actions}</div>}
    </div>
  );
}

export function ErrorBanner({ message, children }: { message: string; children?: React.ReactNode }) {
  if (!message) return null;
  return (
    <div role="alert" className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#fecaca] bg-[#fef2f2] px-3.5 py-2.5 text-[13px] text-danger">
      <div className="flex min-w-0 items-center gap-2">
        <AlertCircle size={15} className="shrink-0" />
        <span className="min-w-0 break-words">{message}</span>
      </div>
      {children}
    </div>
  );
}

export function NoticeBanner({ message, children }: { message: string; children?: React.ReactNode }) {
  if (!message) return null;
  return (
    <div role="status" className="mb-3 flex items-center justify-between gap-3 rounded-lg border border-[#bbf7d0] bg-[#f0fdf4] px-3.5 py-2.5 text-[13px] text-[#166534]">
      <div className="flex items-center gap-2">
        <CheckCircle2 size={15} className="shrink-0" />
        <span>{message}</span>
      </div>
      {children}
    </div>
  );
}

export function EmptyRow({ colSpan, message }: { colSpan: number; message: string }) {
  return (
    <tr>
      <td colSpan={colSpan} className="p-8 text-center text-[13px] text-ink-muted">{message}</td>
    </tr>
  );
}

export function EmptyState({ message, action }: { message: string; action?: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-line bg-white p-8 text-center text-[13px] text-ink-muted shadow-[0_1px_2px_rgba(17,24,39,0.03)]">
      <div>{message}</div>
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

export function LoadingState({ message = "Loading..." }: { message?: string }) {
  return (
    <div role="status" aria-live="polite" className="flex items-center justify-center gap-2.5 p-10 text-[13px] text-ink-muted">
      <IaqLoader size={28} />
      <span>{message}</span>
    </div>
  );
}

export function Skeleton({ className = "h-4 w-full" }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`animate-pulse rounded bg-[#e5e7eb]/80 motion-reduce:animate-none ${className}`}
    />
  );
}

export function TableSkeleton({ rows = 6, cols = 5 }: { rows?: number; cols?: number }) {
  return (
    <div role="status" aria-label="Loading records" className="overflow-hidden rounded-lg border border-line bg-white">
      <div className="grid gap-3 border-b border-line bg-[#f9fafb] px-3 py-2.5" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
        {Array.from({ length: cols }).map((_, idx) => (
          <Skeleton key={idx} className="h-3 w-20" />
        ))}
      </div>
      <div className="divide-y divide-[#f1f5f9]">
        {Array.from({ length: rows }).map((_, rIdx) => (
          <div
            key={rIdx}
            className="grid items-center gap-3 px-3 py-2.5"
            style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
          >
            {Array.from({ length: cols }).map((_, cIdx) => (
              <Skeleton key={cIdx} className={`h-3.5 ${cIdx === 0 ? "w-4/5" : "w-3/5"}`} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function DetailSkeleton() {
  return (
    <div role="status" aria-label="Loading record" className="space-y-4">
      <div className="rounded-lg border border-line bg-white p-4">
        <Skeleton className="h-5 w-56" />
        <Skeleton className="mt-2 h-3.5 w-36" />
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="rounded-lg border border-line bg-white p-3">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="mt-2 h-4 w-24" />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="space-y-3 rounded-lg border border-line bg-white p-4 lg:col-span-2">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-24 w-full" />
        </div>
        <div className="space-y-3 rounded-lg border border-line bg-white p-4">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-20 w-full" />
        </div>
      </div>
    </div>
  );
}

export function AvatarBadge({ name, size = "sm" }: { name?: string | null; size?: "sm" | "md" }) {
  const label = (name || "?").trim();
  const initials = label
    .split(/[\s@.]+/)
    .filter(Boolean)
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase() || "?";
  const sizeClass = size === "md" ? "h-6 w-6 text-[10px]" : "h-5 w-5 text-[9px]";
  return (
    <span
      title={label}
      className={`inline-flex shrink-0 items-center justify-center rounded-full bg-brand-light font-bold text-brand ring-1 ring-brand/15 ${sizeClass}`}
    >
      {initials}
    </span>
  );
}

export function Pagination({ page, total, limit = 50, onPage }: {
  page: number;
  total: number;
  limit?: number;
  onPage: (page: number) => void;
}) {
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const start = total === 0 ? 0 : (page - 1) * limit + 1;
  const end = Math.min(total, page * limit);
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2.5 text-[12px] text-ink-muted tabular-nums">
      <span>Showing {start}–{end} of {total}</span>
      <div className="flex items-center gap-1.5">
        <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>Prev</Button>
        <span className="px-2 font-medium text-ink">Page {page} of {totalPages}</span>
        <Button variant="secondary" size="sm" disabled={page >= totalPages} onClick={() => onPage(page + 1)}>Next</Button>
      </div>
    </div>
  );
}

export function SearchInput({ value, onChange, placeholder, width = 260 }: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  width?: number | string;
}) {
  const resolvedWidth = typeof width === "number" ? `${width}px` : width;
  return (
    <div className="relative max-w-full" style={{ width: resolvedWidth }}>
      <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-muted" />
      <input
        type="search"
        aria-label={placeholder || "Search"}
        placeholder={placeholder}
        className="w-full pl-8 pr-7"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      {value && (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => onChange("")}
          className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-ink-muted hover:bg-shell hover:text-ink"
        >
          <X size={13} />
        </button>
      )}
    </div>
  );
}

export function FormField({ label, required, span, className = "", children }: {
  label: string;
  required?: boolean;
  span?: 2;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={[span === 2 ? "sm:col-span-2" : "", className].filter(Boolean).join(" ") || undefined}>
      <label className="field-label">
        {label}{required && <span className="text-danger"> *</span>}
      </label>
      {children}
    </div>
  );
}

const BADGE_COLORS: Record<string, string> = {
  gray: "badge-gray",
  blue: "badge-blue",
  navy: "badge-navy",
  green: "badge-green",
  red: "badge-red",
  yellow: "badge-yellow",
  purple: "badge-purple",
};

export function Badge({ color = "blue", title, children }: {
  color?: keyof typeof BADGE_COLORS | string;
  title?: string;
  children: React.ReactNode;
}) {
  return <span className={`badge ${BADGE_COLORS[color] || BADGE_COLORS.gray}`} title={title}>{children}</span>;
}

const CARD_PADDING: Record<number, string> = {
  0: "p-0",
  12: "p-3",
  16: "p-4",
  20: "p-5",
  24: "p-6",
};

export function Card({ children, padding = 20, className = "" }: {
  children: React.ReactNode;
  padding?: number;
  className?: string;
}) {
  const padClass = CARD_PADDING[padding];
  return (
    <div
      className={`rounded-lg border border-line bg-white shadow-[0_1px_2px_rgba(17,24,39,0.03)] ${padClass ?? ""} ${className}`}
      style={padClass === undefined ? { padding } : undefined}
    >
      {children}
    </div>
  );
}

type ButtonVariant = "primary" | "secondary" | "danger" | "ghost";

export function Button({ variant = "primary", size, type = "button", form, disabled, busy, onClick, className = "", title, children }: {
  variant?: ButtonVariant;
  size?: "sm";
  type?: "button" | "submit";
  form?: string;
  disabled?: boolean;
  busy?: boolean;
  onClick?: React.MouseEventHandler<HTMLButtonElement>;
  className?: string;
  title?: string;
  children: React.ReactNode;
}) {
  const cls = ["btn", `btn-${variant}`, size === "sm" ? "btn-sm" : "", className].filter(Boolean).join(" ");
  return (
    <button type={type} form={form} className={cls} disabled={disabled || busy} onClick={onClick} title={title}>
      {busy ? "Working\u2026" : children}
    </button>
  );
}

export { MoneyInput, IntegerInput, type MoneyInputProps, type IntegerInputProps } from "./number-inputs";

export function Table({ columns, children, className = "" }: {
  columns?: string[];
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className="overflow-hidden rounded-lg border border-line bg-white shadow-[0_1px_2px_rgba(17,24,39,0.03)]">
      <table className={`border-0 ${className}`}>
        {columns && (
          <thead>
            <tr>{columns.map((c) => <th key={c}>{c}</th>)}</tr>
          </thead>
        )}
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
