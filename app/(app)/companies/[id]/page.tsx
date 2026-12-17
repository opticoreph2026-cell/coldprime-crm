"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Mail, ExternalLink, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { DOCUMENT_CATEGORIES, COMPANY_TYPE_LABELS, ACCOUNT_RELATIONSHIP_ROLES } from "@/lib/enums";
import type { AccountRelationship, Company, CompanyOption, Document, EmailLog } from "@/lib/types";
import { HighlightsPanel } from "@/components/crm/highlights-panel";
import { RecordPath } from "@/components/crm/record-path";
import { ActivityFeed } from "@/components/crm/activity-feed";
import { EmailComposer } from "@/components/crm/email-composer";
import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  LoadingState,
  Table,
} from "@/components/ui";

type Tab = "overview" | "accreditation" | "contacts" | "leads" | "opportunities" | "relationships" | "projects" | "activities" | "documents" | "emails";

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
  { key: "opportunities", label: "Opportunities" },
  { key: "relationships", label: "Relationships" },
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
  const [companies, setCompanies] = useState<CompanyOption[]>([]);
  const [relForm, setRelForm] = useState({
    toCompanyId: "",
    role: ACCOUNT_RELATIONSHIP_ROLES[0] as string,
    notes: "",
  });
  const [relError, setRelError] = useState("");
  const [emailOpen, setEmailOpen] = useState(false);
  const [duplicates, setDuplicates] = useState<
    { id: string; name: string; email: string | null; reasons: string[] }[]
  >([]);
  const [mergeTarget, setMergeTarget] = useState<{ id: string; name: string } | null>(null);

  const loadDuplicates = useCallback(async (companyId: string) => {
    try {
      const res = await fetch(`/api/companies/duplicates?companyId=${encodeURIComponent(companyId)}`);
      if (!res.ok) {
        setDuplicates([]);
        return;
      }
      const data = await res.json();
      setDuplicates(Array.isArray(data.data) ? data.data : []);
    } catch {
      setDuplicates([]);
    }
  }, []);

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
    if (company?.id) loadDuplicates(company.id);
  }, [company?.id, loadDuplicates]);

  const mergeDuplicate = async () => {
    if (!company || !mergeTarget) return;
    const target = mergeTarget;
    setMergeTarget(null);
    const res = await fetch("/api/companies/merge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ primaryId: company.id, duplicateId: target.id }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(data.error || "Failed to merge accounts");
      return;
    }
    toast.success(`Merged "${target.name}" into ${company.name}`);
    await load();
    await loadDuplicates(company.id);
  };

  useEffect(() => {
    if (activeTab !== "relationships" || companies.length > 0) return;
    fetch("/api/companies?limit=999")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (Array.isArray(d?.data)) {
          setCompanies(d.data.map((c: CompanyOption) => ({ id: c.id, name: c.name })));
        }
      })
      .catch(() => {});
  }, [activeTab, companies.length]);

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

  const addRelationship = async () => {
    if (!relForm.toCompanyId) {
      setRelError("Select a related account.");
      return;
    }
    setSaving(true);
    setRelError("");
    try {
      const res = await fetch(`/api/companies/${id}/relationships`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(relForm),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setRelError(data.error || "Failed to add relationship");
        return;
      }
      toast.success("Relationship added");
      setRelForm({ toCompanyId: "", role: ACCOUNT_RELATIONSHIP_ROLES[0] as string, notes: "" });
      await load();
    } finally {
      setSaving(false);
    }
  };

  const removeRelationship = async (relationshipId: string) => {
    const res = await fetch(`/api/companies/${id}/relationships?relationshipId=${encodeURIComponent(relationshipId)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      toast.success("Relationship removed");
      await load();
    } else {
      const data = await res.json().catch(() => ({}));
      toast.error(data.error || "Failed to remove relationship");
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
              <Button variant="primary" size="sm" onClick={() => setEmailOpen(true)}>
                <Mail size={14} /> Compose Email
              </Button>
            )}
            <Link href="/companies" className="btn btn-secondary btn-sm">
              <ArrowLeft size={14} /> Companies
            </Link>
          </div>
        </div>

        <HighlightsPanel
          items={[
            { label: "Client type", value: TYPE_LABELS[company.type] || company.type },
            { label: "Industry", value: company.industry },
            {
              label: "Status",
              value: company.status,
              valueClassName: company.status === "Active" ? "text-success" : "text-ink-muted",
            },
            { label: "Email", value: company.email || "—" },
          ]}
        />
      </div>

      {company.accreditationStatus !== "NOT_STARTED" && (
        <RecordPath
          title="Accreditation Path"
          stages={ACCREDITATION_STEPS.map((stage) => ({
            key: stage,
            label: ACCREDITATION_LABELS[stage] || stage,
          }))}
          currentStageKey={company.accreditationStatus ?? "NOT_STARTED"}
          terminalBadge={isRejected ? { label: "Rejected", color: "red" } : null}
        />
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
                  : t.key === "opportunities"
                    ? (company.opportunities?.length ?? 0)
                    : t.key === "relationships"
                      ? (company.accountRelationshipsFrom?.length ?? 0) + (company.accountRelationshipsTo?.length ?? 0)
                      : t.key === "projects"
                        ? company.projects.length
                        : t.key === "documents"
                          ? (company.documents?.length ?? 0)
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

        {activeTab === "overview" && duplicates.length > 0 && (
          <div className="mt-3 rounded-md border border-amber-200 bg-amber-50 p-4">
            <h2 className="mb-2 text-[13px] font-semibold text-amber-900">Possible duplicate accounts</h2>
            <ul className="space-y-2">
              {duplicates.map((duplicate) => (
                <li key={duplicate.id} className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                  <span className="text-amber-900">
                    <Link href={`/companies/${duplicate.id}`} className="font-semibold underline">
                      {duplicate.name}
                    </Link>
                    {duplicate.email ? ` · ${duplicate.email}` : ""} · matched on {duplicate.reasons.join(", ")}
                  </span>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setMergeTarget({ id: duplicate.id, name: duplicate.name })}
                  >
                    Merge into this account
                  </Button>
                </li>
              ))}
            </ul>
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
                      <Link href={`/contacts/${c.id}`} className="text-brand hover:underline">
                        {c.firstName} {c.lastName || ""}
                      </Link>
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
            <EmptyState message="No Lead (Inquiry) records for this company yet." />
          ) : (
            <Table columns={["Lead", "Contact", "Status", "Source", "Added", "Converted"]}>
              {company.leads.map((l) => (
                <tr key={l.id}>
                  <td className="font-medium">
                    <Link href="/leads" className="text-brand hover:underline">
                      {l.title || "Open lead"}
                    </Link>
                  </td>
                  <td className="whitespace-nowrap">{l.contactName || "—"}</td>
                  <td className="whitespace-nowrap font-medium">{l.status}</td>
                  <td className="whitespace-nowrap">{l.source || "—"}</td>
                  <td className="whitespace-nowrap">{new Date(l.dateAdded).toLocaleDateString("en-PH")}</td>
                  <td className="whitespace-nowrap">
                    {l.convertedOpportunityId ? (
                      <Link href={`/opportunities/${l.convertedOpportunityId}`} className="text-brand hover:underline">
                        Converted
                      </Link>
                    ) : (
                      "—"
                    )}
                  </td>
                </tr>
              ))}
            </Table>
          )
        )}

        {activeTab === "opportunities" && (
          (company.opportunities?.length ?? 0) === 0 ? (
            <EmptyState message="No opportunities for this company yet." />
          ) : (
            <Table columns={["Opportunity", "Type", "Status", "Priority", "Est. Value", "Added"]}>
              {(company.opportunities ?? []).map((l) => (
                <tr key={l.id}>
                  <td>
                    <Link href={`/opportunities/${l.id}`} className="text-brand hover:underline">
                      Open opportunity
                    </Link>
                  </td>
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
                  <td className="whitespace-nowrap">{new Date(l.dateAdded).toLocaleDateString("en-PH")}</td>
                </tr>
              ))}
            </Table>
          )
        )}

        {activeTab === "relationships" && (
          <div className="space-y-3">
            <div className="rounded-md border border-line bg-white p-4">
              <div className="grid grid-cols-1 items-end gap-2 text-[12px] sm:grid-cols-[1fr_170px_1fr_auto]">
                <div>
                  <label className="field-label">Related account</label>
                  <select
                    className="w-full"
                    value={relForm.toCompanyId}
                    onChange={(e) => setRelForm({ ...relForm, toCompanyId: e.target.value })}
                  >
                    <option value="">Select account…</option>
                    {companies
                      .filter((c) => c.id !== company.id)
                      .map((c) => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="field-label">Role</label>
                  <select
                    className="w-full"
                    value={relForm.role}
                    onChange={(e) => setRelForm({ ...relForm, role: e.target.value })}
                  >
                    {ACCOUNT_RELATIONSHIP_ROLES.map((r) => (
                      <option key={r}>{r}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="field-label">Notes</label>
                  <input
                    className="w-full"
                    value={relForm.notes}
                    onChange={(e) => setRelForm({ ...relForm, notes: e.target.value })}
                  />
                </div>
                <Button variant="primary" busy={saving} onClick={addRelationship}>
                  Add Relationship
                </Button>
              </div>
              <ErrorBanner message={relError} />
            </div>
            {[...(company.accountRelationshipsFrom ?? []), ...(company.accountRelationshipsTo ?? [])].length === 0 ? (
              <EmptyState message="No account relationships recorded yet." />
            ) : (
              <Table columns={["Related account", "Role", "Notes", "Actions"]}>
                {[...(company.accountRelationshipsFrom ?? []), ...(company.accountRelationshipsTo ?? [])].map(
                  (rel: AccountRelationship) => {
                    const related =
                      rel.fromCompanyId === company.id ? rel.toCompany : rel.fromCompany;
                    const relatedName = related?.name;
                    const relatedId = rel.fromCompanyId === company.id ? rel.toCompanyId : rel.fromCompanyId;
                    return (
                      <tr key={rel.id}>
                        <td className="font-medium">
                          {relatedName ? (
                            <Link href={`/companies/${relatedId}`} className="text-brand hover:underline">
                              {relatedName}
                            </Link>
                          ) : (
                            <Link href={`/companies/${relatedId}`} className="text-brand hover:underline">
                              View account
                            </Link>
                          )}
                        </td>
                        <td className="whitespace-nowrap">{rel.role}</td>
                        <td>{rel.notes || "—"}</td>
                        <td>
                          <Button variant="ghost" size="sm" className="text-danger" onClick={() => removeRelationship(rel.id)}>
                            <Trash2 size={12} /> Remove
                          </Button>
                        </td>
                      </tr>
                    );
                  }
                )}
              </Table>
            )}
          </div>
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
          <ActivityFeed
            companyId={company.id}
            activities={company.activities}
            onCreated={load}
          />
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

            {(company.documents?.length ?? 0) === 0 ? (
              <EmptyState message="No documents attached yet." />
            ) : (
              <Table columns={["Category", "File", "Added", "Actions"]}>
                {(company.documents ?? []).map((d: Document) => (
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

      <ConfirmDialog
        open={mergeTarget !== null}
        title="Merge duplicate account"
        message={`Merge "${mergeTarget?.name}" into "${company.name}"? Its contacts, opportunities, leads, activities, documents and relationships will move here, then the duplicate will be archived.`}
        confirmLabel="Merge"
        onCancel={() => setMergeTarget(null)}
        onConfirm={mergeDuplicate}
      />

      <EmailComposer
        open={emailOpen}
        onClose={() => setEmailOpen(false)}
        toEmail={company.email || ""}
        toName={company.name}
        companyName={company.name}
        companyId={company.id}
        onSent={() => {
          load();
        }}
      />
    </div>
  );
}
