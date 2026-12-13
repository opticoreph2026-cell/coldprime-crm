"use client";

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
    <div className="flex min-h-[60vh] items-center justify-center p-6">
      <Card padding={24} className="max-w-md text-center">
        <AlertTriangle size={28} className="mx-auto mb-3 text-danger" />
        <h2 className="mb-2 text-lg font-bold text-ink">Something went wrong</h2>
        <p className="mb-5 text-[13px] text-ink-muted">
          {error.message || "An unexpected error occurred."}
        </p>
        <Button variant="primary" onClick={reset}>
          <RotateCcw size={14} /> Try again
        </Button>
      </Card>
    </div>
  );
}
