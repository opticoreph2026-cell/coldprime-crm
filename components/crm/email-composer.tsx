"use client";

import { useCallback, useEffect, useState } from "react";
import { Send } from "lucide-react";
import { toast } from "sonner";
import type { EmailTemplate } from "@/lib/types";
import { Button, ErrorBanner, FormField, Modal, NoticeBanner } from "@/components/ui";

export interface EmailComposerProps {
  open: boolean;
  onClose: () => void;
  toEmail?: string;
  toName?: string;
  companyName?: string;
  /** When set, a completed "Email" activity is logged against this record. */
  companyId?: string;
  opportunityId?: string;
  leadId?: string;
  contactPerson?: string;
  onSent?: () => void;
}

const todayKey = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });

/**
 * In-record email composer (S9). Posts to /api/emails/send so server-side
 * guardrails (opt-out, cooldown, daily caps, single recipient, opt-out footer,
 * nurture rule) still apply. Templates are filled by the API from merge tags.
 */
export function EmailComposer({
  open,
  onClose,
  toEmail: initialToEmail = "",
  toName: initialToName = "",
  companyName = "",
  companyId,
  opportunityId,
  leadId,
  contactPerson,
  onSent,
}: EmailComposerProps) {
  const [templates, setTemplates] = useState<EmailTemplate[]>([]);
  const [templateId, setTemplateId] = useState("");
  const [toEmail, setToEmail] = useState(initialToEmail);
  const [toName, setToName] = useState(initialToName);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [warnings, setWarnings] = useState<string[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!open) return;
    setToEmail(initialToEmail);
    setToName(initialToName);
    setSubject("");
    setBody("");
    setTemplateId("");
    setError("");
    setWarnings([]);
  }, [open, initialToEmail, initialToName]);

  useEffect(() => {
    if (!open || loaded) return;
    fetch("/api/emails/templates")
      .then((r) => (r.ok ? r.json() : null))
      .then((res) => {
        if (Array.isArray(res?.data)) setTemplates(res.data as EmailTemplate[]);
      })
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, [open, loaded]);

  const handleTemplateChange = (nextId: string) => {
    setTemplateId(nextId);
    const template = templates.find((row) => row.id === nextId);
    if (template) {
      setSubject(template.subject);
      setBody(template.body);
    }
  };

  const send = useCallback(
    async (event: React.FormEvent) => {
      event.preventDefault();
      if (!toEmail.trim()) {
        setError("Recipient email is required");
        return;
      }
      if (!body.trim()) {
        setError("Email body is required");
        return;
      }
      setSending(true);
      setError("");
      try {
        const res = await fetch("/api/emails/send", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            toEmail: toEmail.trim(),
            toName: toName.trim() || null,
            subject,
            body,
            templateId: templateId || undefined,
            companyName: companyName || undefined,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setError(data.error || "Failed to send email");
          return;
        }
        toast.success("Email sent");
        // Log the email on the record timeline (best-effort; the send already succeeded).
        if (companyId || opportunityId || leadId) {
          fetch("/api/activities", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              category: "email",
              type: "Email",
              status: "Completed",
              date: todayKey(),
              companyId: companyId || null,
              opportunityId: opportunityId || null,
              leadId: leadId || null,
              contactPerson: contactPerson || toName.trim() || null,
              description: `Email sent: ${subject || "(no subject)"}`,
            }),
          })
            .then(() => onSent?.())
            .catch(() => {});
        } else {
          onSent?.();
        }
        setWarnings(Array.isArray(data.warnings) ? data.warnings : []);
        if (!Array.isArray(data.warnings) || data.warnings.length === 0) {
          onClose();
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to send email");
      } finally {
        setSending(false);
      }
    },
    [toEmail, toName, subject, body, templateId, companyName, companyId, opportunityId, leadId, contactPerson, onSent, onClose]
  );

  return (
    <Modal open={open} title="Send Email" onClose={onClose} width={660}>
      <form onSubmit={send} className="space-y-3">
        <ErrorBanner message={error} />
        {warnings.length > 0 && (
          <NoticeBanner message={`Sent with ${warnings.length} deliverability warning${warnings.length === 1 ? "" : "s"}: ${warnings.join("; ")}`} />
        )}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <FormField label="To" required>
            <input
              type="email"
              required
              className="w-full"
              value={toEmail}
              onChange={(event) => setToEmail(event.target.value)}
              placeholder="recipient@email.com"
            />
            {toName && <p className="mt-1 text-[11px] text-ink-muted">{toName}</p>}
          </FormField>
          <FormField label="Template">
            <select
              className="w-full"
              value={templateId}
              onChange={(event) => handleTemplateChange(event.target.value)}
            >
              <option value="">No template</option>
              {templates.map((template) => (
                <option key={template.id} value={template.id}>
                  {template.name}
                  {template.category ? ` (${template.category})` : ""}
                </option>
              ))}
            </select>
          </FormField>
        </div>
        <FormField label="Subject" required>
          <input
            className="w-full"
            value={subject}
            onChange={(event) => setSubject(event.target.value)}
            placeholder="Email subject"
          />
        </FormField>
        <FormField label="Body" required>
          <textarea
            rows={10}
            className="w-full font-mono text-[12px]"
            value={body}
            onChange={(event) => setBody(event.target.value)}
            placeholder="Write your message…"
          />
        </FormField>
        <p className="text-[11px] text-ink-muted">
          One recipient per email. An opt-out line is added automatically and opt-outs, cooldowns and daily caps are
          enforced by the server.
        </p>
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="secondary" onClick={onClose} disabled={sending}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" busy={sending}>
            <Send size={13} /> Send Email
          </Button>
        </div>
      </form>
    </Modal>
  );
}
