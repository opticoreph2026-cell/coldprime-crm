"use client";

import { Ban, Eye, EyeOff, Flame, RotateCcw, Trash2 } from "lucide-react";
import { Badge, Button, EmptyState, LoadingState } from "@/components/ui";
import type { EmailLog, MailViewState } from "@/lib/types";

export function SentHistoryTab({
  logs,
  showDeleted,
  onToggleShowDeleted,
  viewLog,
  onViewSentLog,
  onOptOut,
  onDeleteLog,
  canViewMail,
  canReviewDeleted,
  canPurge,
}: {
  logs: EmailLog[];
  showDeleted: boolean;
  onToggleShowDeleted: () => void;
  viewLog: MailViewState | null;
  onViewSentLog: (log: EmailLog) => void;
  onOptOut: (log: EmailLog) => void;
  onDeleteLog: (log: EmailLog) => void;
  canViewMail: boolean;
  canReviewDeleted: boolean;
  canPurge: boolean;
}) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[13px] font-semibold text-ink">
          {showDeleted ? "Deleted Emails" : "Sent Emails"} ({logs.length})
        </h2>
        {canReviewDeleted && (
          <Button variant={showDeleted ? "primary" : "secondary"} size="sm" onClick={onToggleShowDeleted}>
            {showDeleted ? <RotateCcw size={13} /> : <Trash2 size={13} />}
            {showDeleted ? "Back to sent history" : "Deleted emails"}
          </Button>
        )}
      </div>

      {logs.length === 0 ? (
        <EmptyState
          message={
            showDeleted
              ? "No deleted emails."
              : "No emails sent yet. Compose one to get started."
          }
        />
      ) : (
        <div className="flex flex-col gap-1.5">
          {logs.map((log) => {
            const isOpen = viewLog?.key === log.id;
            return (
              <div
                key={log.id}
                className={`rounded-md border border-line p-3 ${
                  log.status === "FAILED" ? "bg-[#fdecec]" : "bg-white"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                  <div className="min-w-0">
                    <div className="truncate font-medium text-ink">{log.subject}</div>
                    <div className="text-[11px] text-ink-muted">
                      To: {log.toName || log.toEmail} · {new Date(log.sentAt).toLocaleString()}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1">
                    <Badge color={log.status === "SENT" ? "green" : "red"}>{log.status}</Badge>
                    {log.status === "SENT" && !showDeleted && canViewMail && (
                      <Button variant="secondary" size="sm" onClick={() => onViewSentLog(log)}>
                        {isOpen && viewLog.data ? <EyeOff size={12} /> : <Eye size={12} />}
                        {isOpen && viewLog.loading ? "Loading…" : isOpen && viewLog.data ? "Hide" : "View"}
                      </Button>
                    )}
                    {!showDeleted && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => onOptOut(log)}
                        title={`Mark ${log.toEmail} as opted out`}
                      >
                        <Ban size={12} /> Opt out
                      </Button>
                    )}
                    {(!showDeleted || canPurge) && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-danger"
                        onClick={() => onDeleteLog(log)}
                      >
                        {showDeleted ? <Flame size={12} /> : <Trash2 size={12} />}
                        {showDeleted ? "Purge" : "Delete"}
                      </Button>
                    )}
                  </div>
                </div>

                {log.errorCode && (
                  <div className="mt-1.5 text-[11px] text-danger">Error: {log.errorCode}</div>
                )}

                {isOpen && (
                  <div className="mt-2 border-t border-[#ecebea] pt-2">
                    {viewLog.loading ? (
                      <LoadingState message="Loading message…" />
                    ) : viewLog.error ? (
                      <div className="text-[12px] text-danger">{viewLog.error}</div>
                    ) : viewLog.data ? (
                      viewLog.data.html ? (
                        <iframe
                          srcDoc={viewLog.data.html}
                          sandbox=""
                          className="h-[240px] w-full rounded border border-line bg-white"
                        />
                      ) : (
                        <pre className="whitespace-pre-wrap rounded bg-[#fafaf9] p-2 font-mono text-[12px]">
                          {viewLog.data.text || "(empty)"}
                        </pre>
                      )
                    ) : null}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
