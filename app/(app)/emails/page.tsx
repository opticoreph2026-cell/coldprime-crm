"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import type {
  EmailTemplate as Template,
  Recipient,
  EmailLog,
  MailSummary,
  MailViewState,
} from "@/lib/types";
import { ConfirmDialog, Badge, Button } from "@/components/ui";

const DEFAULT_SUBJECT =
  "Application for Accreditation as HVAC & IAQ Vendor – Coldprime Enterprises Corporation";

const DEFAULT_BODY = `Good day,

I hope this email finds you well. My name is [Your Name], Sales Engineer at Coldprime Enterprises Corporation, an HVAC and Indoor Air Quality contractor with our main office in Makati and a branch office in Cebu.

I'm reaching out to inquire about the possibility of Coldprime being accredited as an HVAC/IAQ vendor or subcontractor for [Company Name]. We specialize in HVAC system design, supply, and installation, along with IAQ compliance solutions for commercial, industrial, and institutional developments.

If you're not the right point of contact for vendor accreditation, I'd greatly appreciate it if you could forward this email to your procurement or purchasing department. Please let us know if there are specific requirements or forms we should complete, and we'll gladly send over our company profile and supporting documents.

Would it also be alright if I gave you a call to briefly discuss this further? Please let me know a convenient time, or feel free to reach me directly at [Phone].

Thank you for your time, and I look forward to hearing from you.

Best regards,
[Your Name]
Sales Engineer, Coldprime Enterprises Corporation
[Phone] | [Email]`;

const BATCH_SIZE = 10;

interface EmailStatus {
  senderEmail: string | null;
  freeMailWarning: string | null;
  dailyCap: number;
  sentToday: number;
  remaining: number;
  bulkSendEnabled?: boolean;
}

