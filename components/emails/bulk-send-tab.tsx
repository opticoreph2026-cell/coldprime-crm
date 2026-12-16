"use client";

import { Save, Send } from "lucide-react";
import { Button, Card, FormField } from "@/components/ui";
import type { Recipient } from "@/lib/types";

export function BulkSendTab({
  senderName,
  setSenderName,
  phone,
  setPhone,
  senderEmail,
  setSenderEmail,
  cc,
  setCc,
  ccName,
  setCcName,
  savingProfile,
  onSaveProfile,
  subject,
  setSubject,
  body,
  setBody,
  companyTargets,
  filteredCompanies,
  finalTargets,
  selectedSet,
  toggleSelect,
  onSelectAllShown,
  onDeselectAll,
  sendLimit,
  setSendLimit,
  limitNum,
  recipSearch,
  setRecipSearch,
  skipAlreadySent,
  setSkipAlreadySent,
  sending,
  progress,
  onRequestBulkSend,
  showSaveForm,
  onToggleSaveForm,
  templateName,
  setTemplateName,
  savingTemplate,
  onSaveTemplate,
  canManageTemplates,
  result,
}: {
  senderName: string;
  setSenderName: (v: string) => void;
  phone: string;
  setPhone: (v: string) => void;
  senderEmail: string;
  setSenderEmail: (v: string) => void;
  cc: string;
  setCc: (v: string) => void;
  ccName: string;
  setCcName: (v: string) => void;
  savingProfile: boolean;
  onSaveProfile: () => void;
  subject: string;
  setSubject: (v: string) => void;
  body: string;
  setBody: (v: string) => void;
  companyTargets: Recipient[];
  filteredCompanies: Recipient[];
  finalTargets: Recipient[];
  selectedSet: Set<string>;
  toggleSelect: (id: string) => void;
  onSelectAllShown: () => void;
  onDeselectAll: () => void;
  sendLimit: string;
  setSendLimit: (v: string) => void;
  limitNum: number;
  recipSearch: string;
  setRecipSearch: (v: string) => void;
  skipAlreadySent: boolean;
  setSkipAlreadySent: (v: boolean) => void;
  sending: boolean;
  progress: { done: number; total: number } | null;
  onRequestBulkSend: () => void;
  showSaveForm: boolean;
  onToggleSaveForm: () => void;
  templateName: string;
  setTemplateName: (v: string) => void;
  savingTemplate: boolean;
  onSaveTemplate: () => void;
  canManageTemplates: boolean;
  result: { sent: number; failed: number; skipped: number } | null;
}) {
  return (
    <div className="space-y-3">
      <Card padding={12} className="bg-[#fafaf9]">
        <div className="text-[12px] font-semibold text-ink">
          Bulk Send — {finalTargets.length} of {companyTargets.length} companies selected
        </div>
        <div className="mt-0.5 text-[11px] text-ink-muted">
          <code>{"{{companyName}}"}</code> is replaced from the database for each recipient. Edit{" "}
          <code className="text-ink">[Your Name]</code>, <code className="text-ink">[Phone]</code>, and{" "}
          <code className="text-ink">[Email]</code> below or directly in the body.
        </div>
      </Card>

      <Card padding={16} className="space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <FormField label="Your Name">
            <input
              type="text"
              className="w-full"
              value={senderName}
              onChange={(e) => setSenderName(e.target.value)}
              placeholder="Juan Dela Cruz"
            />
          </FormField>
          <FormField label="Phone">
            <input
              type="text"
              className="w-full"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+63 917 000 0000"
            />
          </FormField>
          <FormField label="Email">
            <input
              type="email"
              className="w-full"
              value={senderEmail}
              onChange={(e) => setSenderEmail(e.target.value)}
              placeholder="you@coldprime.ph"
            />
          </FormField>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <FormField label="CC (optional — gets a copy of every send)">
            <input
              type="email"
              className="w-full"
              value={cc}
              onChange={(e) => setCc(e.target.value)}
              placeholder="archived@coldprime.ph"
            />
          </FormField>
          <FormField label="CC Name">
            <input
              type="text"
              className="w-full"
              value={ccName}
              onChange={(e) => setCcName(e.target.value)}
              placeholder="Coldprime Archive"
            />
          </FormField>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="sm" onClick={onSaveProfile} busy={savingProfile}>
            <Save size={13} /> Save details
          </Button>
          <span className="text-[11px] text-ink-muted">
            Saved once — prefilled automatically next time on any device.
          </span>
        </div>

        <FormField label="Subject">
          <input type="text" className="w-full" value={subject} onChange={(e) => setSubject(e.target.value)} />
        </FormField>

        <FormField label="Body">
          <textarea
            className="w-full font-mono text-[12px] leading-relaxed"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            rows={16}
          />
        </FormField>
      </Card>

      <div className="overflow-hidden rounded-md border border-line bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#ecebea] bg-[#fafaf9] px-3 py-2">
          <div className="text-[12px] font-semibold text-ink">
            Recipients — {finalTargets.length} will receive
            {limitNum > 0 && selectedSet.size > finalTargets.length ? ` (limited to ${limitNum})` : ""}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button variant="secondary" size="sm" onClick={onSelectAllShown}>
              Select all shown
            </Button>
            <Button variant="secondary" size="sm" onClick={onDeselectAll}>
              Deselect all
            </Button>
            <label className="flex items-center gap-1 text-[11px] text-ink-muted">
              Max sends:
              <input
                type="number"
                min={1}
                value={sendLimit}
                onChange={(e) => setSendLimit(e.target.value)}
                placeholder="∞"
                className="min-h-0 w-[60px] px-2 py-1 text-[11px]"
              />
            </label>
          </div>
        </div>

        <div className="border-b border-[#ecebea] p-2">
          <input
            type="text"
            className="w-full"
            value={recipSearch}
            onChange={(e) => setRecipSearch(e.target.value)}
            placeholder="Search companies by name or email..."
          />
        </div>

        <div className="max-h-[240px] overflow-auto px-2 py-1">
          {filteredCompanies.length === 0 ? (
            <div className="py-3 text-center text-[12px] text-ink-muted">
              No companies with email addresses found.
            </div>
          ) : (
            filteredCompanies.map((c) => (
              <label
                key={c.id}
                className="flex cursor-pointer items-center gap-2 border-b border-[#ecebea] px-1 py-1.5 text-[12px] last:border-b-0 hover:bg-shell"
              >
                <input
                  type="checkbox"
                  checked={selectedSet.has(c.id!)}
                  onChange={() => toggleSelect(c.id!)}
                  disabled={sending}
                />
                <span className="min-w-[160px] font-medium text-ink">{c.name}</span>
                <span className="text-ink-muted">{c.email}</span>
              </label>
            ))
          )}
        </div>
      </div>

      <label className="flex cursor-pointer items-center gap-2 text-[12px] text-ink">
        <input
          type="checkbox"
          checked={skipAlreadySent}
          onChange={(e) => setSkipAlreadySent(e.target.checked)}
          disabled={sending}
        />
        Skip companies that already received an email with this subject
      </label>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="primary"
          size="sm"
          onClick={onRequestBulkSend}
          disabled={sending || finalTargets.length === 0}
        >
          <Send size={13} />
          {sending && progress
            ? `Sending ${progress.done}/${progress.total}…`
            : `Send to ${finalTargets.length} Companies`}
        </Button>
        {canManageTemplates && (
          <Button
            variant="secondary"
            size="sm"
            onClick={onToggleSaveForm}
            disabled={sending}
          >
            {showSaveForm ? "Close" : "Save as Template"}
          </Button>
        )}
      </div>

      {canManageTemplates && showSaveForm && (
        <Card padding={12}>
          <label className="field-label">Template name</label>
          <div className="flex gap-2">
            <input
              type="text"
              className="flex-1"
              value={templateName}
              onChange={(e) => setTemplateName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") onSaveTemplate();
              }}
              placeholder="Vendor Accreditation"
              autoFocus
            />
            <Button variant="primary" size="sm" onClick={onSaveTemplate} busy={savingTemplate}>
              Save
            </Button>
          </div>
        </Card>
      )}

      {result && (
        <div
          className={`rounded-md border px-3 py-2 text-[12px] ${
            result.failed > 0
              ? "border-[#f5d79b] bg-[#fdf3e1] text-[#8a4b04]"
              : "border-[#b7e1ba] bg-[#ebf7e6] text-[#1d6b34]"
          }`}
        >
          Done — {result.sent} sent, {result.failed} failed, {result.skipped} skipped.
        </div>
      )}
    </div>
  );
}
