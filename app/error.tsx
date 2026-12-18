"use client";

import Image from "next/image";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button, Card } from "@/components/ui";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="iaq-splash flex min-h-[70vh] items-center justify-center p-6">
      <Card padding={24} className="w-full max-w-md text-center">
        <Image
          src="/brand/coldprime-logo.png"
          alt="Coldprime IAQ"
          width={52}
          height={52}
          unoptimized
          className="mx-auto mb-3 h-[52px] w-[52px] object-contain"
        />
        <span className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-[#fdecec] text-danger">
          <AlertTriangle size={22} />
        </span>
        <h2 className="mb-2 text-lg font-bold text-ink">Something went wrong</h2>
        <p className="mb-2 text-[13px] leading-relaxed text-ink-muted">
          An unexpected error interrupted this page. Your data is safe - try
          again, or return to the dashboard.
        </p>
        {error.digest && (
          <p className="mb-4 font-mono text-[11px] text-ink-muted">
            Reference: {error.digest}
          </p>
        )}
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <Button variant="primary" onClick={reset}>
            <RotateCcw size={14} /> Try again
          </Button>
          <a href="/dashboard" className="btn btn-secondary">
            Back to dashboard
          </a>
        </div>
      </Card>
    </div>
  );
}
