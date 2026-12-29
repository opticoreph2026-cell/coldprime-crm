"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  BadgeCheck,
  Building2,
  ExternalLink,
  FileText,
  FolderKanban,
  Inbox,
  Mail,
  Pencil,
  Plus,
  Target,
  Trash2,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { notifyCrmMutation, useCrmSync } from "@/lib/crm-sync";
import {
  ACCOUNT_RELATIONSHIP_ROLES,
  ACCREDITATION_STATUS_LABELS,
  COMPANY_TYPES,
  COMPANY_TYPE_LABELS,
  LEAD_TYPE_LABELS,
} from "@/lib/enums";
import type {
  AccountRelationship,
  Accreditation,
  Company,
  CompanyOption,
  OpportunityRef,
} from "@/lib/types";
import { HighlightsPanel } from "@/components/crm/highlights-panel";
import { ActivityFeed } from "@/components/crm/activity-feed";
import { DocumentsPanel } from "@/components/crm/documents-panel";
import { CustomFieldsPanel } from "@/components/crm/custom-fields-panel";
import { RecordHeader } from "@/components/crm/record-header";
import { RecordTabs } from "@/components/crm/record-tabs";
import { fmtMoney } from "@/lib/format-number";
import {
  Badge,
  Button,
  ConfirmDialog,
  Drawer,
  ErrorBanner,
  FormField,
  LoadingState,
  Table,
} from "@/components/ui";

const TYPE_LABELS = COMPANY_TYPE_LABELS;
const FALLBACK_STATUSES = ["Active", "Inactive", "Pending", "Prospect", "Archived"];
const FALLBACK_INDUSTRIES = [
  "General Contractor",
  "Architectural",
  "Construction",
  "Business Process Outsourcing (BPO)",
  "Security Systems",
  "Hotel",
  "Hospital",
  "Restaurant",
  "Retail",
  "Government",
  "Manufacturing",
  "Real Estate",
  "Education",
  "IT / Technology",
  "Healthcare",
  "Other",
];

const fmtDate = (value?: string | null) =>
  value
    ? new Date(value).toLocaleDateString("en-PH", {
        year: "numeric",
        month: "short",
        day: "numeric",
      })
    : "—";

function accreditationColor(status: string): "green" | "red" | "yellow" | "blue" | "gray" {
  if (status === "ACCREDITED") return "green";
  if (status === "REJECTED") return "red";
  if (status === "UNDER_REVIEW") return "yellow";
  if (status === "DOCUMENTS_SUBMITTED") return "blue";
  return "gray";
}

function emptyEditForm(company?: Company | null) {
  return {
    name: company?.name || "",
    registeredName: company?.registeredName || "",
    tin: company?.tin || "",
    parentCompanyId: company?.parentCompanyId || "",
    type: company?.type || "OTHER",
    industry: company?.industry || "Other",
    email: company?.email || "",
    website: company?.website || "",
    status: company?.status || "Active",
    address: company?.address || "",
    barangay: company?.barangay || "",
    city: company?.city || "",
    province: company?.province || "",
    mobile1: company?.mobile1 || "",
    mobile2: company?.mobile2 || "",
    mobile3: company?.mobile3 || "",
    landline1: company?.landline1 || "",
    landline2: company?.landline2 || "",
    landline3: company?.landline3 || "",
    source: company?.source || "",
    notes: company?.notes || "",
  };
}

function opportunityLabel(type: string) {
  return (
    LEAD_TYPE_LABELS[type] ||
    type
      .replace(/_/g, " ")
      .toLowerCase()
      .replace(/\b\w/g, (char) => char.toUpperCase())
  );
}

