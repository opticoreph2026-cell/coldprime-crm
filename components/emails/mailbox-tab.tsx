"use client";

import { CheckCheck, ChevronDown, ChevronRight, Inbox, RefreshCw, Send } from "lucide-react";
import { Badge, Button, EmptyState, ErrorBanner, LoadingState } from "@/components/ui";
import type { MailSummary, MailViewState } from "@/lib/types";

export function MailboxTab({
  mailboxFolder,
  onSwitchFolder,
  mailFilter,
  setMailFilter,
  mailList,
  mailListLoading,
  mailListError,
  openMail,
  onToggleMail,
  onRefresh,
  onCheckReplies,
  checkingReplies,
}: {
  mailboxFolder: "inbox" | "sent";
  onSwitchFolder: (folder: "inbox" | "sent") => void;
  mailFilter: "all" | "replies";
  setMailFilter: (v: "all" | "replies") => void;
  mailList: MailSummary[] | null;
  mailListLoading: boolean;
  mailListError: string;
  openMail: MailViewState | null;
  onToggleMail: (m: MailSummary) => void;
  onRefresh: () => void;
  onCheckReplies: () => void;
  checkingReplies: boolean;
}) {
  const shown =
    mailList && mailFilter === "replies" ? mailList.filter((m) => m.matched) : mailList;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            variant={mailboxFolder === "inbox" ? "primary" : "secondary"}
            size="sm"
            onClick={() => onSwitchFolder("inbox")}
          >
            <Inbox size={13} /> Inbox
          </Button>
          <Button
            variant={mailboxFolder === "sent" ? "primary" : "secondary"}
            size="sm"
            onClick={() => onSwitchFolder("sent")}
          >
            <Send size={13} /> Sent
          </Button>
          <select
            value={mailFilter}
            onChange={(e) => setMailFilter(e.target.value as "all" | "replies")}
            className="min-h-0 px-2 py-1 text-[12px]"
          >
            <option value="all">All messages</option>
            <option value="replies">
              {mailboxFolder === "inbox" ? "Replies only" : "CRM sends only"}
            </option>
          </select>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <Button variant="secondary" size="sm" onClick={onRefresh} busy={mailListLoading}>
            <RefreshCw size={13} /> Refresh
          </Button>
          <Button variant="secondary" size="sm" onClick={onCheckReplies} busy={checkingReplies}>
            <CheckCheck size={13} /> Check replies (update statuses)
          </Button>
        </div>
      </div>

      <p className="text-[11px] text-ink-muted">
        Last 30 days — click a message to read it. Highlighted rows match CRM outreach replies or CRM-sent mail.
      </p>

      {mailListLoading && !mailList && <LoadingState message="Loading mailbox…" />}
      {mailListError && (
        <ErrorBanner message={mailListError}>
          <Button variant="secondary" size="sm" onClick={onRefresh}>
            <RefreshCw size={13} /> Retry
          </Button>
        </ErrorBanner>
      )}

      {shown &&
        (shown.length === 0 ? (
          <EmptyState
            message={`No messages${mailFilter === "replies" ? " matched" : ""} in the last 30 days.`}
          />
        ) : (
          <div className="flex flex-col gap-1.5">
            {shown.map((m) => {
              const key = `${mailboxFolder}-${m.uid}`;
              const isOpen = openMail?.key === key;
              return (
                <div
                  key={m.uid}
                  className={`overflow-hidden rounded-md border border-line ${
                    m.matched ? "bg-[#ebf7e6]" : "bg-white"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onToggleMail(m)}
                    className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-[12px] hover:bg-black/[0.02]"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium text-ink">{m.subject}</div>
                      <div className="truncate text-[11px] text-ink-muted">
                        {mailboxFolder === "inbox" ? `From: ${m.from}` : `To: ${m.to}`}
                        {m.date ? ` · ${new Date(m.date).toLocaleString()}` : ""}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {m.matched && (
                        <Badge color={mailboxFolder === "inbox" ? "green" : "blue"}>
                          {mailboxFolder === "inbox" ? "Reply" : "CRM send"}
                          {m.company ? ` · ${m.company.name}` : ""}
                        </Badge>
                      )}
                      {isOpen ? (
                        <ChevronDown size={14} className="text-ink-muted" />
                      ) : (
                        <ChevronRight size={14} className="text-ink-muted" />
                      )}
                    </div>
                  </button>

                  {isOpen && (
                    <div className="border-t border-[#ecebea] bg-white p-3">
                      {openMail?.loading ? (
                        <LoadingState message="Loading message…" />
                      ) : openMail?.error ? (
                        <div className="text-[12px] text-danger">{openMail.error}</div>
                      ) : openMail?.data ? (
                        <div>
                          <div className="mb-2 text-[11px] text-ink-muted">
                            From: {openMail.data.from} · To: {openMail.data.to}
                            {openMail.data.cc ? ` · CC: ${openMail.data.cc}` : ""}
                          </div>
                          {openMail.data.html ? (
                            <iframe
                              srcDoc={openMail.data.html}
                              sandbox=""
                              className="h-[320px] w-full rounded border border-line bg-white"
                            />
                          ) : (
                            <pre className="whitespace-pre-wrap rounded bg-[#fafaf9] p-2.5 font-mono text-[12px]">
                              {openMail.data.text || "(empty)"}
                            </pre>
                          )}
                        </div>
                      ) : null}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ))}
    </div>
  );
}