export default function EmailsPage() {
  const router = useRouter();
  const { data: session } = useSession();
  const [templates, setTemplates] = useState<Template[]>([]);
  const [recipients, setRecipients] = useState<Recipient[]>([]);
  const [logs, setLogs] = useState<EmailLog[]>([]);
  const [activeTab, setActiveTab] = useState<"bulk" | "templates" | "sent" | "mailbox">("bulk");
  const [loading, setLoading] = useState(true);

  const [subject, setSubject] = useState(DEFAULT_SUBJECT);
  const [body, setBody] = useState(DEFAULT_BODY);
  const [senderName, setSenderName] = useState("");
  const [phone, setPhone] = useState("");
  const [senderEmail, setSenderEmail] = useState("");
  const [cc, setCc] = useState("");
  const [ccName, setCcName] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);
  const [skipAlreadySent, setSkipAlreadySent] = useState(true);
  const [sending, setSending] = useState(false);
  const [sendConfirm, setSendConfirm] = useState<{ count: number; ccNote: string } | null>(null);
  const [tplDelete, setTplDelete] = useState<Template | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [result, setResult] = useState<{ sent: number; failed: number; skipped: number } | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [showSaveForm, setShowSaveForm] = useState(false);
  const [templateName, setTemplateName] = useState("Vendor Accreditation");
  const [savingTemplate, setSavingTemplate] = useState(false);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [recipSearch, setRecipSearch] = useState("");
  const [sendLimit, setSendLimit] = useState("");
  const [checkingReplies, setCheckingReplies] = useState(false);
  const [mailboxFolder, setMailboxFolder] = useState<"inbox" | "sent">("inbox");
  const [mailList, setMailList] = useState<MailSummary[] | null>(null);
  const [mailListLoading, setMailListLoading] = useState(false);
  const [mailListError, setMailListError] = useState("");
  const [mailFilter, setMailFilter] = useState<"all" | "replies">("all");
  const [openMail, setOpenMail] = useState<MailViewState | null>(null);
  const [viewLog, setViewLog] = useState<MailViewState | null>(null);

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editSubject, setEditSubject] = useState("");
  const [editBody, setEditBody] = useState("");
  const [editCategory, setEditCategory] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [emailStatus, setEmailStatus] = useState<EmailStatus | null>(null);
  const [showDeleted, setShowDeleted] = useState(false);
  const [delLog, setDelLog] = useState<EmailLog | null>(null);
  const [deletingLog, setDeletingLog] = useState(false);

  useEffect(() => {
    if (session?.user) {
      setSenderName((prev) => prev || session.user.name || "");
      setSenderEmail((prev) => prev || session.user.email || "");
    }
  }, [session]);

  useEffect(() => {
    fetch("/api/profile")
      .then((r) => (r.ok ? r.json() : null))
      .then((p) => {
        if (p && !p.error) {
          setSenderName(p.name || "");
          setPhone(p.phone || "");
          setSenderEmail(p.signatureEmail || p.email || "");
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    Promise.all([
      fetch("/api/emails/templates").then((r) => r.json()),
      fetch("/api/emails").then((r) => r.json()),
      fetch("/api/emails/logs").then((r) => r.json()),
      fetch("/api/emails/status").then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ])
      .then(([tplRes, recRes, logRes, statusRes]) => {
        setTemplates(tplRes.data || []);
        if (statusRes && !statusRes.error) {
          setEmailStatus(statusRes);
          if (statusRes.bulkSendEnabled === false) {
            setActiveTab((tab) => (tab === "bulk" ? "templates" : tab));
          }
        }
        const recData = recRes.contacts || [];
        const compData = recRes.companies || [];
        const allRecipients: Recipient[] = [
          ...recData.map((c: { email: string; firstName: string; lastName?: string; company?: { name: string } }) => ({
            email: c.email,
            name: `${c.firstName} ${c.lastName || ""}`.trim(),
            type: "contact" as const,
            companyName: c.company?.name,
          })),
          ...compData.map((c: { id: string; email: string; name: string; industry?: string }) => ({
            id: c.id,
            email: c.email,
            name: c.name,
            type: "company" as const,
            industry: c.industry,
          })),
        ];
        setRecipients(allRecipients);
        setSelectedIds(compData.map((c: { id: string }) => c.id));
        setLogs(logRes.data || []);
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  const companyTargets = recipients.filter((r) => r.type === "company" && r.id);
  const selectedSet = new Set(selectedIds);
  let finalTargets = companyTargets.filter((c) => selectedSet.has(c.id!));
  const limitNum = parseInt(sendLimit, 10);
  if (limitNum > 0) finalTargets = finalTargets.slice(0, limitNum);

  const filteredCompanies = companyTargets.filter((c) => {
    if (!recipSearch.trim()) return true;
    const q = recipSearch.toLowerCase();
    return (c.name || "").toLowerCase().includes(q) || c.email.toLowerCase().includes(q);
  });

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const fetchMailList = async (folder: "inbox" | "sent") => {
    setMailListLoading(true);
    setMailListError("");
    setOpenMail(null);
    try {
      const res = await fetch(`/api/emails/mailbox?folder=${folder}&days=30&limit=100`);
      const data = await res.json();
      if (res.ok) {
        setMailList(data.data || []);
      } else {
        setMailList(null);
        setMailListError(res.status === 403
          ? "Inbox and Sent are restricted to admin accounts (shared mailbox). Your Sent History tab still shows everything the CRM sent."
          : data.error || "Failed to load mailbox");
      }
    } catch {
      setMailList(null);
      setMailListError("Failed to load mailbox");
    } finally {
      setMailListLoading(false);
    }
  };

  const openMailboxTab = () => {
    setActiveTab("mailbox");
    fetchMailList(mailboxFolder);
  };

  const switchFolder = (folder: "inbox" | "sent") => {
    setMailboxFolder(folder);
    fetchMailList(folder);
  };

  const toggleMail = async (m: MailSummary) => {
    const key = `${mailboxFolder}-${m.uid}`;
    if (openMail?.key === key) {
      setOpenMail(null);
      return;
    }
    setOpenMail({ key, loading: true, data: null, error: "" });
    try {
      const res = await fetch(`/api/emails/mailbox?folder=${mailboxFolder}&uid=${m.uid}`);
      const data = await res.json();
      if (res.ok) setOpenMail({ key, loading: false, data: data.data, error: "" });
      else setOpenMail({ key, loading: false, data: null, error: data.error || "Failed to load message" });
    } catch {
      setOpenMail({ key, loading: false, data: null, error: "Failed to load message" });
    }
  };

  const viewSentLog = async (log: EmailLog) => {
    if (viewLog?.key === log.id) {
      setViewLog(null);
      return;
    }
    setViewLog({ key: log.id, loading: true, data: null, error: "" });
    try {
      const res = await fetch(`/api/emails/mailbox?logId=${encodeURIComponent(log.id)}`);
      const data = await res.json();
      if (res.ok) setViewLog({ key: log.id, loading: false, data: data.data, error: "" });
      else setViewLog({ key: log.id, loading: false, data: null, error: data.error || "Failed to load message" });
    } catch {
      setViewLog({ key: log.id, loading: false, data: null, error: "Failed to load message" });
    }
  };

  const loadLogs = async (deleted: boolean) => {
    try {
      const res = await fetch(`/api/emails/logs${deleted ? "?deleted=true" : ""}`);
      const data = await res.json();
      if (res.ok) setLogs(data.data || []);
      else setError(data.error || "Failed to load sent history");
    } catch {
      setError("Failed to load sent history");
    }
  };

  const toggleShowDeleted = () => {
    const next = !showDeleted;
    setShowDeleted(next);
    loadLogs(next);
  };

  const handleOptOut = async (log: EmailLog) => {
    setError("");
    setNotice("");
    try {
      const res = await fetch("/api/emails/opt-out", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: log.toEmail }),
      });
      const data = await res.json();
      if (res.ok) setNotice(`Marked ${log.toEmail} as opted out. No further emails will be sent to this address.`);
      else setError(data.error || "Failed to mark as opted out");
    } catch {
      setError("Failed to mark as opted out");
    }
  };

  const handleDeleteLog = async () => {
    if (!delLog) return;
    setDeletingLog(true);
    setError("");
    setNotice("");
    try {
      const res = await fetch(
        `/api/emails/${encodeURIComponent(delLog.id)}${showDeleted ? "?purge=true" : ""}`,
        { method: "DELETE" }
      );
      const data = await res.json();
      if (res.ok) {
        setNotice(showDeleted ? `Purged "${delLog.subject}".` : `Deleted "${delLog.subject}" from Sent History (kept for audit).`);
        setDelLog(null);
        await loadLogs(showDeleted);
      } else {
        setError(data.error || "Failed to delete email");
      }
    } catch {
      setError("Failed to delete email");
    } finally {
      setDeletingLog(false);
    }
  };

  const handleCheckReplies = async () => {
    setCheckingReplies(true);
    setError("");
    setNotice("");
    try {
      const res = await fetch("/api/emails/check-replies", { method: "POST" });
      const data = await res.json();
      if (res.ok) {
        setNotice(
          `Checked ${data.checked} inbox messages — ${data.repliesFound} replies matched${data.companies?.length ? `: ${data.companies.join(", ")}` : ""}. Companies updated to REPLIED.`
        );
        if (activeTab === "mailbox") fetchMailList(mailboxFolder);
      } else {
        setError(data.error || "Reply check failed");
      }
    } catch {
      setError("Reply check failed");
    } finally {
      setCheckingReplies(false);
    }
  };

  const handleSaveProfile = async () => {
    setSavingProfile(true);
    setError("");
    setNotice("");
    try {
      const res = await fetch("/api/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: senderName, phone, signatureEmail: senderEmail }),
      });
      const data = await res.json();
      if (res.ok) {
        setNotice("Your details saved — they will be prefilled next time.");
      } else {
        setError(data.error || "Failed to save details");
      }
    } catch {
      setError("Failed to save details");
    } finally {
      setSavingProfile(false);
    }
  };

  const requestBulkSend = () => {
    if (emailStatus?.bulkSendEnabled === false) {
      setError("Bulk sending is disabled. Use the email composer on a company record.");
      return;
    }
    if (!subject.trim() || !body.trim()) {
      setError("Subject and body are required");
      return;
    }
    if (finalTargets.length === 0) {
      setError("Select at least one company to send to");
      return;
    }
    const ccNote = cc.trim() ? ` The CC address (${cc}) will receive a copy of EVERY email sent (${finalTargets.length} copies).` : "";
    setSendConfirm({ count: finalTargets.length, ccNote });
  };

  const handleBulkSend = async () => {
    if (!subject.trim() || !body.trim()) {
      setError("Subject and body are required");
      return;
    }
    if (finalTargets.length === 0) {
      setError("Select at least one company to send to");
      return;
    }

    setError("");
    setNotice("");
    setResult(null);
    setSending(true);

    const finalBody = body
      .split("[Your Name]").join(senderName)
      .split("[Phone]").join(phone)
      .split("[Email]").join(senderEmail);

    let sent = 0;
    let failed = 0;
    let skipped = 0;
    const ids = finalTargets.map((t) => t.id!);

    try {
      for (let i = 0; i < ids.length; i += BATCH_SIZE) {
        const chunk = ids.slice(i, i + BATCH_SIZE);
        setProgress({ done: Math.min(i + BATCH_SIZE, ids.length), total: ids.length });
        const res = await fetch("/api/emails/bulk-send", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ subject, body: finalBody, companyIds: chunk, skipAlreadySent, senderName, cc: cc.trim() || undefined, ccName: ccName.trim() || undefined }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || "Bulk send failed");
          break;
        }
        sent += data.sent || 0;
        failed += data.failed || 0;
        skipped += data.skipped || 0;
      }
      setResult({ sent, failed, skipped });
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Bulk send failed");
    } finally {
      setSending(false);
      setProgress(null);
    }
  };

  const handleSaveTemplate = async () => {
    const name = templateName.trim();
    if (!name) {
      setError("Enter a template name");
      return;
    }
    setNotice("");
    setError("");
    setSavingTemplate(true);
    try {
      const res = await fetch("/api/emails/templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, subject, body, category: "HVAC" }),
      });
      const data = await res.json();
      if (res.ok) {
        setNotice(`Template "${name}" saved.`);
        setTemplates((prev) => [data, ...prev]);
        setShowSaveForm(false);
      } else {
        setError(data.error || "Failed to save template");
      }
    } catch {
      setError("Failed to save template");
    } finally {
      setSavingTemplate(false);
    }
  };

  const startEdit = (tpl: Template) => {
    setEditingId(tpl.id);
    setExpandedId(tpl.id);
    setEditName(tpl.name);
    setEditSubject(tpl.subject);
    setEditBody(tpl.body || "");
    setEditCategory(tpl.category || "");
    setError("");
    setNotice("");
  };

  const handleUpdateTemplate = async () => {
    if (!editingId) return;
    const name = editName.trim();
    if (!name || !editSubject.trim() || !editBody.trim()) {
      setError("Name, subject, and body are required");
      return;
    }
    setSavingEdit(true);
    setError("");
    try {
      const res = await fetch(`/api/emails/templates/${encodeURIComponent(editingId)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, subject: editSubject, body: editBody, category: editCategory || null }),
      });
      const data = await res.json();
      if (res.ok) {
        const updated = data.data || data;
        setTemplates((prev) =>
          prev.map((t) =>
            t.id === editingId
              ? { ...t, name: updated.name ?? name, subject: updated.subject ?? editSubject, body: updated.body ?? editBody, category: (updated.category ?? editCategory) || null }
              : t
          )
        );
        setEditingId(null);
        setNotice("Template updated.");
      } else {
        setError(data.error || "Failed to update template");
      }
    } catch {
      setError("Failed to update template");
    } finally {
      setSavingEdit(false);
    }
  };

  const requestDeleteTemplate = (tpl: Template) => setTplDelete(tpl);

  const handleDeleteTemplate = async () => {
    const tpl = tplDelete;
    if (!tpl) return;
    setError("");
    setNotice("");
    try {
      const res = await fetch(`/api/emails/templates/${encodeURIComponent(tpl.id)}`, { method: "DELETE" });
      if (res.ok) {
        setTemplates((prev) => prev.filter((t) => t.id !== tpl.id));
        setNotice(`Template "${tpl.name}" deleted.`);
        if (editingId === tpl.id) setEditingId(null);
        setTplDelete(null);
      } else {
        const data = await res.json();
        setError(data.error || "Failed to delete template");
      }
    } catch {
      setError("Failed to delete template");
    }
  };

  const loadIntoBulk = (tpl: Template) => {
    setSubject(tpl.subject);
    setBody(tpl.body || "");
    setActiveTab("bulk");
    setResult(null);
    setNotice(`Template "${tpl.name}" loaded into Bulk Send.`);
  };

  if (loading) {
    return (
      <div className="page">
        <p className="text-center text-ink-muted">Loading emails…</p>
      </div>
    );
  }

  return (
    <div className="page max-w-[900px] mx-auto my-0">
      <h1 className="text-[20px] font-bold text-ink mb-4">
        ✉️ Email Outreach
      </h1>

      <div className="flex gap-2 mb-4 flex-wrap">
        <Button variant="secondary" onClick={() => router.push("/emails/compose")} size="sm">
          ✏️ Compose Email
        </Button>
        {emailStatus?.bulkSendEnabled !== false && (
          <Button
            variant={activeTab === "bulk" ? "primary" : "secondary"}
            size="sm"
            onClick={() => setActiveTab("bulk")}
          >
            📦 Bulk Send
          </Button>
        )}
        <Button
          variant={activeTab === "templates" ? "primary" : "secondary"}
          size="sm"
          onClick={() => setActiveTab("templates")}
        >
          🗂 Templates ({templates.length})
        </Button>
        <Button
          variant={activeTab === "mailbox" ? "primary" : "secondary"}
          size="sm"
          onClick={openMailboxTab}
        >
          📬 Mailbox
        </Button>
        <Button
          variant={activeTab === "sent" ? "primary" : "secondary"}
          size="sm"
          onClick={() => setActiveTab("sent")}
        >
          📨 Sent History ({logs.length})
        </Button>
        <Button
          variant="secondary"
          size="sm"
          onClick={handleCheckReplies}
          disabled={checkingReplies}
        >
          {checkingReplies ? "Checking…" : "🔄 Check replies"}
        </Button>
      </div>

      {error && <div className="mb-3 bg-[#fdecec] border border-[#fdecec] text-[#970312] px-3 py-2 text-[12px] rounded">{error}</div>}
      {notice && <div className="mb-3 bg-[#ebf7e6] border border-[#ebf7e6] text-[#2e844a] px-3 py-2 text-[12px] rounded">{notice}</div>}

      {emailStatus?.freeMailWarning && (
        <div className="mb-3 bg-[#fdf3e1] border border-[#fdf3e1] text-[#8a4b04] px-3 py-2 text-[12px] rounded">
          ⚠️ {emailStatus.freeMailWarning}
        </div>
      )}

      <details className="mb-4 border border-line rounded bg-[#fafaf9] px-3 py-2 text-[12px]">
        <summary className="cursor-pointer font-semibold text-ink">
          📋 Sending setup checklist (owner action)
          {emailStatus ? ` — today: ${emailStatus.sentToday}/${emailStatus.dailyCap} sent, ${emailStatus.remaining} remaining` : ""}
        </summary>
        <ul className="text-ink-muted leading-[1.7] mb-0 ml-0 mt-2 list-disc list-inside">
          <li>Send from an address on the company&apos;s own domain (confirm: coldprimecorporation.com for email vs coldprimecorp.com for the website).</li>
          <li>Configure SPF, DKIM and DMARC records for that domain before sending volume.</li>
          <li>Warm the address up gradually — the daily cap per user is enforced in code (default 30, set EMAIL_DAILY_CAP to change).</li>
          <li>The company profile PDF (~44 MB) exceeds Gmail&apos;s 25 MB limit — compress it or share it as a link.</li>
        </ul>
      </details>

      <div className="page-scroll">
        {activeTab === "bulk" && (
          <div>
            <div className="mb-3 border border-line rounded bg-[#fafaf9] p-3">
              <div className="font-medium text-[12px] text-ink mb-1">
                📦 Bulk Send — {finalTargets.length} of {companyTargets.length} companies selected
              </div>
              <div className="text-[11px] text-ink-muted">
                {'{{companyName}}'} is replaced from the database for each recipient. Edit{' '}
                <code className="text-ink">[Your Name]</code>,{' '}
                <code className="text-ink">[Phone]</code>, and{' '}
                <code className="text-ink">[Email]</code> in the fields below or directly in the body.
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 mb-3">
              <div>
                <label className="text-[11px] font-bold block mb-1 text-ink-muted">Your Name</label>
                <input
                  type="text"
                  className={inputStyle}
                  value={senderName}
                  onChange={(e) => setSenderName(e.target.value)}
                  placeholder="Juan Dela Cruz"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold block mb-1 text-ink-muted">Phone</label>
                <input
                  type="text"
                  className={inputStyle}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+63 917 000 0000"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold block mb-1 text-ink-muted">Email</label>
                <input
                  type="email"
                  className={inputStyle}
                  value={senderEmail}
                  onChange={(e) => setSenderEmail(e.target.value)}
                  placeholder="you@coldprime.ph"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 mb-3">
              <div>
                <label className="text-[11px] font-bold block mb-1 text-ink-muted">
                  CC <span className="font-normal text-ink-muted text-[10px]">(optional — gets a copy of every send)</span>
                </label>
                <input
                  type="email"
                  className={inputStyle}
                  value={cc}
                  onChange={(e) => setCc(e.target.value)}
                  placeholder="archived@coldprime.ph"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold block mb-1 text-ink-muted">CC Name</label>
                <input
                  type="text"
                  className={inputStyle}
                  value={ccName}
                  onChange={(e) => setCcName(e.target.value)}
                  placeholder="Coldprime Archive"
                />
              </div>
            </div>
            <div className="flex items-center gap-2 mb-3">
              <Button
                variant="secondary"
                onClick={handleSaveProfile}
                disabled={savingProfile}
                size="sm"
              >
                {savingProfile ? "Saving…" : "💾 Save details"}
              </Button>
              <span className="text-[11px] text-ink-muted">
                Saved once — prefilled automatically next time on any device.
              </span>
            </div>

            <div className="mb-2">
              <label className="text-[11px] font-bold block mb-1 text-ink-muted">Subject</label>
              <input type="text" className={inputStyle} value={subject} onChange={(e) => setSubject(e.target.value)} />
            </div>

            <div className="mb-3">
              <label className="text-[11px] font-bold block mb-1 text-ink-muted">Body</label>
              <textarea
                className={`${inputStyle} font-mono text-[12px] leading-relaxed`}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                rows={18}
              />
            </div>

            <div className="border border-line mb-3 bg-white rounded">
              <div className="px-2 py-2 border-b border-[#ecebea] flex justify-between items-center flex-wrap gap-1">
                <div className="text-[12px] font-medium text-ink">
                  Recipients — {finalTargets.length} will receive
                  {limitNum > 0 && selectedIds.length > finalTargets.length ? ` (limited to ${limitNum})` : ""}
                </div>
                <div className="flex gap-1 items-center">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setSelectedIds(filteredCompanies.map((c) => c.id!))}
                  >
                    Select all shown
                  </Button>
                  <Button variant="secondary" size="sm" onClick={() => setSelectedIds([])}>
                    Deselect all
                  </Button>
                  <label className="text-[11px] text-ink-muted flex items-center gap-1">
                    Max sends:
                    <input
                      type="number"
                      min={1}
                      value={sendLimit}
                      onChange={(e) => setSendLimit(e.target.value)}
                      placeholder="∞" className="px-2 py-1 border border-line rounded text-[11px] w-[56px]"
                    />
                  </label>
                </div>
              </div>
              <div className="px-2 py-2">
                <input
                  type="text"
                  className={inputStyle}
                  value={recipSearch}
                  onChange={(e) => setRecipSearch(e.target.value)}
                  placeholder="Search companies by name or email..."
                />
              </div>
              <div className="overflow-auto max-h-[240px] pb-2 px-2 pt-0">
                {filteredCompanies.length === 0 && (
                  <div className="text-[12px] text-ink-muted px-0 py-1">
                    No companies with email addresses found.
                  </div>
                )}
                {filteredCompanies.map((c) => (
                  <label
                    key={c.id} className="border-b border-[#ecebea] px-1 py-1.5 flex items-center gap-1 cursor-pointer text-[12px]"
                  >
                    <input
                      type="checkbox"
                      checked={selectedSet.has(c.id!)}
                      onChange={() => toggleSelect(c.id!)}
                      disabled={sending}
                    />
                    <span className="font-medium text-ink min-w-[150px]">{c.name}</span>
                    <span className="text-ink-muted">{c.email}</span>
                  </label>
                ))}
              </div>
            </div>

            <label className="flex items-center gap-1 text-[12px] mb-3 cursor-pointer">
              <input
                type="checkbox"
                checked={skipAlreadySent}
                onChange={(e) => setSkipAlreadySent(e.target.checked)}
                disabled={sending}
              />
              Skip companies that already received an email with this subject
            </label>

            <div className="flex gap-1 items-center">
              <Button
                variant="primary"
                onClick={requestBulkSend}
                disabled={sending || finalTargets.length === 0}
                size="sm"
              >
                {sending && progress
                  ? `Sending ${progress.done}/${progress.total}…`
                  : `Send to ${finalTargets.length} Companies`}
              </Button>
              <Button
                variant="secondary"
                onClick={() => { setShowSaveForm((v) => !v); setError(""); setNotice(""); }}
                disabled={sending}
                size="sm"
              >
                {showSaveForm ? "Close" : "Save as Template"}
              </Button>
            </div>

            {showSaveForm && (
              <div className="mt-2 border border-line rounded bg-white p-3">
                <label className="text-[11px] font-bold block mb-1 text-ink-muted">
                  Template name
                </label>
                <div className="flex gap-1">
                  <input
                    type="text"
                    className={`${inputStyle} flex-1`}
                    value={templateName}
                    onChange={(e) => setTemplateName(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") handleSaveTemplate(); }}
                    placeholder="Vendor Accreditation"
                    autoFocus
                  />
                  <Button
                    variant="primary"
                    onClick={handleSaveTemplate}
                    disabled={savingTemplate}
                    size="sm"
                  >
                    {savingTemplate ? "Saving…" : "Save"}
                  </Button>
                </div>
              </div>
            )}

            {result && (
              <div className={`mt-2 text-[12px] p-2 rounded ${
                result.failed > 0 ? "bg-[#fdf3e1] text-[#8a4b04]" : "bg-[#ebf7e6] text-[#2e844a]"
              }`}>
                Done — {result.sent} sent, {result.failed} failed, {result.skipped} skipped.
              </div>
            )}
          </div>
        )}

        {activeTab === "templates" && (
          <div>
            <div className="flex justify-between items-center mb-3">
              <h2 className="text-[13px] font-semibold text-ink">Templates ({templates.length})</h2>
              <Button variant="secondary" onClick={() => router.push("/emails/compose")} size="sm">
                ✏️ Compose New Email
              </Button>
            </div>
            {templates.length === 0 ? (
              <p className="text-ink-muted text-[12px]">No templates yet. Save one from the Bulk Send tab.</p>
            ) : (
              templates.map((tpl) => (
                <div key={tpl.id} className="border border-line bg-white overflow-hidden rounded mb-2">
                  <div className="p-3">
                    <div className="flex justify-between items-start gap-2">
                      <div className="min-w-0">
                        <div className="font-medium text-[13px] text-ink">{tpl.name}</div>
                        <div className="text-[11px] text-ink-muted">{tpl.subject}</div>
                        <span className={`text-[10px] px-1.5 py-0.5 mt-1 inline-block rounded ${
                          tpl.category === "HVAC" ? "bg-[#eef4ff] text-[#014486]"
                          : tpl.category === "IAQ" ? "bg-[#ebf7e6] text-[#2e844a]"
                          : "bg-[#fdf3e1] text-[#8a4b04]"
                        }`}>
                          {tpl.category || "General"}
                        </span>
                      </div>
                    </div>

                    <div className="flex gap-1 mt-2 flex-wrap">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setExpandedId(expandedId === tpl.id ? null : tpl.id)}
                      >
                        {expandedId === tpl.id ? "Hide body" : "Preview"}
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => router.push(`/emails/compose?template=${encodeURIComponent(tpl.id)}`)}
                      >
                        Compose
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => loadIntoBulk(tpl)}
                      >
                        Use in Bulk Send
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => (editingId === tpl.id ? setEditingId(null) : startEdit(tpl))}
                      >
                        {editingId === tpl.id ? "Cancel edit" : "Edit"}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => requestDeleteTemplate(tpl)}
                      >
                        Delete
                      </Button>
                    </div>

                    {expandedId === tpl.id && (
                      <pre className="mt-2 bg-[#fafaf9] border border-line text-xs whitespace-pre-wrap overflow-auto leading-normal p-2 rounded font-mono max-h-[200px]">
                        {tpl.body || "(empty)"}
                      </pre>
                    )}

                    {editingId === tpl.id && (
                      <div className="border-t border-[#ecebea] bg-[#eef4ff] p-2 mt-2">
                        <div className="grid grid-cols-[1fr_1fr_120px] gap-1 mb-1">
                          <div>
                            <label className="text-[10px] font-bold block mb-0.5 text-ink-muted">Name</label>
                            <input type="text" className={inputStyle} value={editName} onChange={(e) => setEditName(e.target.value)} />
                          </div>
                          <div>
                            <label className="text-[10px] font-bold block mb-0.5 text-ink-muted">Subject</label>
                            <input type="text" className={inputStyle} value={editSubject} onChange={(e) => setEditSubject(e.target.value)} />
                          </div>
                          <div>
                            <label className="text-[10px] font-bold block mb-0.5 text-ink-muted">Category</label>
                            <input type="text" className={inputStyle} value={editCategory} onChange={(e) => setEditCategory(e.target.value)} />
                          </div>
                        </div>
                        <div className="mb-1">
                          <label className="text-[10px] font-bold block mb-0.5 text-ink-muted">Body</label>
                          <textarea
                            className={`${inputStyle} font-mono text-[11px] leading-relaxed`}
                            value={editBody}
                            onChange={(e) => setEditBody(e.target.value)}
                            rows={10}
                          />
                        </div>
                        <div className="flex gap-1">
                          <Button
                            variant="primary"
                            onClick={handleUpdateTemplate}
                            disabled={savingEdit}
                            size="sm"
                          >
                            {savingEdit ? "Saving…" : "Save changes"}
                          </Button>
                          <Button variant="secondary" size="sm" onClick={() => setEditingId(null)}>
                            Cancel
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}

            <div className="mt-4">
              <h2 className="text-[13px] font-semibold text-ink mb-2">Single Recipients</h2>
              <div className="overflow-auto max-h-[320px]">
                {recipients.map((r, i) => (
                  <div
                    key={i}
                    onClick={() =>
                      router.push(
                        `/emails/compose?to=${encodeURIComponent(r.email)}&toName=${encodeURIComponent(r.name || "")}`
                      )
                    } className="border border-line cursor-pointer bg-white p-2 rounded text-[12px]"
                  >
                    <div className="font-medium text-ink">{r.name || r.email}</div>
                    <div className="text-[11px] text-ink-muted">{r.email}</div>
                    {r.industry && <div className="text-[10px] text-ink-muted">{r.industry}</div>}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeTab === "mailbox" && (
          <div>
            <div className="flex justify-between items-center mb-3 flex-wrap gap-1">
              <div className="flex gap-1 items-center">
                <Button
                  variant={mailboxFolder === "inbox" ? "primary" : "secondary"}
                  size="sm"
                  onClick={() => switchFolder("inbox")}
                >
                  📥 Inbox
                </Button>
                <Button
                  variant={mailboxFolder === "sent" ? "primary" : "secondary"}
                  size="sm"
                  onClick={() => switchFolder("sent")}
                >
                  📤 Sent
                </Button>
                <select
                  value={mailFilter}
                  onChange={(e) => setMailFilter(e.target.value as "all" | "replies")}
                  className="border border-line rounded bg-white text-[11px] px-2 py-1"
                >
                  <option value="all">All messages</option>
                  <option value="replies">{mailboxFolder === "inbox" ? "Replies only" : "CRM sends only"}</option>
                </select>
              </div>
              <div className="flex gap-1">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => fetchMailList(mailboxFolder)}
                  disabled={mailListLoading}
                >
                  {mailListLoading ? "Loading…" : "🔄 Refresh"}
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={handleCheckReplies}
                  disabled={checkingReplies}
                >
                  {checkingReplies ? "Checking…" : "✅ Check replies (update statuses)"}
                </Button>
              </div>
            </div>

            <div className="text-[11px] text-ink-muted mb-2">
              Last 30 days — click a message to read it. Green = reply to your outreach; blue badge in Sent = sent by the CRM.
            </div>

            {mailListLoading && !mailList && (
              <div className="text-center text-ink-muted p-4">Loading mailbox…</div>
            )}
            {mailListError && (
              <div className="mb-2 bg-[#fdecec] border border-[#fdecec] text-[#970312] p-2 rounded text-[12px]">
                {mailListError}
              </div>
            )}
            {mailList &&
              (() => {
                const shown = mailFilter === "replies" ? mailList.filter((m) => m.matched) : mailList;
                if (shown.length === 0) {
                  return <p className="text-ink-muted text-[12px]">No messages{mailFilter === "replies" ? " matched" : ""} in the last 30 days.</p>;
                }
                return (
                  <div className="flex flex-col gap-1">
                    {shown.map((m) => {
                      const key = `${mailboxFolder}-${m.uid}`;
                      const isOpen = openMail?.key === key;
                      return (
                        <div key={m.uid} className={`border border-line overflow-hidden rounded ${m.matched ? "bg-[#ebf7e6]" : "bg-white"}`}>
                          <div
                            onClick={() => toggleMail(m)} className="px-2 py-2 cursor-pointer flex justify-between gap-1 items-center text-[12px]"
                          >
                            <div className="min-w-0">
                              <div className="font-medium text-ink whitespace-nowrap overflow-hidden text-ellipsis">{m.subject}</div>
                              <div className="text-[11px] text-ink-muted">
                                {mailboxFolder === "inbox" ? `From: ${m.from}` : `To: ${m.to}`}
                                {m.date ? ` • ${new Date(m.date).toLocaleString()}` : ""}
                              </div>
                            </div>
                            <div className="flex gap-1 shrink-0 items-center">
                              {m.matched && (
                                <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                                  mailboxFolder === "inbox" ? "bg-[#ebf7e6] text-[#2e844a]" : "bg-[#eef4ff] text-[#014486]"
                                }`}>
                                  {mailboxFolder === "inbox" ? "↩ Reply" : "CRM send"}
                                  {m.company ? ` • ${m.company.name}` : ""}
                                </span>
                              )}
                              <span className="text-[10px] text-ink-muted">{isOpen ? "▾" : "▸"}</span>
                            </div>
                          </div>
                          {isOpen && (
                            <div className="border-t border-[#ecebea] p-2">
                              {openMail?.loading ? (
                                <div className="text-center text-ink-muted p-2">Loading message…</div>
                              ) : openMail?.error ? (
                                <div className="text-[#ba0517] text-[12px] p-1">{openMail.error}</div>
                              ) : openMail?.data ? (
                                <div>
                                  <div className="text-[11px] text-ink-muted mb-1">
                                    From: {openMail.data.from} • To: {openMail.data.to}
                                    {openMail.data.cc ? ` • CC: ${openMail.data.cc}` : ""}
                                  </div>
                                  {openMail.data.html ? (
                                    <iframe
                                      srcDoc={openMail.data.html}
                                      sandbox="" className="w-full border border-line bg-white h-[320px] rounded"
                                    />
                                  ) : (
                                    <pre className="whitespace-pre-wrap text-[12px] bg-[#fafaf9] p-2 rounded font-mono">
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
                );
              })()}
          </div>
        )}

        {activeTab === "sent" && (
          <div>
            <div className="flex justify-between items-center mb-3 gap-1 flex-wrap">
              <h2 className="text-[13px] font-semibold text-ink">
                {showDeleted ? "Deleted Emails" : "Sent Emails"} ({logs.length})
              </h2>
              <Button
                variant={showDeleted ? "primary" : "secondary"}
                size="sm"
                onClick={toggleShowDeleted}
              >
                {showDeleted ? "↩ Back to sent history" : "🗑 Deleted emails"}
              </Button>
            </div>
            {logs.length === 0 ? (
              <p className="text-ink-muted text-[12px]">
                {showDeleted ? "No deleted emails." : "No emails sent yet. Compose one to get started."}
              </p>
            ) : (
              <div className="flex flex-col gap-1">
                {logs.map((log) => (
                  <div key={log.id} className={`border border-line p-2 rounded ${log.status === "FAILED" ? "bg-[#fdecec]" : "bg-white"}`}>
                    <div className="flex justify-between items-center text-[12px]">
                      <div>
                        <div className="font-medium text-ink">{log.subject}</div>
                        <div className="text-[11px] text-ink-muted">
                          To: {log.toName || log.toEmail} &bull; {new Date(log.sentAt).toLocaleString()}
                        </div>
                      </div>
                      <div className="flex gap-1 items-center">
                        <Badge
                          color={log.status === "SENT" ? "green" : "red"}
                        >
                          {log.status}
                        </Badge>
                        {log.status === "SENT" && !showDeleted && (
                          <Button variant="secondary" size="sm" onClick={() => viewSentLog(log)}>
                            {viewLog?.key === log.id && viewLog.loading ? "Loading…" : viewLog?.key === log.id && viewLog.data ? "Hide" : "👁 View"}
                          </Button>
                        )}
                        {!showDeleted && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleOptOut(log)}
                            title={`Mark ${log.toEmail} as opted out`}
                          >
                            🚫 Opt out
                          </Button>
                        )}
                        <Button variant="ghost" size="sm" onClick={() => setDelLog(log)}>
                          {showDeleted ? "🔥 Purge" : "🗑 Delete"}
                        </Button>
                      </div>
                    </div>
                    {log.errorCode && (
                      <div className="text-[#ba0517] text-[11px] mt-1">Error: {log.errorCode}</div>
                    )}
                    {viewLog?.key === log.id && (
                      <div className="mt-1">
                        {viewLog.loading ? (
                          <div className="text-center text-ink-muted p-1">Loading message…</div>
                        ) : viewLog.error ? (
                          <div className="text-[#ba0517] text-[12px] p-1">{viewLog.error}</div>
                        ) : viewLog.data ? (
                          viewLog.data.html ? (
                            <iframe
                              srcDoc={viewLog.data.html}
                              sandbox="" className="w-full border border-line bg-white h-[240px] rounded"
                            />
                          ) : (
                            <pre className="whitespace-pre-wrap text-[12px] bg-[#fafaf9] p-1 rounded font-mono">
                              {viewLog.data.text || "(empty)"}
                            </pre>
                          )
                        ) : null}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={sendConfirm !== null}
        title="Confirm bulk send"
        message={`Send this email to ${sendConfirm?.count ?? 0} companies?${sendConfirm?.ccNote || ""} This cannot be undone.`}
        confirmLabel="Send"
        danger={false}
        busy={sending}
        onCancel={() => setSendConfirm(null)}
        onConfirm={async () => {
          setSendConfirm(null);
          await handleBulkSend();
        }}
      />

      <ConfirmDialog
        open={tplDelete !== null}
        title="Delete template"
        message={`Delete template "${tplDelete?.name}"? This cannot be undone.`}
        onCancel={() => setTplDelete(null)}
        onConfirm={handleDeleteTemplate}
      />

      <ConfirmDialog
        open={delLog !== null}
        title={showDeleted ? "Purge email permanently" : "Delete email"}
        message={
          showDeleted
            ? `Permanently purge "${delLog?.subject}"? The row is removed from the database entirely.`
            : `Delete "${delLog?.subject}" from Sent History? It is hidden from the UI but kept for audit and opt-out history.`
        }
        confirmLabel={showDeleted ? "Purge" : "Delete"}
        danger
        busy={deletingLog}
        onCancel={() => setDelLog(null)}
        onConfirm={handleDeleteLog}
      />
    </div>
  );
}

const inputStyle = "w-full border border-line rounded bg-white px-2 py-1.5 text-[12px]";
