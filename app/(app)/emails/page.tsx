"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { useCapabilities } from "@/components/shell/capabilities-context";
import { AlertTriangle, FileText, History, Inbox, Mail, Package, RefreshCw } from "lucide-react";
import type {
  EmailTemplate as Template,
  Recipient,
  EmailLog,
  MailSummary,
  MailViewState,
} from "@/lib/types";
import {
  Button,
  ConfirmDialog,
  ErrorBanner,
  LoadingState,
  NoticeBanner,
  PageHeader,
} from "@/components/ui";
import { BulkSendTab } from "@/components/emails/bulk-send-tab";
import { TemplatesTab } from "@/components/emails/templates-tab";
import { MailboxTab } from "@/components/emails/mailbox-tab";
import { SentHistoryTab } from "@/components/emails/sent-history-tab";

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
  const caps = useCapabilities();
  const canUseMailbox = caps.has("mailbox.shared");
  const canManageTemplates = caps.has("emails.manage");
  const canReviewDeleted = caps.has("emails.manage");
  const canPurge = caps.has("emails.purge");
  const [templates, setTemplates] = useState<Template[]>([]);
  const [recipients, setRecipients] = useState<Recipient[]>([]);
  const [logs, setLogs] = useState<EmailLog[]>([]);
  const [activeTab, setActiveTab] = useState<"bulk" | "templates" | "sent" | "mailbox">("templates");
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
          if (statusRes.bulkSendEnabled) setActiveTab("bulk");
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
        setMailListError(
          res.status === 403
            ? "Inbox and Sent are restricted to admin accounts (shared mailbox). Sent History still shows everything sent from the CRM."
            : data.error || "Failed to load mailbox"
        );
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
        setNotice(
          showDeleted
            ? `Purged "${delLog.subject}".`
            : `Deleted "${delLog.subject}" from Sent History (kept for audit).`
        );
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
          `Checked ${data.checked} inbox messages — ${data.repliesFound} replies matched${
            data.companies?.length ? `: ${data.companies.join(", ")}` : ""
          }. Companies updated to REPLIED.`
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
      if (res.ok) setNotice("Your details saved — they will be prefilled next time.");
      else setError(data.error || "Failed to save details");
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
    const ccNote = cc.trim()
      ? ` The CC address (${cc}) will receive a copy of EVERY email sent (${finalTargets.length} copies).`
      : "";
    setSendConfirm({ count: finalTargets.length, ccNote });
  };

  const handleBulkSend = async () => {
    if (!subject.trim() || !body.trim() || finalTargets.length === 0) return;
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
          body: JSON.stringify({
            subject,
            body: finalBody,
            companyIds: chunk,
            skipAlreadySent,
            senderName,
            cc: cc.trim() || undefined,
            ccName: ccName.trim() || undefined,
          }),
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
        body: JSON.stringify({
          name,
          subject: editSubject,
          body: editBody,
          category: editCategory || null,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        const updated = data.data || data;
        setTemplates((prev) =>
          prev.map((t) =>
            t.id === editingId
              ? {
                  ...t,
                  name: updated.name ?? name,
                  subject: updated.subject ?? editSubject,
                  body: updated.body ?? editBody,
                  category: (updated.category ?? editCategory) || null,
                }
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
      <div className="page page-center">
        <LoadingState message="Loading emails…" />
      </div>
    );
  }

  const bulkEnabled = emailStatus?.bulkSendEnabled === true;

  return (
    <div className="page page-center">
      <PageHeader
        title="Email Outreach"
        subtitle={
          emailStatus
            ? `Daily send limit: ${emailStatus.sentToday}/${emailStatus.dailyCap} sent today · ${emailStatus.remaining} remaining`
            : "Templates, mailbox, and sent outreach history"
        }
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={handleCheckReplies} busy={checkingReplies}>
              <RefreshCw size={13} /> Check replies
            </Button>
            <Button variant="primary" size="sm" onClick={() => router.push("/emails/compose")}>
              <Mail size={13} /> Compose Email
            </Button>
          </>
        }
      />

      <div className="mb-3 border-b border-line">
        <div className="no-scrollbar -mb-px flex gap-1 overflow-x-auto">
          {bulkEnabled && (
            <button
              type="button"
              onClick={() => setActiveTab("bulk")}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap border-b-2 px-3.5 py-2 text-[13px] ${
                activeTab === "bulk"
                  ? "border-brand font-semibold text-brand"
                  : "border-transparent text-ink-muted hover:text-ink"
              }`}
            >
              <Package size={14} /> Bulk Send
            </button>
          )}
          <button
            type="button"
            onClick={() => setActiveTab("templates")}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap border-b-2 px-3.5 py-2 text-[13px] ${
              activeTab === "templates"
                ? "border-brand font-semibold text-brand"
                : "border-transparent text-ink-muted hover:text-ink"
            }`}
          >
            <FileText size={14} /> Templates ({templates.length})
          </button>
          {canUseMailbox && (
            <button
              type="button"
              onClick={openMailboxTab}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap border-b-2 px-3.5 py-2 text-[13px] ${
                activeTab === "mailbox"
                  ? "border-brand font-semibold text-brand"
                  : "border-transparent text-ink-muted hover:text-ink"
              }`}
            >
              <Inbox size={14} /> Mailbox
            </button>
          )}
          <button
            type="button"
            onClick={() => setActiveTab("sent")}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap border-b-2 px-3.5 py-2 text-[13px] ${
              activeTab === "sent"
                ? "border-brand font-semibold text-brand"
                : "border-transparent text-ink-muted hover:text-ink"
            }`}
          >
            <History size={14} /> Sent History ({logs.length})
          </button>
        </div>
      </div>

      <ErrorBanner message={error} />
      <NoticeBanner message={notice} />

      {emailStatus?.freeMailWarning && (
        <div className="mb-3 flex items-center gap-2 rounded-md border border-[#f5d79b] bg-[#fdf3e1] px-3 py-2 text-[12px] text-[#8a4b04]">
          <AlertTriangle size={14} className="shrink-0" />
          <span>{emailStatus.freeMailWarning}</span>
        </div>
      )}

      <details className="mb-3 rounded-md border border-line bg-[#fafaf9] px-3 py-2 text-[12px]">
        <summary className="cursor-pointer font-semibold text-ink">
          Sending setup checklist
          {emailStatus ? ` — ${emailStatus.sentToday}/${emailStatus.dailyCap} sent today` : ""}
        </summary>
        <ul className="mb-0 ml-0 mt-2 list-inside list-disc leading-[1.7] text-ink-muted">
          <li>Send from an address on the company&apos;s own domain.</li>
          <li>Configure SPF, DKIM and DMARC records for that domain before sending volume.</li>
          <li>Warm the address up gradually — daily cap per user is enforced in code (EMAIL_DAILY_CAP).</li>
          <li>Attachments over 25 MB exceed Gmail limits — share large profiles as links.</li>
        </ul>
      </details>

      <div className="page-scroll">
        {activeTab === "bulk" && bulkEnabled && (
          <BulkSendTab
            senderName={senderName}
            setSenderName={setSenderName}
            phone={phone}
            setPhone={setPhone}
            senderEmail={senderEmail}
            setSenderEmail={setSenderEmail}
            cc={cc}
            setCc={setCc}
            ccName={ccName}
            setCcName={setCcName}
            savingProfile={savingProfile}
            onSaveProfile={handleSaveProfile}
            subject={subject}
            setSubject={setSubject}
            body={body}
            setBody={setBody}
            companyTargets={companyTargets}
            filteredCompanies={filteredCompanies}
            finalTargets={finalTargets}
            selectedSet={selectedSet}
            toggleSelect={toggleSelect}
            onSelectAllShown={() => setSelectedIds(filteredCompanies.map((c) => c.id!))}
            onDeselectAll={() => setSelectedIds([])}
            sendLimit={sendLimit}
            setSendLimit={setSendLimit}
            limitNum={limitNum}
            recipSearch={recipSearch}
            setRecipSearch={setRecipSearch}
            skipAlreadySent={skipAlreadySent}
            setSkipAlreadySent={setSkipAlreadySent}
            sending={sending}
            progress={progress}
            onRequestBulkSend={requestBulkSend}
            showSaveForm={showSaveForm}
            onToggleSaveForm={() => {
              setShowSaveForm((v) => !v);
              setError("");
              setNotice("");
            }}
            templateName={templateName}
            setTemplateName={setTemplateName}
            savingTemplate={savingTemplate}
            onSaveTemplate={handleSaveTemplate}
            canManageTemplates={canManageTemplates}
            result={result}
          />
        )}

        {activeTab === "templates" && (
          <TemplatesTab
            templates={templates}
            recipients={recipients}
            expandedId={expandedId}
            setExpandedId={setExpandedId}
            editingId={editingId}
            setEditingId={setEditingId}
            editName={editName}
            setEditName={setEditName}
            editSubject={editSubject}
            setEditSubject={setEditSubject}
            editCategory={editCategory}
            setEditCategory={setEditCategory}
            editBody={editBody}
            setEditBody={setEditBody}
            savingEdit={savingEdit}
            onStartEdit={startEdit}
            onUpdateTemplate={handleUpdateTemplate}
            onRequestDeleteTemplate={setTplDelete}
            onLoadIntoBulk={loadIntoBulk}
            bulkEnabled={bulkEnabled}
            onCompose={(url) => router.push(url)}
            canManage={canManageTemplates}
          />
        )}

        {activeTab === "mailbox" && (
          <MailboxTab
            mailboxFolder={mailboxFolder}
            onSwitchFolder={switchFolder}
            mailFilter={mailFilter}
            setMailFilter={setMailFilter}
            mailList={mailList}
            mailListLoading={mailListLoading}
            mailListError={mailListError}
            openMail={openMail}
            onToggleMail={toggleMail}
            onRefresh={() => fetchMailList(mailboxFolder)}
            onCheckReplies={handleCheckReplies}
            checkingReplies={checkingReplies}
          />
        )}

        {activeTab === "sent" && (
          <SentHistoryTab
            logs={logs}
            showDeleted={showDeleted}
            onToggleShowDeleted={toggleShowDeleted}
            viewLog={viewLog}
            onViewSentLog={viewSentLog}
            onOptOut={handleOptOut}
            onDeleteLog={setDelLog}
            canViewMail={canUseMailbox}
            canReviewDeleted={canReviewDeleted}
            canPurge={canPurge}
          />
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