export default function CompanyDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [company, setCompany] = useState<Company | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const [companies, setCompanies] = useState<CompanyOption[]>([]);
  const [statuses, setStatuses] = useState<string[]>(FALLBACK_STATUSES);
  const [industries, setIndustries] = useState<string[]>(FALLBACK_INDUSTRIES);
  const [duplicates, setDuplicates] = useState<
    { id: string; name: string; email: string | null; reasons: string[] }[]
  >([]);
  const [mergeTarget, setMergeTarget] = useState<{ id: string; name: string } | null>(null);

  const [editOpen, setEditOpen] = useState(false);
  const [editVersion, setEditVersion] = useState<number | undefined>(undefined);
  const [editForm, setEditForm] = useState(emptyEditForm());
  const [editError, setEditError] = useState("");
  const [deleteOpen, setDeleteOpen] = useState(false);

  const [relForm, setRelForm] = useState({
    toCompanyId: "",
    role: ACCOUNT_RELATIONSHIP_ROLES[0] as string,
    notes: "",
  });
  const [relError, setRelError] = useState("");
  const [relSaving, setRelSaving] = useState(false);
  const [activeTab, setActiveTab] = useState("details");

  const load = useCallback(async () => {
    try {
      setError("");
      const res = await fetch(`/api/companies/${id}`);
      if (!res.ok) {
        setError("Company not found");
        return;
      }
      setCompany((await res.json()) as Company);
    } catch {
      setError("Failed to load company");
    } finally {
      setLoading(false);
    }
  }, [id]);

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

  useEffect(() => {
    load();
  }, [load]);

  useCrmSync(["company", "accreditation", "opportunity", "project", "contact", "activity", "status", "notification"], load);

  useEffect(() => {
    if (company?.id) loadDuplicates(company.id);
  }, [company?.id, loadDuplicates]);

  useEffect(() => {
    fetch("/api/companies?limit=999")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (Array.isArray(data?.data)) {
          setCompanies(data.data.map((c: CompanyOption) => ({ id: c.id, name: c.name })));
        }
      })
      .catch(() => {});

    fetch("/api/status-definitions")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!Array.isArray(data)) return;
        const companyStatuses = data
          .filter((row: { type?: string }) => row.type === "company")
          .map((row: { name: string }) => row.name);
        if (companyStatuses.length > 0) setStatuses(companyStatuses);
      })
      .catch(() => {});

    fetch("/api/status-definitions?type=industry")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!Array.isArray(data)) return;
        const names = data.map((row: { name: string }) => row.name);
        if (names.length > 0) setIndustries(names);
      })
      .catch(() => {});
  }, []);

  const openEdit = () => {
    if (!company) return;
    setEditError("");
    setEditForm(emptyEditForm(company));
    setEditVersion(company.version);
    setEditOpen(true);
  };

  const saveEdit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!company) return;
    setSaving(true);
    setEditError("");
    try {
      const res = await fetch(`/api/companies/${company.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...editForm,
          parentCompanyId: editForm.parentCompanyId || null,
          ...(editVersion !== undefined ? { version: editVersion } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 409 && data.code === "CONFLICT") {
          setEditError(data.error || "This company was updated by another user. Reloading latest data.");
          await load();
          return;
        }
        const firstField = data.fields ? Object.values(data.fields)[0] : null;
        setEditError(String(firstField || data.error || "Failed to save company"));
        return;
      }
      toast.success("Company updated");
      notifyCrmMutation(["company", "opportunity", "accreditation", "dashboard"]);
      setEditOpen(false);
      await load();
    } catch {
      setEditError("Network error while saving company");
    } finally {
      setSaving(false);
    }
  };

  const deleteCompany = async () => {
    if (!company) return;
    setDeleteOpen(false);
    setSaving(true);
    try {
      const res = await fetch(`/api/companies/${company.id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        toast.error(data.error || "Failed to delete company");
        return;
      }
      toast.success("Company deleted");
      notifyCrmMutation(["company", "dashboard"]);
      router.push("/companies");
    } finally {
      setSaving(false);
    }
  };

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
    toast.success(`Merged "${target.name}" into "${company.name}"`);
    await load();
    await loadDuplicates(company.id);
  };

  const addRelationship = async () => {
    if (!company) return;
    if (!relForm.toCompanyId) {
      setRelError("Select a related account.");
      return;
    }
    setRelSaving(true);
    setRelError("");
    try {
      const res = await fetch(`/api/companies/${company.id}/relationships`, {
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
      setRelSaving(false);
    }
  };

  const removeRelationship = async (relationshipId: string) => {
    if (!company) return;
    const res = await fetch(
      `/api/companies/${company.id}/relationships?relationshipId=${encodeURIComponent(relationshipId)}`,
      { method: "DELETE" }
    );
    if (res.ok) {
      toast.success("Relationship removed");
      await load();
    } else {
      const data = await res.json().catch(() => ({}));
      toast.error(data.error || "Failed to remove relationship");
    }
  };

  const relationships = useMemo(() => {
    if (!company) return [];
    return [
      ...(company.accountRelationshipsFrom ?? []),
      ...(company.accountRelationshipsTo ?? []),
    ];
  }, [company]);

  if (loading) {
    return (
      <div className="page page-center">
        <LoadingState message="Loading company…" />
      </div>
    );
  }

  if (error || !company) {
    return (
      <div className="page page-center">
        <ErrorBanner message={error || "Company not found"}>
          <Link href="/companies" className="btn btn-secondary btn-sm">
            Back to Companies
          </Link>
        </ErrorBanner>
      </div>
    );
  }

  const accreditations: Accreditation[] = company.accreditations ?? [];
  const contacts = company.contacts ?? [];
  const leads = company.leads ?? [];
  const opportunities: OpportunityRef[] = company.opportunities ?? [];
  const quotations = company.quotations ?? [];
  const projects = company.projects ?? [];
  const documents = company.documents ?? [];
  const mobiles = [company.mobile1, company.mobile2, company.mobile3].filter(Boolean);
  const landlines = [company.landline1, company.landline2, company.landline3].filter(Boolean);
  const addressParts = [
    company.address,
    company.barangay,
    company.city,
    company.province,
  ].filter(Boolean);
  const industryOptions = industries.includes(company.industry)
    ? industries
    : [company.industry, ...industries].filter(Boolean);
  const statusOptions = statuses.includes(company.status)
    ? statuses
    : [company.status, ...statuses];

  const relatedCount =
    contacts.length +
    opportunities.length +
    projects.length +
    leads.length +
    quotations.length +
    relationships.length;

  return (
    <div className="page !pt-0">
      <RecordHeader
        backHref="/companies"
        backLabel="Companies"
        title={company.name}
        subtitle={`${TYPE_LABELS[company.type] || company.type} · ${company.industry}`}
        statusBadge={
          <Badge color={company.status === "Active" ? "green" : "gray"}>
            {company.status}
          </Badge>
        }
        primaryAction={
          <Link
            href={`/opportunities?new=1&companyId=${encodeURIComponent(company.id)}`}
            className="btn btn-primary btn-sm"
          >
            <Plus size={13} /> New Opportunity
          </Link>
        }
        secondaryActions={
          <>
            <Button variant="secondary" size="sm" onClick={openEdit}>
              <Pencil size={13} /> Edit
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="text-danger"
              onClick={() => setDeleteOpen(true)}
            >
              <Trash2 size={13} /> Delete
            </Button>
          </>
        }
      />

      <div className="page-scroll pt-4">
        <ErrorBanner message={error} />

        <HighlightsPanel
          items={[
            { label: "Client type", value: TYPE_LABELS[company.type] || company.type },
            { label: "Industry", value: company.industry },
            {
              label: "Status",
              value: company.status,
              valueClassName: company.status === "Active" ? "text-success" : "text-ink-muted",
            },
            { label: "Contacts", value: String(contacts.length) },
            { label: "Opportunities", value: String(company._count?.opportunities ?? opportunities.length) },
            { label: "Projects", value: String(projects.length) },
          ]}
        />

        {duplicates.length > 0 && (
          <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-4">
            <h2 className="mb-2 text-[13px] font-semibold text-amber-900">
              Possible duplicate accounts
            </h2>
            <ul className="space-y-2">
              {duplicates.map((duplicate) => (
                <li
                  key={duplicate.id}
                  className="flex flex-wrap items-center justify-between gap-2 text-[12px]"
                >
                  <span className="text-amber-900">
                    <Link href={`/companies/${duplicate.id}`} className="font-semibold underline">
                      {duplicate.name}
                    </Link>
                    {duplicate.email ? ` · ${duplicate.email}` : ""} · matched on{" "}
                    {duplicate.reasons.join(", ")}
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

        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="overflow-hidden rounded-lg border border-line bg-white shadow-[0_1px_2px_rgba(17,24,39,0.03)] lg:col-span-2">
            <RecordTabs
              tabs={[
                { id: "details", label: "Details" },
                { id: "activity", label: "Activity & Tasks", count: company.activities?.length ?? 0 },
                { id: "documents", label: "Documents", count: documents.length },
                { id: "related", label: "Related", count: relatedCount },
                { id: "fields", label: "Custom Fields" },
              ]}
              activeTab={activeTab}
              onChange={setActiveTab}
            />

            <div className="p-4">
              {activeTab === "details" && (
                <dl className="grid grid-cols-1 gap-x-6 gap-y-3.5 text-[13px] sm:grid-cols-2">
                  <div>
                    <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                      Registered name
                    </dt>
                    <dd className="mt-0.5 font-medium text-ink">{company.registeredName || "—"}</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">TIN</dt>
                    <dd className="mt-0.5 font-medium text-ink tabular-nums">{company.tin || "—"}</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                      Parent company
                    </dt>
                    <dd className="mt-0.5 font-medium text-ink">
                      {company.parentCompany ? (
                        <Link
                          href={`/companies/${company.parentCompany.id}`}
                          className="inline-flex items-center gap-1 text-brand hover:underline"
                        >
                          <Building2 size={13} /> {company.parentCompany.name}
                        </Link>
                      ) : (
                        "—"
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                      Source
                    </dt>
                    <dd className="mt-0.5 font-medium text-ink">{company.source || "—"}</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                      Email
                    </dt>
                    <dd className="mt-0.5 flex items-center gap-2 font-medium text-ink">
                      <Mail size={14} className="shrink-0 text-ink-muted" />
                      <span className="truncate">{company.email || "—"}</span>
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                      Website
                    </dt>
                    <dd className="mt-0.5 font-medium text-ink">
                      {company.website ? (
                        <a
                          href={company.website}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-brand hover:underline"
                        >
                          {company.website} <ExternalLink size={12} />
                        </a>
                      ) : (
                        "—"
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                      Mobile
                    </dt>
                    <dd className="mt-0.5 font-medium text-ink tabular-nums">
                      {mobiles.length > 0 ? mobiles.join(", ") : "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                      Landline
                    </dt>
                    <dd className="mt-0.5 font-medium text-ink tabular-nums">
                      {landlines.length > 0 ? landlines.join(", ") : "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                      Address
                    </dt>
                    <dd className="mt-0.5 font-medium text-ink">
                      {addressParts.length > 0 ? addressParts.join(", ") : "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                      Created
                    </dt>
                    <dd className="mt-0.5 font-medium text-ink tabular-nums">{fmtDate(company.createdAt)}</dd>
                  </div>
                  {(company.childCompanies?.length ?? 0) > 0 && (
                    <div className="sm:col-span-2">
                      <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                        Child companies
                      </dt>
                      <dd className="mt-1 flex flex-wrap gap-2">
                        {(company.childCompanies ?? []).map((child) => (
                          <Link
                            key={child.id}
                            href={`/companies/${child.id}`}
                            className="rounded border border-line bg-canvas px-2 py-0.5 text-[12px] text-brand hover:underline"
                          >
                            {child.name}
                          </Link>
                        ))}
                      </dd>
                    </div>
                  )}
                  <div className="sm:col-span-2">
                    <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                      Notes
                    </dt>
                    <dd className="mt-1 whitespace-pre-wrap text-[13px] leading-relaxed text-ink">
                      {company.notes || "No notes yet."}
                    </dd>
                  </div>
                </dl>
              )}

              {activeTab === "activity" && (
                <ActivityFeed
                  companyId={company.id}
                  activities={company.activities}
                  onCreated={load}
                  emptyMessage="No activities logged for this company yet."
                />
              )}

              {activeTab === "documents" && (
                <DocumentsPanel
                  documents={documents}
                  filters={{ companyId: company.id }}
                  onChanged={load}
                  emptyMessage="No documents attached to this company yet."
                />
              )}

              {activeTab === "related" && (
                <div className="space-y-5">
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <section className="rounded-lg border border-line bg-canvas p-3">
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <h3 className="flex items-center gap-1.5 text-[12.5px] font-semibold text-ink">
                          <Users size={13} className="text-[#1e3a8a]" /> Contacts ({contacts.length})
                        </h3>
                        <Link
                          href={`/contacts?new=1&companyId=${encodeURIComponent(company.id)}`}
                          className="text-[11px] font-medium text-brand hover:underline"
                        >
                          + Add
                        </Link>
                      </div>
                      {contacts.length === 0 ? (
                        <p className="text-[12px] text-ink-muted">No contacts linked yet.</p>
                      ) : (
                        <ul className="space-y-1.5">
                          {contacts.slice(0, 8).map((contact) => (
                            <li key={contact.id} className="text-[12px]">
                              <Link
                                href={`/contacts/${contact.id}`}
                                className="font-medium text-brand hover:underline"
                              >
                                {contact.firstName} {contact.lastName || ""}
                              </Link>
                              <div className="text-ink-muted">
                                {[contact.position, contact.email || contact.mobile]
                                  .filter(Boolean)
                                  .join(" · ") || "—"}
                              </div>
                            </li>
                          ))}
                        </ul>
                      )}
                    </section>

                    <section className="rounded-lg border border-line bg-canvas p-3">
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <h3 className="flex items-center gap-1.5 text-[12.5px] font-semibold text-ink">
                          <Target size={13} className="text-[#1e3a8a]" /> Opportunities ({company._count?.opportunities ?? opportunities.length})
                        </h3>
                        <Link
                          href={`/opportunities?new=1&companyId=${encodeURIComponent(company.id)}`}
                          className="text-[11px] font-medium text-brand hover:underline"
                        >
                          + Add
                        </Link>
                      </div>
                      {opportunities.length === 0 ? (
                        <p className="text-[12px] text-ink-muted">No opportunities for this account yet.</p>
                      ) : (
                        <ul className="space-y-1.5">
                          {opportunities.slice(0, 8).map((opportunity) => (
                            <li key={opportunity.id} className="text-[12px]">
                              <Link
                                href={`/opportunities/${opportunity.id}`}
                                className="font-medium text-brand hover:underline"
                              >
                                {opportunityLabel(opportunity.type)} · {opportunity.status}
                              </Link>
                              <div className="text-ink-muted tabular-nums">
                                {fmtMoney(opportunity.estimatedValue)} · {opportunity.priority} priority
                              </div>
                            </li>
                          ))}
                        </ul>
                      )}
                    </section>

                    <section className="rounded-lg border border-line bg-canvas p-3">
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <h3 className="flex items-center gap-1.5 text-[12.5px] font-semibold text-ink">
                          <FolderKanban size={13} className="text-[#1e3a8a]" /> Projects ({projects.length})
                        </h3>
                        <Link
                          href={`/projects?new=1&companyId=${encodeURIComponent(company.id)}`}
                          className="text-[11px] font-medium text-brand hover:underline"
                        >
                          + Add
                        </Link>
                      </div>
                      {projects.length === 0 ? (
                        <p className="text-[12px] text-ink-muted">No projects for this account yet.</p>
                      ) : (
                        <ul className="space-y-1.5">
                          {projects.slice(0, 8).map((project) => (
                            <li key={project.id} className="text-[12px]">
                              <Link
                                href={`/projects/${project.id}`}
                                className="font-medium text-brand hover:underline"
                              >
                                {project.projectName || "Untitled project"}
                              </Link>
                              <div className="text-ink-muted">
                                {project.status}
                                {project.projectLocation ? ` · ${project.projectLocation}` : ""}
                              </div>
                            </li>
                          ))}
                        </ul>
                      )}
                    </section>

                    <section className="rounded-lg border border-line bg-canvas p-3">
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <h3 className="flex items-center gap-1.5 text-[12.5px] font-semibold text-ink">
                          <Inbox size={13} className="text-[#1e3a8a]" /> Leads ({company._count?.leads ?? leads.length})
                        </h3>
                        <Link
                          href={`/leads?new=1&companyId=${encodeURIComponent(company.id)}`}
                          className="text-[11px] font-medium text-brand hover:underline"
                        >
                          + Add
                        </Link>
                      </div>
                      {leads.length === 0 ? (
                        <p className="text-[12px] text-ink-muted">No leads recorded yet.</p>
                      ) : (
                        <ul className="space-y-1.5">
                          {leads.slice(0, 8).map((lead) => (
                            <li key={lead.id} className="text-[12px]">
                              <Link href={`/leads/${lead.id}`} className="font-medium text-brand hover:underline">
                                {lead.title || lead.contactName || lead.companyName || "Lead inquiry"}
                              </Link>
                              <div className="text-ink-muted">
                                {lead.status} · {lead.priority} priority
                              </div>
                            </li>
                          ))}
                        </ul>
                      )}
                    </section>
                  </div>

                  <section>
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <h3 className="flex items-center gap-1.5 text-[13px] font-semibold text-ink">
                        <FileText size={14} className="text-[#1e3a8a]" /> Quotations ({quotations.length})
                      </h3>
                      <Link
                        href={`/quotations?companyId=${encodeURIComponent(company.id)}`}
                        className="text-[12px] text-brand hover:underline"
                      >
                        View all
                      </Link>
                    </div>
                    {quotations.length === 0 ? (
                      <p className="text-[12px] text-ink-muted">No quotations created for this account yet.</p>
                    ) : (
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {quotations.slice(0, 6).map((quote) => (
                          <Link
                            key={quote.id}
                            href={`/quotations/${quote.id}`}
                            className="rounded-lg border border-line px-3 py-2 text-[12px] hover:bg-canvas"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-brand">{quote.quoteNumber}</span>
                              <Badge
                                color={
                                  quote.status === "ACCEPTED"
                                    ? "green"
                                    : quote.status === "ISSUED"
                                      ? "blue"
                                      : quote.status === "CANCELLED"
                                        ? "red"
                                        : "gray"
                                }
                              >
                                {quote.status}
                              </Badge>
                            </div>
                            <div className="mt-0.5 truncate font-medium text-ink">{quote.title}</div>
                            <div className="mt-0.5 text-[11px] text-ink-muted tabular-nums">
                              Rev {quote.currentRevisionNumber} · Valid until {fmtDate(quote.validUntil)}
                            </div>
                          </Link>
                        ))}
                      </div>
                    )}
                  </section>

                  <section className="border-t border-line pt-4">
                    <h3 className="mb-3 text-[13px] font-semibold text-ink">Account Relationships</h3>
                    <div className="rounded-lg border border-line bg-canvas p-3">
                      <div className="grid grid-cols-1 items-end gap-2 text-[12px] sm:grid-cols-[1fr_170px_1fr_auto]">
                        <FormField label="Related account">
                          <select
                            className="w-full"
                            value={relForm.toCompanyId}
                            onChange={(e) => setRelForm({ ...relForm, toCompanyId: e.target.value })}
                          >
                            <option value="">Select account…</option>
                            {companies
                              .filter((c) => c.id !== company.id)
                              .map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.name}
                                </option>
                              ))}
                          </select>
                        </FormField>
                        <FormField label="Role">
                          <select
                            className="w-full"
                            value={relForm.role}
                            onChange={(e) => setRelForm({ ...relForm, role: e.target.value })}
                          >
                            {ACCOUNT_RELATIONSHIP_ROLES.map((role) => (
                              <option key={role}>{role}</option>
                            ))}
                          </select>
                        </FormField>
                        <FormField label="Notes">
                          <input
                            className="w-full"
                            value={relForm.notes}
                            onChange={(e) => setRelForm({ ...relForm, notes: e.target.value })}
                          />
                        </FormField>
                        <Button variant="primary" size="sm" busy={relSaving} onClick={addRelationship}>
                          <Plus size={12} /> Add
                        </Button>
                      </div>
                      <ErrorBanner message={relError} />
                    </div>

                    {relationships.length === 0 ? (
                      <p className="mt-3 text-[12px] text-ink-muted">
                        No account relationships recorded yet.
                      </p>
                    ) : (
                      <div className="mt-3">
                        <Table columns={["Related account", "Role", "Notes", "Actions"]}>
                          {relationships.map((rel: AccountRelationship) => {
                            const fromThis = rel.fromCompanyId === company.id;
                            const related = fromThis ? rel.toCompany : rel.fromCompany;
                            const relatedId = fromThis ? rel.toCompanyId : rel.fromCompanyId;
                            return (
                              <tr key={rel.id}>
                                <td className="font-medium">
                                  <Link
                                    href={`/companies/${relatedId}`}
                                    className="text-brand hover:underline"
                                  >
                                    {related?.name || "View account"}
                                  </Link>
                                </td>
                                <td className="whitespace-nowrap">{rel.role}</td>
                                <td>{rel.notes || "—"}</td>
                                <td className="whitespace-nowrap">
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className="text-danger"
                                    onClick={() => removeRelationship(rel.id)}
                                  >
                                    <Trash2 size={12} /> Remove
                                  </Button>
                                </td>
                              </tr>
                            );
                          })}
                        </Table>
                      </div>
                    )}
                  </section>
                </div>
              )}

              {activeTab === "fields" && (
                <CustomFieldsPanel entity="company" recordId={company.id} />
              )}
            </div>
          </div>

          <aside className="space-y-4">
            <section className="rounded-lg border border-line bg-white p-4 shadow-[0_1px_2px_rgba(17,24,39,0.03)]">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-1.5 text-[13px] font-semibold text-ink">
                  <BadgeCheck size={15} className="text-[#1e3a8a]" /> Accreditations
                  <span className="rounded-full bg-canvas px-1.5 py-0.5 text-[11px] font-semibold text-ink-muted tabular-nums">
                    {accreditations.length}
                  </span>
                </h2>
                <div className="flex items-center gap-2 text-[12px]">
                  <Link
                    href={`/accreditations?new=1&companyId=${encodeURIComponent(company.id)}`}
                    className="text-brand hover:underline"
                  >
                    + Add
                  </Link>
                  <Link
                    href={`/accreditations?companyId=${encodeURIComponent(company.id)}`}
                    className="text-brand hover:underline"
                  >
                    View all
                  </Link>
                </div>
              </div>
              {accreditations.length === 0 ? (
                <p className="text-[12px] text-ink-muted">
                  No accreditations recorded for this account yet.
                </p>
              ) : (
                <ul className="space-y-2">
                  {accreditations.slice(0, 5).map((accreditation) => (
                    <li
                      key={accreditation.id}
                      className="rounded-lg border border-line p-2.5 transition-colors hover:bg-canvas"
                    >
                      <Link href={`/accreditations/${accreditation.id}`} className="block no-underline">
                        <div className="flex items-center justify-between gap-2">
                          <Badge color={accreditationColor(accreditation.status)}>
                            {ACCREDITATION_STATUS_LABELS[accreditation.status] || accreditation.status}
                          </Badge>
                          <span className="text-[11px] text-ink-muted tabular-nums">
                            {fmtDate(accreditation.updatedAt)}
                          </span>
                        </div>
                        <div className="mt-1.5 text-[12px] text-ink-muted tabular-nums">
                          {accreditation.submittedAt
                            ? `Submitted ${fmtDate(accreditation.submittedAt)}`
                            : "Not submitted"}
                          {accreditation.decisionAt
                            ? ` · Decided ${fmtDate(accreditation.decisionAt)}`
                            : ""}
                        </div>
                        {accreditation.notes && (
                          <p className="mt-1 line-clamp-2 text-[12px] text-ink">
                            {accreditation.notes}
                          </p>
                        )}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="rounded-lg border border-line bg-white p-4 shadow-[0_1px_2px_rgba(17,24,39,0.03)]">
              <div className="mb-2 flex items-center justify-between">
                <h2 className="flex items-center gap-1.5 text-[13px] font-semibold text-ink">
                  <Target size={14} className="text-[#1e3a8a]" /> Quick Summary
                </h2>
              </div>
              <div className="space-y-2 text-[12px]">
                <div className="flex items-center justify-between">
                  <span className="text-ink-muted">Contacts</span>
                  <span className="font-semibold text-ink tabular-nums">{contacts.length}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-ink-muted">Opportunities</span>
                  <span className="font-semibold text-ink tabular-nums">{company._count?.opportunities ?? opportunities.length}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-ink-muted">Quotations</span>
                  <span className="font-semibold text-ink tabular-nums">{quotations.length}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-ink-muted">Projects</span>
                  <span className="font-semibold text-ink tabular-nums">{projects.length}</span>
                </div>
              </div>
            </section>
          </aside>
        </div>
      </div>

      <Drawer
        open={editOpen}
        title="Edit Company"
        onClose={() => setEditOpen(false)}
        width={600}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setEditOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="company-detail-edit-form" variant="primary" busy={saving}>
              Save changes
            </Button>
          </div>
        }
      >
        <form id="company-detail-edit-form" onSubmit={saveEdit}>
          <ErrorBanner message={editError} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="Company Name" required>
              <input
                required
                className="w-full"
                value={editForm.name}
                onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
              />
            </FormField>
            <FormField label="Client Type">
              <select
                className="w-full"
                value={editForm.type}
                onChange={(e) => setEditForm({ ...editForm, type: e.target.value })}
              >
                {COMPANY_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {TYPE_LABELS[t] || t}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Registered Name">
              <input
                className="w-full"
                value={editForm.registeredName}
                onChange={(e) => setEditForm({ ...editForm, registeredName: e.target.value })}
              />
            </FormField>
            <FormField label="TIN">
              <input
                className="w-full"
                value={editForm.tin}
                onChange={(e) => setEditForm({ ...editForm, tin: e.target.value })}
              />
            </FormField>
            <FormField label="Parent Company">
              <select
                className="w-full"
                value={editForm.parentCompanyId}
                onChange={(e) => setEditForm({ ...editForm, parentCompanyId: e.target.value })}
              >
                <option value="">None</option>
                {companies
                  .filter((c) => c.id !== company.id)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </select>
            </FormField>
            <FormField label="Industry">
              <select
                className="w-full"
                value={editForm.industry}
                onChange={(e) => setEditForm({ ...editForm, industry: e.target.value })}
              >
                {industryOptions.map((industry) => (
                  <option key={industry}>{industry}</option>
                ))}
              </select>
            </FormField>
            <FormField label="Email">
              <input
                type="email"
                className="w-full"
                value={editForm.email}
                onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
              />
            </FormField>
            <FormField label="Website">
              <input
                className="w-full"
                value={editForm.website}
                onChange={(e) => setEditForm({ ...editForm, website: e.target.value })}
              />
            </FormField>
            <FormField label="Status">
              <select
                className="w-full"
                value={editForm.status}
                onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}
              >
                {statusOptions.map((status) => (
                  <option key={status}>{status}</option>
                ))}
              </select>
            </FormField>
            <FormField label="Source">
              <input
                className="w-full"
                value={editForm.source}
                onChange={(e) => setEditForm({ ...editForm, source: e.target.value })}
              />
            </FormField>
            <FormField label="Address" span={2}>
              <input
                className="w-full"
                value={editForm.address}
                onChange={(e) => setEditForm({ ...editForm, address: e.target.value })}
              />
            </FormField>
            <FormField label="Barangay">
              <input
                className="w-full"
                value={editForm.barangay}
                onChange={(e) => setEditForm({ ...editForm, barangay: e.target.value })}
              />
            </FormField>
            <FormField label="City">
              <input
                className="w-full"
                value={editForm.city}
                onChange={(e) => setEditForm({ ...editForm, city: e.target.value })}
              />
            </FormField>
            <FormField label="Province">
              <input
                className="w-full"
                value={editForm.province}
                onChange={(e) => setEditForm({ ...editForm, province: e.target.value })}
              />
            </FormField>
            <div />
            <FormField label="Mobile 1">
              <input
                className="w-full"
                value={editForm.mobile1}
                onChange={(e) => setEditForm({ ...editForm, mobile1: e.target.value })}
              />
            </FormField>
            <FormField label="Mobile 2">
              <input
                className="w-full"
                value={editForm.mobile2}
                onChange={(e) => setEditForm({ ...editForm, mobile2: e.target.value })}
              />
            </FormField>
            <FormField label="Mobile 3">
              <input
                className="w-full"
                value={editForm.mobile3}
                onChange={(e) => setEditForm({ ...editForm, mobile3: e.target.value })}
              />
            </FormField>
            <FormField label="Landline 1">
              <input
                className="w-full"
                value={editForm.landline1}
                onChange={(e) => setEditForm({ ...editForm, landline1: e.target.value })}
              />
            </FormField>
            <FormField label="Landline 2">
              <input
                className="w-full"
                value={editForm.landline2}
                onChange={(e) => setEditForm({ ...editForm, landline2: e.target.value })}
              />
            </FormField>
            <FormField label="Landline 3">
              <input
                className="w-full"
                value={editForm.landline3}
                onChange={(e) => setEditForm({ ...editForm, landline3: e.target.value })}
              />
            </FormField>
            <FormField label="Notes" span={2}>
              <textarea
                rows={2}
                className="w-full"
                value={editForm.notes}
                onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
              />
            </FormField>
          </div>
        </form>
      </Drawer>

      <ConfirmDialog
        open={deleteOpen}
        title="Delete company"
        message={`Delete "${company.name}"? Contacts, leads, opportunities, accreditations and projects linked to it will also be removed. This cannot be undone.`}
        busy={saving}
        onCancel={() => setDeleteOpen(false)}
        onConfirm={deleteCompany}
      />

      <ConfirmDialog
        open={mergeTarget !== null}
        title="Merge duplicate account"
        message={`Merge "${mergeTarget?.name}" into "${company.name}"? Its contacts, opportunities, leads, activities, documents and relationships will move here, then the duplicate will be archived.`}
        confirmLabel="Merge"
        onCancel={() => setMergeTarget(null)}
        onConfirm={mergeDuplicate}
      />
    </div>
  );
}
