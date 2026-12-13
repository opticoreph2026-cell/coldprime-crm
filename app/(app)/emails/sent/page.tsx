"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Mail, Plus } from "lucide-react";
import type { EmailLog } from "@/lib/types";
import { Badge, Card, EmptyState, LoadingState, PageHeader } from "@/components/ui";

export default function SentPage() {
  const [logs, setLogs] = useState<EmailLog[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/emails/logs")
      .then((r) => r.json())
      .then((res) => setLogs(res.data || []))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="page page-center">
      <PageHeader
        title="Sent Emails"
        subtitle={`${logs.length} sent log entries`}
        actions={
          <Link href="/emails/compose" className="btn btn-primary btn-sm">
            <Plus size={14} /> Compose Email
          </Link>
        }
      />

      <div className="page-scroll">
        {loading ? (
          <LoadingState message="Loading sent emails…" />
        ) : logs.length === 0 ? (
          <EmptyState
            message="No emails sent yet."
            action={
              <Link href="/emails/compose" className="btn btn-primary btn-sm">
                <Mail size={14} /> Compose Email
              </Link>
            }
          />
        ) : (
          <div className="flex flex-col gap-2">
            {logs.map((log) => (
              <Card
                key={log.id}
                padding={16}
                className={log.status === "FAILED" ? "border-[#f5c2c7] bg-[#fdecec]" : ""}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-[13px] font-semibold text-ink">{log.subject}</div>
                    <div className="mt-0.5 text-[12px] text-ink-muted">
                      To: {log.toName || log.toEmail} · {new Date(log.sentAt).toLocaleString()}
                    </div>
                  </div>
                  <Badge color={log.status === "SENT" ? "green" : log.status === "FAILED" ? "red" : "yellow"}>
                    {log.status}
                  </Badge>
                </div>
                {log.errorCode && (
                  <div className="mt-2 text-[12px] text-danger">Error: {log.errorCode}</div>
                )}
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
