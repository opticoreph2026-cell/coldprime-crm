"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Check, Mail, ExternalLink, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { DOCUMENT_CATEGORIES, COMPANY_TYPE_LABELS } from "@/lib/enums";
import type { Company, Document, EmailLog } from "@/lib/types";
import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  LoadingState,
  Table,
} from "@/components/ui";

type Tab = "overview" | "accreditation" | "contacts" | "leads" | "projects" | "activities" | "documents" | "emails";

const TYPE_LABELS = COMPANY_TYPE_LABELS;

const ACCREDITATION_LABELS: Record<string, string> = {
  NOT_STARTED: "Not Started",
  DOCUMENTS_SUBMITTED: "Documents Submitted",
  UNDER_REVIEW: "Under Review",
  ACCREDITED: "Accredited",
  REJECTED: "Rejected",
};

const ACCREDITATION_STEPS: string[] = [
  "NOT_STARTED",
  "DOCUMENTS_SUBMITTED",
  "UNDER_REVIEW",
  "ACCREDITED",
];

const ACCREDITATION_ACTIONS: { to: string; label: string; variant?: "primary" | "secondary" | "danger"; confirm?: string }[] = [
  { to: "DOCUMENTS_SUBMITTED", label: "Submit Documents", variant: "primary" },
  { to: "UNDER_REVIEW", label: "Mark Under Review", variant: "secondary" },
  { to: "ACCREDITED", label: "Accredit", variant: "primary", confirm: "Mark this company as ACCREDITED?" },
  { to: "REJECTED", label: "Reject", variant: "danger", confirm: "Mark this company as REJECTED?" },
  { to: "NOT_STARTED", label: "Reset", variant: "secondary", confirm: "Reset accreditation progress?" },
];

const TABS: { key: Tab; label: string }[] = [
  { key: "overview", label: "Overview" },
  { key: "accreditation", label: "Accreditation" },
  { key: "contacts", label: "Contacts" },
  { key: "leads", label: "Leads" },
  { key: "projects", label: "Projects" },
  { key: "activities", label: "Activities" },
  { key: "documents", label: "Documents" },
  { key: "emails", label: "Emails" },
];

