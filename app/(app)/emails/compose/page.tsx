"use client";

import { Suspense, useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertTriangle, ArrowLeft, CheckCircle2, Send } from "lucide-react";
import { toast } from "sonner";
import type { EmailTemplate as Template } from "@/lib/types";
import { Button, Card, ErrorBanner, FormField, LoadingState, PageHeader } from "@/components/ui";

function ComposeContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [templates, setTemplates] = useState<Template[]>([]);
  const [selectedTemplate, setSelectedTemplate] = useState<Template | null>(null);
  const [toEmail, setToEmail] = useState("");
  const [toName, setToName] = useState("");
  const [cc, setCc] = useState("");
  const [ccName, setCcName] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [warnings, setWarnings] = useState<string[]>([]);
  const [senderStatus, setSenderStatus] = useState<{
    freeMailWarning: string | null;
    sentToday: number;
    dailyCap: number;
    remaining: number;
  } | null>(null);
  const [paramsApplied, setParamsApplied] = useState(false);

  useEffect(() => {
    fetch("/api/emails/templates")
      .then((r) => r.json())
      .then((res) => setTemplates(res.data || []))
      .catch(console.error);
    fetch("/api/emails/status")
      .then((r) => (r.ok ? r.json() : null))
      .then((res) => {
        if (res && !res.error) setSenderStatus(res);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (paramsApplied) return;
    const templateId = searchParams.get("template");
    const to = searchParams.get("to");
    const name = searchParams.get("toName");
    if (to) setToEmail(to);
    if (name) setToName(name);
    if (templateId) {
      if (templates.length === 0) return;
      const tpl = templates.find((t) => t.id === templateId);
      if (tpl) {
        setSelectedTemplate(tpl);
        setSubject(tpl.subject);
        setBody(tpl.body);
      }
    }
    if (templateId || to || name) setParamsApplied(true);
  }, [searchParams, templates, paramsApplied]);

  const handleSend = useCallback(
    async (e?: React.FormEvent) => {
      e?.preventDefault();
      if (!toEmail || !body) {
        setError("Recipient email and body are required");
        return;
      }
      setSending(true);
      setError("");
      try {
        const res = await fetch("/api/emails/send", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            toEmail,
            toName,
            subject,
            body,
            templateId: selectedTemplate?.id,
            cc: cc || undefined,
            ccName: ccName || undefined,
          }),
        });
        const data = await res.json();
        if (res.ok) {
          toast.success("Email sent");
          setWarnings(data.warnings || []);
          setSent(true);
          setToEmail("");
          setToName("");
          setCc("");
          setCcName("");
          setSubject("");
          setBody("");
          setSelectedTemplate(null);
        } else {
          setError(data.error || "Failed to send");
        }
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : "Failed to send");
      } finally {
        setSending(false);
      }
    },
    [toEmail, toName, cc, ccName, subject, body, selectedTemplate]
  );

  if (sent) {
    return (
      <div className="page page-center page-scroll flex items-center justify-center">
        <Card padding={24} className="max-w-lg text-center">
          <CheckCircle2 size={44} className="mx-auto mb-3 text-success" />
          <h2 className="text-xl font-bold text-ink">Email Sent Successfully</h2>
          <p className="mt-1 text-[13px] text-ink-muted">Your message has been logged in Sent History.</p>
          {warnings.length > 0 && (
            <div className="mt-4 rounded-md border border-[#f5d79b] bg-[#fdf3e1] p-3 text-left text-[12px] text-[#8a4b04]">
              <div className="mb-1 font-bold">
                Sent, with {warnings.length} deliverability warning{warnings.length > 1 ? "s" : ""}:
              </div>
              <ul className="m-0 list-disc pl-4 leading-relaxed">
                {warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </div>
          )}
          <div className="mt-5 flex justify-center gap-2">
            <Button variant="secondary" onClick={() => setSent(false)}>
              Compose Another
            </Button>
            <Button variant="primary" onClick={() => router.push("/emails")}>
              Back to Emails
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="page page-center">
      <PageHeader
        title="Compose Email"
        subtitle="Send a single tracked email with template substitution"
        actions={
          <Link href="/emails" className="btn btn-secondary btn-sm">
            <ArrowLeft size={14} /> Back to Emails
          </Link>
        }
      />

      <div className="page-scroll">
        <Card padding={20}>
          <ErrorBanner message={error} />

          {senderStatus?.freeMailWarning && (
            <div className="mb-3 flex items-center gap-2 rounded-md border border-[#f5d79b] bg-[#fdf3e1] px-3 py-2 text-[12px] text-[#8a4b04]">
              <AlertTriangle size={15} className="shrink-0" />
              <span>{senderStatus.freeMailWarning}</span>
            </div>
          )}

          {senderStatus && (
            <div className="mb-4 rounded-md border border-line bg-shell px-3 py-2 text-[12px] text-ink-muted">
              Daily send limit: <strong className="text-ink">{senderStatus.sentToday}/{senderStatus.dailyCap}</strong> sent today ·{" "}
              <strong className="text-ink">{senderStatus.remaining}</strong> remaining
            </div>
          )}

          <form onSubmit={handleSend} className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <FormField label="To" required>
                <input
                  type="email"
                  required
                  value={toEmail}
                  onChange={(e) => setToEmail(e.target.value)}
                  placeholder="recipient@email.com"
                  className="w-full"
                />
                {toName && <div className="mt-1 text-[11px] text-ink-muted">{toName}</div>}
              </FormField>

              <FormField label="CC">
                <input
                  type="email"
                  value={cc}
                  onChange={(e) => setCc(e.target.value)}
                  placeholder="cc@example.com"
                  className="w-full"
                />
                {cc && (
                  <div className="mt-1 text-[11px] text-ink-muted">
                    {ccName ? `${ccName} <${cc}>` : cc}
                  </div>
                )}
              </FormField>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <FormField label="Subject" required>
                <input
                  type="text"
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Email subject"
                  className="w-full"
                />
              </FormField>

              <FormField label="Template">
                <select
                  value={selectedTemplate?.id || ""}
                  onChange={(e) => {
                    const tpl = templates.find((t) => t.id === e.target.value);
                    if (tpl) {
                      setSelectedTemplate(tpl);
                      setSubject(tpl.subject);
                      setBody(tpl.body);
                    } else {
                      setSelectedTemplate(null);
                    }
                  }}
                  className="w-full"
                >
                  <option value="">Select a template...</option>
                  {templates.map((tpl) => (
                    <option key={tpl.id} value={tpl.id}>
                      {tpl.name} {tpl.category ? `(${tpl.category})` : ""}
                    </option>
                  ))}
                </select>
              </FormField>
            </div>

            <FormField label="Body" required>
              <textarea
                required
                value={body}
                onChange={(e) => setBody(e.target.value)}
                rows={12}
                placeholder="Email body..."
                className="w-full font-mono text-[12px] leading-relaxed"
              />
            </FormField>

            <div className="flex justify-end gap-2 pt-1">
              <Link href="/emails" className="btn btn-secondary">Cancel</Link>
              <Button type="submit" variant="primary" busy={sending}>
                <Send size={14} /> Send Email
              </Button>
            </div>
          </form>
        </Card>
      </div>
    </div>
  );
}

export default function ComposePage() {
  return (
    <Suspense fallback={<div className="page page-center"><LoadingState /></div>}>
      <ComposeContent />
    </Suspense>
  );
}
