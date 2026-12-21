"use client";

import React, { useRef } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, CheckCircle2, Search, X } from "lucide-react";
import { useDialogFocus } from "@/lib/dialog-focus";
import { IaqLoader } from "@/components/brand/iaq-loader";

export function Modal({ open, title, onClose, children, footer, width = 560 }: {
  open: boolean;
  title: string;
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
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-ink/45 p-4 backdrop-blur-[1px]"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="flex max-h-[90vh] w-full flex-col overflow-hidden rounded-lg border border-line bg-white shadow-[0_24px_48px_rgba(0,0,0,0.22)] focus:outline-none"
        style={{ maxWidth: width }}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-line bg-white px-5 py-3.5">
          <h2 className="m-0 text-[15px] font-semibold text-ink">{title}</h2>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="shell-icon-btn"
          >
            <X size={17} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-5">{children}</div>
        {footer && (
          <div className="flex shrink-0 justify-end gap-2 border-t border-line bg-[#fafaf9] px-5 py-3">
            {footer}
          </div>
        )}
      </div>
    </div>
  );

  if (typeof document === "undefined") return dialog;
  return createPortal(dialog, document.body);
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
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0">
        <h1 className="m-0 text-xl font-bold tracking-tight text-ink">{title}</h1>
        {subtitle && <p className="mt-0.5 text-[13px] text-ink-muted">{subtitle}</p>}
      </div>
      {actions && <div className="ml-auto flex flex-wrap items-center justify-end gap-2">{actions}</div>}
    </div>
  );
}

export function ErrorBanner({ message, children }: { message: string; children?: React.ReactNode }) {
  if (!message) return null;
  return (
    <div role="alert" className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-md border border-[#f5c2c7] bg-[#fdecec] px-3.5 py-2.5 text-[13px] text-danger">
      <div className="flex min-w-0 items-center gap-2">
        <AlertCircle size={16} className="shrink-0" />
        <span className="min-w-0 break-words">{message}</span>
      </div>
      {children}
    </div>
  );
}

export function NoticeBanner({ message, children }: { message: string; children?: React.ReactNode }) {
  if (!message) return null;
  return (
    <div role="status" className="mb-3 flex items-center justify-between gap-3 rounded-md border border-[#b7e1ba] bg-[#ebf7e6] px-3.5 py-2.5 text-[13px] text-[#1d6b34]">
      <div className="flex items-center gap-2">
        <CheckCircle2 size={16} className="shrink-0" />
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
    <div className="rounded-md border border-line bg-white p-8 text-center text-[13px] text-ink-muted">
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
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-[12px] text-ink-muted">
      <span>Showing {start}–{end} of {total}</span>
      <div className="flex items-center gap-2">
        <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>Prev</Button>
        <span className="px-2 font-medium text-ink">Page {page} of {totalPages}</span>
        <Button variant="secondary" size="sm" disabled={page >= totalPages} onClick={() => onPage(page + 1)}>Next</Button>
      </div>
    </div>
  );
}

export function SearchInput({ value, onChange, placeholder, width = 280 }: {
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

export function FormField({ label, required, span, children }: {
  label: string;
  required?: boolean;
  span?: 2;
  children: React.ReactNode;
}) {
  return (
    <div className={span === 2 ? "col-span-2" : undefined}>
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

export function Card({ children, padding = 24, className = "" }: {
  children: React.ReactNode;
  padding?: number;
  className?: string;
}) {
  const padClass = CARD_PADDING[padding];
  return (
    <div
      className={`rounded-md border border-line bg-white shadow-[0_1px_2px_rgba(0,0,0,0.03)] ${padClass ?? ""} ${className}`}
      style={padClass === undefined ? { padding } : undefined}
    >
      {children}
    </div>
  );
}

type ButtonVariant = "primary" | "secondary" | "danger" | "ghost";

export function Button({ variant = "primary", size, type = "button", disabled, busy, onClick, className = "", title, children }: {
  variant?: ButtonVariant;
  size?: "sm";
  type?: "button" | "submit";
  disabled?: boolean;
  busy?: boolean;
  onClick?: React.MouseEventHandler<HTMLButtonElement>;
  className?: string;
  title?: string;
  children: React.ReactNode;
}) {
  const cls = ["btn", `btn-${variant}`, size === "sm" ? "btn-sm" : "", className].filter(Boolean).join(" ");
  return (
    <button type={type} className={cls} disabled={disabled || busy} onClick={onClick} title={title}>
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
    <div className="overflow-hidden rounded-md border border-line bg-white">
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