export default function CompanyDetailPage() {
  const { id } = useParams();
  const [company, setCompany] = useState<Company | null>(null);
  const [activeTab, setActiveTab] = useState<Tab>("overview");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [docForm, setDocForm] = useState({ category: "Company Profile", fileName: "", fileUrl: "" });
  const [saving, setSaving] = useState(false);
  const [accredConfirm, setAccredConfirm] = useState<{ status: string; message: string } | null>(null);
  const [docDelete, setDocDelete] = useState<{ id: string; name: string } | null>(null);
  const [docError, setDocError] = useState("");
  const [emails, setEmails] = useState<EmailLog[]>([]);
  const [emailsLoaded, setEmailsLoaded] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/companies/${id}`);
      if (!res.ok) {
        setError("Company not found");
        return;
      }
      setCompany(await res.json());
    } catch {
      setError("Failed to load company");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (activeTab !== "emails" || emailsLoaded || !company) return;
    const set = new Set<string>();
    if (company.email) set.add(company.email.toLowerCase());
    for (const c of company.contacts) if (c.email) set.add(c.email.toLowerCase());
    if (set.size === 0) {
      setEmailsLoaded(true);
      return;
    }
    fetch(`/api/emails/logs?to=${[...set].map(encodeURIComponent).join(",")}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (Array.isArray(d?.data)) setEmails(d.data);
      })
      .catch(() => {})
      .finally(() => setEmailsLoaded(true));
  }, [activeTab, emailsLoaded, company]);

  const setAccreditation = async (status: string) => {
    setSaving(true);
    try {
      const res = await fetch(`/api/companies/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accreditationStatus: status,
          ...(company?.version !== undefined ? { version: company.version } : {}),
        }),
      });
      if (res.ok) {
        setCompany(await res.json());
        toast.success(`Accreditation updated to ${ACCREDITATION_LABELS[status] || status}`);
      } else {
        const d = await res.json().catch(() => ({}));
        if (res.status === 409) {
          toast.error(d.error || "Company was modified by another user. Reloading latest data.");
          await load();
        } else {
          toast.error(d.error || "Failed to update accreditation");
        }
      }
    } finally {
      setSaving(false);
    }
  };

  const addDocument = async () => {
    if (!docForm.fileName.trim() || !docForm.fileUrl.trim()) {
      setDocError("File name and URL are required.");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/documents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...docForm, companyId: id }),
      });
      if (res.ok) {
        setDocForm({ category: "Company Profile", fileName: "", fileUrl: "" });
        setDocError("");
        toast.success("Document added");
        await load();
      } else {
        const d = await res.json();
        setDocError(d.error || "Failed to add document");
      }
    } finally {
      setSaving(false);
    }
  };

  const deleteDocument = async () => {
    if (!docDelete) return;
    const res = await fetch(`/api/documents/${docDelete.id}`, { method: "DELETE" });
    setDocDelete(null);
    if (res.ok) {
      toast.success("Document removed");
      await load();
    } else {
      toast.error("Failed to remove document");
    }
  };

  if (loading) {
    return (
      <div className="page page-center">
        <LoadingState message="Loading company…" />
      </div>
    );
  }
  if (error) {
    return (
      <div className="page page-center">
        <ErrorBanner message={error}>
          <Link href="/companies" className="btn btn-secondary btn-sm">
            Back to Companies
          </Link>
        </ErrorBanner>
      </div>
    );
  }
  if (!company) return null;

  const isRejected = company.accreditationStatus === "REJECTED";
  const currentStep = isRejected
    ? -1
    : ACCREDITATION_STEPS.indexOf(company.accreditationStatus ?? "NOT_STARTED");

  return (
    <div className="page page-center">
      <div className="mb-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand text-white shadow-sm">
              <span className="text-[14px] font-bold">{company.name.charAt(0).toUpperCase()}</span>
            </div>
            <div className="min-w-0">
              <div className="mb-1 flex flex-wrap items-center gap-2">
                <h1 className="m-0 text-xl font-bold text-ink">{company.name}</h1>
                <Badge color="gray">{TYPE_LABELS[company.type] || company.type}</Badge>
                {company.accreditationStatus !== "NOT_STARTED" && (
                  <Badge
                    color={
                      company.accreditationStatus === "ACCREDITED"
                        ? "green"
                        : company.accreditationStatus === "REJECTED"
                          ? "red"
                          : "blue"
                    }
                  >
                    {ACCREDITATION_LABELS[company.accreditationStatus]}
                  </Badge>
                )}
              </div>
              <p className="text-[13px] text-ink-muted">
                {company.industry} · {company.status}
                {company.outreachStatus ? ` · Outreach: ${company.outreachStatus}` : ""}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {company.email && (
              <Link
                href={`/emails/compose?to=${encodeURIComponent(company.email)}&toName=${encodeURIComponent(company.name)}`}
                className="btn btn-primary btn-sm"
              >
                <Mail size={14} /> Compose Email
              </Link>
            )}
            <Link href="/companies" className="btn btn-secondary btn-sm">
              <ArrowLeft size={14} /> Companies
            </Link>
          </div>
        </div>

        {/* Highlights panel */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-md border border-line bg-white px-3 py-2.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">Client type</p>
            <p className="mt-0.5 text-[13px] font-medium text-ink">{TYPE_LABELS[company.type] || company.type}</p>
          </div>
          <div className="rounded-md border border-line bg-white px-3 py-2.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">Industry</p>
            <p className="mt-0.5 text-[13px] font-medium text-ink">{company.industry}</p>
          </div>
          <div className="rounded-md border border-line bg-white px-3 py-2.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">Status</p>
            <p className={`mt-0.5 text-[13px] font-medium ${company.status === "Active" ? "text-success" : "text-ink-muted"}`}>
              {company.status}
            </p>
          </div>
          <div className="rounded-md border border-line bg-white px-3 py-2.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">Email</p>
            <p className="mt-0.5 truncate text-[13px] font-medium text-ink">{company.email || "—"}</p>
          </div>
        </div>
      </div>

      {/* Accreditation path */}
      {company.accreditationStatus !== "NOT_STARTED" && (
        <div className="mb-4 rounded-md border border-line bg-white px-4 py-3">
          <div className="mb-2.5 flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
              Accreditation Path
            </span>
            {isRejected && <Badge color="red">Rejected</Badge>}
          </div>
          <div className="grid grid-cols-4 gap-2">
            {ACCREDITATION_STEPS.map((stage, idx) => {
              const reached = !isRejected && idx <= currentStep;
              const isCurrent = !isRejected && idx === currentStep;
              return (
                <div key={stage} className="flex flex-col items-center gap-1.5">
                  <div className="flex w-full items-center">
                    <div
                      className={`h-1.5 flex-1 rounded-l ${
                        idx === 0 ? "bg-transparent" : reached ? "bg-brand" : "bg-[#ecebea]"
                      }`}
                    />
                    <div
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-[11px] font-bold ${
                        reached
                          ? "border-brand bg-brand text-white"
                          : isRejected && idx === 0
                            ? "border-danger bg-danger text-white"
                            : "border-line bg-white text-ink-muted"
                      } ${isCurrent ? "ring-2 ring-brand/25" : ""}`}
                    >
                      {reached && idx < currentStep ? <Check size={12} /> : idx + 1}
                    </div>
                    <div
                      className={`h-1.5 flex-1 rounded-r ${
                        idx === ACCREDITATION_STEPS.length - 1
                          ? "bg-transparent"
                          : !isRejected && idx < currentStep
                            ? "bg-brand"
                            : "bg-[#ecebea]"
                      }`}
                    />
                  </div>
                  <p className={`text-center text-[11px] ${reached ? "font-semibold text-ink" : "text-ink-muted"}`}>
                    {ACCREDITATION_LABELS[stage]}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="mb-3 border-b border-line">
        <div className="no-scrollbar -mb-px flex gap-1 overflow-x-auto">
          {TABS.map((t) => {
            const count =
              t.key === "contacts"
                ? company.contacts.length
                : t.key === "leads"
                  ? company.leads.length
                  : t.key === "projects"
                    ? company.projects.length
                    : t.key === "documents"
                      ? company.documents.length
                      : t.key === "activities"
                        ? company.activities.length
                        : 0;
            const active = activeTab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setActiveTab(t.key)}
                className={`whitespace-nowrap border-b-2 px-3.5 py-2.5 text-[13px] transition-colors ${
                  active
                    ? "border-brand font-semibold text-brand"
                    : "border-transparent text-ink-muted hover:border-line hover:text-ink"
                }`}
              >
                {t.label}
                {count > 0 && (
                  <span className="ml-1.5 rounded-full bg-shell px-1.5 py-0.5 text-[11px] font-semibold text-ink-muted">
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="page-scroll">
        {activeTab === "overview" && (
          <div className="rounded-md border border-line bg-white p-5">
            <div className="grid grid-cols-1 gap-y-2.5 text-[13px] sm:grid-cols-[170px_1fr]">
              <span className="text-ink-muted">Client type</span>
              <span className="font-medium text-ink">{TYPE_LABELS[company.type] || company.type}</span>
              <span className="text-ink-muted">Industry</span>
              <span className="font-medium text-ink">{company.industry}</span>
              <span className="text-ink-muted">Email</span>
              <span className="truncate font-medium text-ink">{company.email || "—"}</span>
              <span className="text-ink-muted">Mobile</span>
              <span className="font-medium text-ink">
                {[company.mobile1, company.mobile2, company.mobile3].filter(Boolean).join(", ") || "—"}
              </span>
              <span className="text-ink-muted">Landline</span>
              <span className="font-medium text-ink">
                {[company.landline1, company.landline2, company.landline3].filter(Boolean).join(", ") || "—"}
              </span>
              <span className="text-ink-muted">Address</span>
              <span className="font-medium text-ink">{company.address || "—"}</span>
              <span className="text-ink-muted">Website</span>
              <span className="font-medium text-ink">{company.website || "—"}</span>
              <span className="text-ink-muted">Source</span>
              <span className="font-medium text-ink">{company.source || "—"}</span>
              <span className="text-ink-muted">Status</span>
              <span className="font-medium text-ink">{company.status}</span>
              <span className="text-ink-muted">Created</span>
              <span className="font-medium text-ink">{new Date(company.createdAt).toLocaleDateString("en-PH")}</span>
              {company.notes && (
                <>
                  <span className="text-ink-muted">Notes</span>
                  <span className="whitespace-pre-wrap break-words font-medium text-ink">{company.notes}</span>
                </>
              )}
            </div>
          </div>
        )}

        {activeTab === "accreditation" && (
          <div className="rounded-md border border-line bg-white p-5">
            <div className="mb-4 flex flex-wrap items-center gap-3">
              <Badge
                color={
                  company.accreditationStatus === "ACCREDITED"
                    ? "green"
                    : company.accreditationStatus === "REJECTED"
                      ? "red"
                      : company.accreditationStatus === "UNDER_REVIEW"
                        ? "yellow"
                        : "gray"
                }
              >
                {ACCREDITATION_LABELS[company.accreditationStatus] || company.accreditationStatus}
              </Badge>
              <span className="text-[13px] text-ink-muted">
                {company.accreditationSubmittedAt &&
                  `Submitted ${new Date(company.accreditationSubmittedAt).toLocaleDateString("en-PH")}`}
                {company.accreditationSubmittedAt && company.accreditationDecisionAt && " · "}
                {company.accreditationDecisionAt &&
                  `Decided ${new Date(company.accreditationDecisionAt).toLocaleDateString("en-PH")}`}
              </span>
            </div>
            <div className="mb-4 flex flex-wrap gap-2">
              {ACCREDITATION_ACTIONS.filter((a) => a.to !== company.accreditationStatus).map((a) => (
                <Button
                  key={a.to}
                  variant={a.variant ?? "secondary"}
                  onClick={() =>
                    a.confirm
                      ? setAccredConfirm({ status: a.to, message: a.confirm })
                      : setAccreditation(a.to)
                  }
                  disabled={saving}
                >
                  {a.label}
                </Button>
              ))}
            </div>
            <p className="text-[12px] text-ink-muted">
              Progression: Not Started → Documents Submitted → Under Review → Accredited / Rejected. Timestamps are recorded automatically.
            </p>
          </div>
        )}

        {activeTab === "contacts" && (
          company.contacts.length === 0 ? (
            <EmptyState message="No contacts linked to this company yet." />
          ) : (
            <div className="rounded-md border border-line bg-white px-4">
              {company.contacts.map((c, idx) => (
                <div key={c.id} className={`py-3 ${idx > 0 ? "border-t border-[#ecebea]" : ""}`}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-ink">
                      {c.firstName} {c.lastName || ""}
                    </span>
                    {c.position && <Badge color="gray">{c.position}</Badge>}
                  </div>
                  <div className="mt-0.5 text-[12px] text-ink-muted">
                    {c.email || "—"} · {c.mobile || "—"}
                  </div>
                </div>
              ))}
            </div>
          )
        )}

        {activeTab === "leads" && (
          company.leads.length === 0 ? (
            <EmptyState message="No leads for this company yet." />
          ) : (
            <Table columns={["Added", "Type", "Status", "Priority", "Est. Value"]}>
              {company.leads.map((l) => (
                <tr key={l.id}>
                  <td className="whitespace-nowrap">{new Date(l.dateAdded).toLocaleDateString("en-PH")}</td>
                  <td className="whitespace-nowrap">
                    {l.type.replace(/_/g, " ").toLowerCase().replace(/\b\w/g, (m) => m.toUpperCase())}
                  </td>
                  <td className="whitespace-nowrap font-medium">{l.status}</td>
                  <td className="whitespace-nowrap">
                    <Badge color={l.priority === "High" ? "red" : l.priority === "Low" ? "gray" : "blue"}>
                      {l.priority}
                    </Badge>
                  </td>
                  <td className="whitespace-nowrap">
                    {l.estimatedValue ? `₱${Number(l.estimatedValue).toLocaleString()}` : "—"}
                  </td>
                </tr>
              ))}
            </Table>
          )
        )}

        {activeTab === "projects" && (
          company.projects.length === 0 ? (
            <EmptyState message="No projects for this company yet." />
          ) : (
            <Table columns={["Project", "Location", "Status", "Created"]}>
              {company.projects.map((p) => (
                <tr key={p.id}>
                  <td className="font-medium">{p.projectName}</td>
                  <td className="whitespace-nowrap">{p.projectLocation || "—"}</td>
                  <td className="font-medium">{p.status}</td>
                  <td className="whitespace-nowrap">
                    {p.createdAt ? new Date(p.createdAt).toLocaleDateString("en-PH") : "—"}
                  </td>
                </tr>
              ))}
            </Table>
          )
        )}

        {activeTab === "activities" && (
          company.activities.length === 0 ? (
            <EmptyState message="No activities logged for this company yet." />
          ) : (
            <div className="rounded-md border border-line bg-white px-4">
              {company.activities.map((a, idx) => (
                <div key={a.id} className={`py-3 ${idx > 0 ? "border-t border-[#ecebea]" : ""}`}>
                  <div className="flex items-center gap-2">
                    <Badge color="blue">{a.type}</Badge>
                    <span className="text-[12px] text-ink-muted">
                      {new Date(a.date).toLocaleDateString("en-PH")}
                      {a.performedBy ? ` · ${a.performedBy}` : ""}
                    </span>
                  </div>
                  {a.description && <div className="mt-1 text-[13px] text-ink">{a.description}</div>}
                </div>
              ))}
            </div>
          )
        )}

        {activeTab === "documents" && (
          <div className="space-y-3">
            <div className="rounded-md border border-line bg-white p-4">
              <div className="grid grid-cols-1 items-end gap-2 text-[12px] sm:grid-cols-[170px_1fr_1fr_auto]">
                <div>
                  <label className="field-label">Category</label>
                  <select
                    className="w-full"
                    value={docForm.category}
                    onChange={(e) => setDocForm({ ...docForm, category: e.target.value })}
                  >
                    {DOCUMENT_CATEGORIES.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="field-label">File Name</label>
                  <input
                    className="w-full"
                    value={docForm.fileName}
                    onChange={(e) => setDocForm({ ...docForm, fileName: e.target.value })}
                    placeholder="Company-Profile-2026.pdf"
                  />
                </div>
                <div>
                  <label className="field-label">File URL</label>
                  <input
                    className="w-full"
                    value={docForm.fileUrl}
                    onChange={(e) => setDocForm({ ...docForm, fileUrl: e.target.value })}
                    placeholder="https://..."
                  />
                </div>
                <Button variant="primary" busy={saving} onClick={addDocument}>
                  Add Document
                </Button>
              </div>
              <ErrorBanner message={docError} />
            </div>

            {company.documents.length === 0 ? (
              <EmptyState message="No documents attached yet." />
            ) : (
              <Table columns={["Category", "File", "Added", "Actions"]}>
                {company.documents.map((d: Document) => (
                  <tr key={d.id}>
                    <td>
                      <Badge color="gray">{d.category}</Badge>
                    </td>
                    <td className="whitespace-nowrap">
                      <a
                        href={d.fileUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-brand hover:underline"
                      >
                        {d.fileName}
                        <ExternalLink size={12} />
                      </a>
                    </td>
                    <td className="whitespace-nowrap">{new Date(d.createdAt).toLocaleDateString("en-PH")}</td>
                    <td>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-danger"
                        onClick={() => setDocDelete({ id: d.id, name: d.fileName })}
                      >
                        <Trash2 size={13} /> Delete
                      </Button>
                    </td>
                  </tr>
                ))}
              </Table>
            )}
          </div>
        )}

        {activeTab === "emails" && (
          !emailsLoaded ? (
            <LoadingState message="Loading emails…" />
          ) : emails.length === 0 ? (
            <EmptyState message="No emails sent to this company or its contacts yet." />
          ) : (
            <Table columns={["Sent", "To", "Subject", "Status"]}>
              {emails.map((m) => (
                <tr key={m.id}>
                  <td className="whitespace-nowrap">{new Date(m.sentAt).toLocaleDateString("en-PH")}</td>
                  <td className="whitespace-nowrap">
                    {m.toName ? `${m.toName} · ` : ""}
                    {m.toEmail}
                  </td>
                  <td>{m.subject}</td>
                  <td>
                    <Badge color={m.status === "SENT" ? "green" : m.status === "FAILED" ? "red" : "yellow"}>
                      {m.status}
                    </Badge>
                  </td>
                </tr>
              ))}
            </Table>
          )
        )}
      </div>

      <ConfirmDialog
        open={accredConfirm !== null}
        title="Confirm accreditation change"
        message={accredConfirm?.message || ""}
        confirmLabel="Continue"
        cancelLabel="Cancel"
        danger={accredConfirm?.status === "REJECTED"}
        busy={saving}
        onCancel={() => setAccredConfirm(null)}
        onConfirm={async () => {
          if (accredConfirm) await setAccreditation(accredConfirm.status);
          setAccredConfirm(null);
        }}
      />

      <ConfirmDialog
        open={docDelete !== null}
        title="Delete document"
        message={`Delete "${docDelete?.name}"? This only removes the record — the linked file itself is not touched.`}
        onCancel={() => setDocDelete(null)}
        onConfirm={deleteDocument}
      />
    </div>
  );
}
