"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";

export interface RecordHeaderProps {
  backHref?: string;
  backLabel?: string;
  title: ReactNode;
  subtitle?: ReactNode;
  statusBadge?: ReactNode;
  meta?: ReactNode;
  primaryAction?: ReactNode;
  secondaryActions?: ReactNode;
  className?: string;
}

export function RecordHeader({
  backHref,
  backLabel = "Back",
  title,
  subtitle,
  statusBadge,
  meta,
  primaryAction,
  secondaryActions,
  className = "",
}: RecordHeaderProps) {
  return (
    <header
      className={`sticky top-0 z-20 -mx-4 border-b border-line bg-white/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6 ${className}`}
    >
      <div className="flex flex-col gap-2.5 md:flex-row md:items-center md:justify-between">
        <div className="min-w-0 flex-1 space-y-1">
          {backHref && (
            <Link
              href={backHref}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-muted transition-colors hover:text-ink"
            >
              <ArrowLeft className="h-3 w-3" />
              <span>{backLabel}</span>
            </Link>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="min-w-0 truncate text-[17px] font-semibold tracking-tight text-ink sm:text-[18px]">
              {title}
            </h1>
            {statusBadge}
          </div>
          {(subtitle || meta) && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-muted">
              {subtitle}
              {meta}
            </div>
          )}
        </div>

        {(secondaryActions || primaryAction) && (
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {secondaryActions}
            {primaryAction}
          </div>
        )}
      </div>
    </header>
  );
}
