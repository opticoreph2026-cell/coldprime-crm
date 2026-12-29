"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import {
  Building2,
  Mail,
  Pencil,
  Phone,
  RefreshCw,
  Target,
  Trash2,
  User,
} from "lucide-react";
import { toast } from "sonner";
import {
  DISQUALIFICATION_REASONS,
  LEAD_SOURCES,
  LEAD_TYPES,
  LEAD_TYPE_LABELS,
  type StatusSemantic,
} from "@/lib/enums";
import { notifyCrmMutation, useCrmSync } from "@/lib/crm-sync";
import type { CompanyOption, Lead } from "@/lib/types";
import { HighlightsPanel } from "@/components/crm/highlights-panel";
import { ActivityFeed } from "@/components/crm/activity-feed";
import { RecordHeader } from "@/components/crm/record-header";
import { RecordPath } from "@/components/crm/record-path";
import { RecordTabs } from "@/components/crm/record-tabs";
import { CustomFieldsPanel } from "@/components/crm/custom-fields-panel";
import {
  Badge,
  Button,
  ConfirmDialog,
  Drawer,
  ErrorBanner,
  FormField,
  LoadingState,
  Modal,
  MoneyInput,
} from "@/components/ui";

type StatusDefinitionRow = {
  id: string;
  name: string;
  semantic: StatusSemantic | null;
  probability: number | null;
  sortOrder: number;
};

const PRIORITIES = ["Low", "Medium", "High"];

const fmtDate = (value?: string | null) =>
  value
    ? new Date(value).toLocaleDateString("en-PH", {
        year: "numeric",
        month: "short",
        day: "numeric",
      })
    : "—";

function statusColor(semantic?: string | null): "green" | "red" | "yellow" | "blue" | "gray" {
  if (semantic === "converted" || semantic === "won") return "green";
  if (semantic === "disqualified" || semantic === "lost") return "red";
  if (semantic === "nurture") return "yellow";
  if (semantic === "open") return "blue";
  return "gray";
}

export default function LeadDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { data: session } = useSession();
  const currentUserId = session?.user?.id || "";
  const [lead, setLead] = useState<Lead | null>(null);
  const [companies, setCompanies] = useState<CompanyOption[]>([]);
  const [assignableUsers, setAssignableUsers] = useState<{ id: string; name: string; role: string }[]>([]);
  const [statusDefs, setStatusDefs] = useState<StatusDefinitionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [activeTab, setActiveTab] = useState("details");

  const [editOpen, setEditOpen] = useState(false);
  const [editError, setEditError] = useState("");
  const [editForm, setEditForm] = useState({
    title: "",
    companyId: "",
    companyName: "",
    contactName: "",
    email: "",
    phone: "",
    source: "",
    type: "PROJECT_BID",
    status: "",
    priority: "Medium",
    assignedTo: "",
    disqualificationReason: "",
    disqualificationNotes: "",
    notes: "",
  });

  const [convertOpen, setConvertOpen] = useState(false);
  const [convertError, setConvertError] = useState("");
  const [duplicates, setDuplicates] = useState<{ id: string; name: string; reasons: string[] }[]>([]);
  const [convertForm, setConvertForm] = useState({
    companyId: "",
    companyName: "",
    contactName: "",
    email: "",
    phone: "",
    title: "",
    confirmDuplicate: false,
    opportunityType: "PROJECT_BID",
    opportunityOwnerId: "",
    estimatedValue: "",
    nextFollowUp: "",
  });

  const load = useCallback(async () => {
    try {
      setError("");
      const res = await fetch(`/api/leads/${id}`);
      if (!res.ok) {
        setError("Lead not found");
        return;
      }
      setLead((await res.json()) as Lead);
    } catch {
      setError("Failed to load lead");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    fetch("/api/status-definitions?type=lead")
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => {
        if (Array.isArray(d)) setStatusDefs(d);
      })
      .catch(() => {});
    fetch("/api/companies?limit=999")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setCompanies((d?.data || []).map((c: CompanyOption) => ({ id: c.id, name: c.name }))))
      .catch(() => {});
    fetch("/api/users/assignable")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setAssignableUsers(Array.isArray(d?.data) ? d.data : []))
      .catch(() => {});
  }, []);

  useCrmSync(["lead", "opportunity", "activity", "company", "status", "notification"], load);

  const stageNames = useMemo(() => statusDefs.map((s) => s.name), [statusDefs]);
  const editStatusSemantic = useMemo(
    () => statusDefs.find((s) => s.name === editForm.status)?.semantic ?? null,
    [statusDefs, editForm.status]
  );

  const isConverted = Boolean(lead?.convertedAt || lead?.convertedOpportunityId);

  const openEdit = (overrideStatus?: string) => {
    if (!lead || isConverted) return;
    setEditError("");
    setEditForm({
      title: lead.title || "",
      companyId: lead.company?.id || "",
      companyName: lead.companyName || "",
      contactName: lead.contactName || "",
      email: lead.email || "",
      phone: lead.phone || "",
      source: lead.source || "",
      type: lead.type,
      status: overrideStatus || lead.status,
      priority: lead.priority || "Medium",
      assignedTo: lead.assignedTo || "",
      disqualificationReason: lead.disqualificationReason || "",
      disqualificationNotes: lead.disqualificationNotes || "",
      notes: lead.notes || "",
    });
    setEditOpen(true);
  };

  const advanceStage = async (nextStatus: string) => {
    if (!lead || isConverted || nextStatus === lead.status || saving) return;
    const sem = statusDefs.find((s) => s.name === nextStatus)?.semantic;
    if (sem === "disqualified") {
      openEdit(nextStatus);
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`/api/leads/${lead.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: nextStatus,
          ...(lead.version !== undefined ? { version: lead.version } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || "Failed to update lead status");
        if (res.status === 409) await load();
        return;
      }
      toast.success(`Lead moved to ${nextStatus}`);
      notifyCrmMutation(["lead", "dashboard", "notification"]);
      await load();
    } finally {
      setSaving(false);
    }
  };

  const saveEdit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!lead) return;
    setSaving(true);
    setEditError("");
    try {
      const res = await fetch(`/api/leads/${lead.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...editForm,
          companyId: editForm.companyId || null,
          ...(lead.version !== undefined ? { version: lead.version } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const firstField = data.fields ? Object.values(data.fields)[0] : null;
        setEditError(String(firstField || data.error || "Failed to update lead"));
        if (res.status === 409) await load();
        return;
      }
      toast.success("Lead updated");
      notifyCrmMutation(["lead", "dashboard", "notification"]);
      setEditOpen(false);
      await load();
    } finally {
      setSaving(false);
    }
  };

  const openConvert = () => {
    if (!lead || isConverted) return;
    setConvertError("");
    setDuplicates([]);
    setConvertForm({
      companyId: lead.company?.id || lead.companyId || "",
      companyName: lead.company?.name || lead.companyName || lead.title || "",
      contactName: lead.contactName || "",
      email: lead.email || "",
      phone: lead.phone || "",
      title: lead.title || "",
      confirmDuplicate: false,
      opportunityType: lead.type,
      opportunityOwnerId: currentUserId || "",
      estimatedValue: "",
      nextFollowUp: "",
    });
    setConvertOpen(true);
  };

  const submitConvert = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!lead) return;
    setSaving(true);
    setConvertError("");
    setDuplicates([]);
    try {
      const assignedOwner = assignableUsers.find((u) => u.id === convertForm.opportunityOwnerId);
      const res = await fetch(`/api/leads/${lead.id}/convert`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyId: convertForm.companyId || null,
          companyName: convertForm.companyName || null,
          contactName: convertForm.contactName || null,
          email: convertForm.email || null,
          phone: convertForm.phone || null,
          title: convertForm.title || null,
          confirmDuplicate: convertForm.confirmDuplicate,
          opportunity: {
            type: convertForm.opportunityType,
            ownerId: convertForm.opportunityOwnerId || null,
            assignedTo: assignedOwner?.name || null,
            estimatedValue: convertForm.estimatedValue || null,
            nextFollowUp: convertForm.nextFollowUp || null,
          },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 409 && data.code === "DUPLICATE_ACCOUNT") {
          setDuplicates(Array.isArray(data.duplicates) ? data.duplicates : []);
          setConvertError(data.error || "Possible duplicate account found.");
        } else {
          setConvertError(data.error || "Failed to convert lead");
        }
        return;
      }
      toast.success(`Lead converted to opportunity for ${data.company?.name || "account"}`);
      notifyCrmMutation(["lead", "company", "contact", "opportunity", "activity", "dashboard", "notification"]);
      setConvertOpen(false);
      if (data.opportunity?.id) {
        router.push(`/opportunities/${data.opportunity.id}`);
      } else {
        await load();
      }
    } finally {
      setSaving(false);
    }
  };

  const deleteLead = async () => {
    if (!lead) return;
    setDeleteOpen(false);
    const res = await fetch(`/api/leads/${lead.id}`, { method: "DELETE" });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      toast.error(data.error || "Failed to delete lead");
      return;
    }
    toast.success("Lead deleted");
    notifyCrmMutation(["lead", "dashboard"]);
    router.push("/leads");
  };

  if (loading) {
    return (
      <div className="page page-center">
        <LoadingState message="Loading lead…" />
      </div>
    );
  }

  if (error || !lead) {
    return (
      <div className="page page-center">
        <ErrorBanner message={error || "Lead not found"}>
          <Link href="/leads" className="btn btn-secondary btn-sm">
            Back to Leads
          </Link>
        </ErrorBanner>
      </div>
    );
  }

  const title = lead.title || lead.contactName || lead.companyName || "Lead";
  const typeLabel = LEAD_TYPE_LABELS[lead.type] || lead.type;
  const companyName = lead.company?.name || lead.companyName || "—";
  const contactName = lead.contact
    ? `${lead.contact.firstName} ${lead.contact.lastName || ""}`.trim()
    : lead.contactName || "—";

  return (
    <div className="page !pt-0">
      <RecordHeader
        backHref="/leads"
        backLabel="Leads"
        title={title}
        subtitle={`${typeLabel}`}
        statusBadge={<Badge color={statusColor(lead.semantic)}>{lead.status}</Badge>}
        primaryAction={
          !isConverted ? (
            <Button variant="primary" size="sm" onClick={openConvert}>
              <RefreshCw size={13} /> Convert to Opportunity
            </Button>
          ) : lead.convertedOpportunityId ? (
            <Link href={`/opportunities/${lead.convertedOpportunityId}`} className="btn btn-primary btn-sm">
              <Target size={13} /> Open Opportunity
            </Link>
          ) : undefined
        }
        secondaryActions={
          <>
            {!isConverted && (
              <Button variant="secondary" size="sm" onClick={() => openEdit()}>
                <Pencil size={13} /> Edit
              </Button>
            )}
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
            { label: "Type", value: typeLabel },
            {
              label: "Status",
              value: lead.status,
              valueClassName:
                lead.semantic === "converted" || lead.semantic === "disqualified"
                  ? lead.semantic === "disqualified"
                    ? "text-danger"
                    : "text-success"
                  : "text-ink",
            },
            { label: "Priority", value: lead.priority },
            { label: "Assigned To", value: lead.assignedTo || "Unassigned" },
            { label: "Date Added", value: fmtDate(lead.dateAdded) },
          ]}
        />

        {stageNames.length > 0 && (
          <div className="mt-3">
            <RecordPath
              title="Lead stage"
              stages={stageNames.map((name) => ({ key: name, label: name }))}
              currentStageKey={lead.status}
              terminalBadge={
                isConverted
                  ? { label: "Converted", color: "green" }
                  : lead.semantic === "disqualified"
                    ? { label: lead.status, color: "red" }
                    : null
              }
              onStageClick={!isConverted && !saving ? (stageKey) => void advanceStage(stageKey) : undefined}
            />
          </div>
        )}

        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="overflow-hidden rounded-lg border border-line bg-white shadow-[0_1px_2px_rgba(17,24,39,0.03)] lg:col-span-2">
            <RecordTabs
              tabs={[
                { id: "details", label: "Details" },
                { id: "activity", label: "Activity & Tasks", count: lead.activities?.length ?? 0 },
                { id: "fields", label: "Custom Fields" },
              ]}
              activeTab={activeTab}
              onChange={setActiveTab}
            />

            <div className="p-4">
              {activeTab === "details" && (
                <dl className="grid grid-cols-1 gap-x-6 gap-y-3.5 text-[13px] sm:grid-cols-2">
                  <div>
                    <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">Company</dt>
                    <dd className="mt-0.5 flex items-center gap-2 font-medium text-ink">
                      <Building2 size={14} className="shrink-0 text-ink-muted" />
                      {lead.company ? (
                        <Link href={`/companies/${lead.company.id}`} className="text-brand hover:underline">
                          {lead.company.name}
                        </Link>
                      ) : (
                        <span>{companyName}</span>
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">Contact</dt>
                    <dd className="mt-0.5 flex items-center gap-2 font-medium text-ink">
                      <User size={14} className="shrink-0 text-ink-muted" />
                      {lead.contact ? (
                        <Link href={`/contacts/${lead.contact.id}`} className="text-brand hover:underline">
                          {contactName}
                        </Link>
                      ) : (
                        <span>{contactName}</span>
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">Email</dt>
                    <dd className="mt-0.5 flex items-center gap-2 font-medium text-ink">
                      <Mail size={14} className="shrink-0 text-ink-muted" />
                      <span className="truncate">
                        {lead.email || lead.contact?.email || lead.company?.email || "—"}
                      </span>
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">Phone</dt>
                    <dd className="mt-0.5 flex items-center gap-2 font-medium text-ink tabular-nums">
                      <Phone size={14} className="shrink-0 text-ink-muted" />
                      <span>
                        {lead.phone || lead.contact?.mobile || lead.company?.mobile1 || "—"}
                      </span>
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">Source</dt>
                    <dd className="mt-0.5 font-medium text-ink">{lead.source || "—"}</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">Assigned to</dt>
                    <dd className="mt-0.5 font-medium text-ink">{lead.assignedTo || "—"}</dd>
                  </div>
                  {lead.probability !== undefined && lead.probability !== null && (
                    <div>
                      <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">Probability</dt>
                      <dd className="mt-0.5 font-medium text-ink tabular-nums">{lead.probability}%</dd>
                    </div>
                  )}
                  {lead.disqualificationReason && (
                    <div>
                      <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">Disqualification reason</dt>
                      <dd className="mt-0.5 font-medium text-ink">{lead.disqualificationReason}</dd>
                    </div>
                  )}
                  {lead.disqualificationNotes && (
                    <div className="sm:col-span-2">
                      <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">Disqualification notes</dt>
                      <dd className="mt-1 whitespace-pre-wrap text-[13px] text-ink">{lead.disqualificationNotes}</dd>
                    </div>
                  )}
                  <div className="sm:col-span-2">
                    <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">Notes</dt>
                    <dd className="mt-1 whitespace-pre-wrap text-[13px] leading-relaxed text-ink">
                      {lead.notes || "No notes yet."}
                    </dd>
                  </div>
                </dl>
              )}

              {activeTab === "activity" && (
                <ActivityFeed
                  leadId={lead.id}
                  companyId={lead.company?.id || undefined}
                  activities={lead.activities ?? []}
                  onCreated={load}
                  emptyMessage="No activities logged for this lead yet."
                />
              )}

              {activeTab === "fields" && (
                <CustomFieldsPanel entity="lead" recordId={lead.id} />
              )}
            </div>
          </div>

          <aside className="space-y-4">
            <section className="rounded-lg border border-line bg-white p-4 shadow-[0_1px_2px_rgba(17,24,39,0.03)]">
              <h2 className="mb-3 flex items-center gap-1.5 text-[13px] font-semibold text-ink">
                <Target size={14} className="text-[#1e3a8a]" /> Conversion
              </h2>
              <dl className="space-y-3 text-[13px]">
                <div>
                  <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">Status</dt>
                  <dd className="mt-0.5 font-medium text-ink">
                    {isConverted ? "Converted (Locked for provenance)" : "Not converted"}
                  </dd>
                </div>
                {lead.convertedAt && (
                  <div>
                    <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">Converted on</dt>
                    <dd className="mt-0.5 font-medium text-ink tabular-nums">{fmtDate(lead.convertedAt)}</dd>
                  </div>
                )}
                {lead.convertedOpportunityId && (
                  <div>
                    <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">Opportunity</dt>
                    <dd className="mt-0.5">
                      <Link
                        href={`/opportunities/${lead.convertedOpportunityId}`}
                        className="font-medium text-brand hover:underline"
                      >
                        {lead.convertedOpportunity
                          ? `${LEAD_TYPE_LABELS[lead.convertedOpportunity.type] || lead.convertedOpportunity.type} · ${lead.convertedOpportunity.status}`
                          : "View opportunity"}
                      </Link>
                    </dd>
                  </div>
                )}
                {lead.convertedCompanyId && (
                  <div>
                    <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">Converted account</dt>
                    <dd className="mt-0.5">
                      <Link href={`/companies/${lead.convertedCompanyId}`} className="font-medium text-brand hover:underline">
                        View company
                      </Link>
                    </dd>
                  </div>
                )}
                {lead.convertedContactId && (
                  <div>
                    <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">Converted contact</dt>
                    <dd className="mt-0.5">
                      <Link href={`/contacts/${lead.convertedContactId}`} className="font-medium text-brand hover:underline">
                        View contact
                      </Link>
                    </dd>
                  </div>
                )}
              </dl>
            </section>
          </aside>
        </div>
      </div>

      <Drawer
        open={editOpen}
        title="Edit Lead"
        onClose={() => setEditOpen(false)}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setEditOpen(false)}>Cancel</Button>
            <Button type="submit" form="lead-edit-form" variant="primary" busy={saving}>Save changes</Button>
          </div>
        }
      >
        <form id="lead-edit-form" onSubmit={saveEdit}>
          <ErrorBanner message={editError} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="Title / Inquiry" span={2}>
              <input className="w-full" value={editForm.title} onChange={(e) => setEditForm({ ...editForm, title: e.target.value })} />
            </FormField>
            <FormField label="Link Existing Account">
              <select className="w-full" value={editForm.companyId} onChange={(e) => setEditForm({ ...editForm, companyId: e.target.value })}>
                <option value="">No account yet</option>
                {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </FormField>
            <FormField label="Company Name (if no account)">
              <input className="w-full" value={editForm.companyName} onChange={(e) => setEditForm({ ...editForm, companyName: e.target.value })} />
            </FormField>
            <FormField label="Contact Name">
              <input className="w-full" value={editForm.contactName} onChange={(e) => setEditForm({ ...editForm, contactName: e.target.value })} />
            </FormField>
            <FormField label="Email">
              <input type="email" className="w-full" value={editForm.email} onChange={(e) => setEditForm({ ...editForm, email: e.target.value })} />
            </FormField>
            <FormField label="Phone">
              <input className="w-full" value={editForm.phone} onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })} />
            </FormField>
            <FormField label="Source">
              <select className="w-full" value={editForm.source} onChange={(e) => setEditForm({ ...editForm, source: e.target.value })}>
                <option value="">Select source…</option>
                {LEAD_SOURCES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </FormField>
            <FormField label="Type">
              <select className="w-full" value={editForm.type} onChange={(e) => setEditForm({ ...editForm, type: e.target.value })}>
                {LEAD_TYPES.map((t) => <option key={t} value={t}>{LEAD_TYPE_LABELS[t] || t}</option>)}
              </select>
            </FormField>
            <FormField label="Status">
              <select className="w-full" value={editForm.status} onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}>
                {statusDefs
                  .filter((d) => d.name === editForm.status || d.semantic !== "converted")
                  .map((d) => <option key={d.id} value={d.name}>{d.name}</option>)}
              </select>
            </FormField>
            {editStatusSemantic === "disqualified" && (
              <>
                <FormField label="Disqualification Reason" required>
                  <select required className="w-full" value={editForm.disqualificationReason} onChange={(e) => setEditForm({ ...editForm, disqualificationReason: e.target.value })}>
                    <option value="">Select reason…</option>
                    {DISQUALIFICATION_REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
                  </select>
                </FormField>
                <FormField label="Disqualification Notes" span={2}>
                  <textarea rows={2} className="w-full" value={editForm.disqualificationNotes} onChange={(e) => setEditForm({ ...editForm, disqualificationNotes: e.target.value })} />
                </FormField>
              </>
            )}
            <FormField label="Priority">
              <select className="w-full" value={editForm.priority} onChange={(e) => setEditForm({ ...editForm, priority: e.target.value })}>
                {PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </FormField>
            <FormField label="Assigned To">
              <select className="w-full" value={editForm.assignedTo} onChange={(e) => setEditForm({ ...editForm, assignedTo: e.target.value })}>
                <option value="">Unassigned</option>
                {assignableUsers.map((u) => <option key={u.id} value={u.name}>{u.name}</option>)}
                {editForm.assignedTo && !assignableUsers.some((u) => u.name === editForm.assignedTo) && (
                  <option value={editForm.assignedTo}>{editForm.assignedTo}</option>
                )}
              </select>
            </FormField>
            <FormField label="Notes" span={2}>
              <textarea rows={3} className="w-full" value={editForm.notes} onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })} />
            </FormField>
          </div>
        </form>
      </Drawer>

      <Modal open={convertOpen} title="Convert Lead to Opportunity" onClose={() => setConvertOpen(false)}>
        <form onSubmit={submitConvert}>
          <ErrorBanner message={convertError} />
          <p className="mb-3 text-[12px] text-ink-muted">
            Conversion creates the account, contact, and opportunity together.
          </p>
          {duplicates.length > 0 && (
            <div className="mb-3 rounded-md border border-amber-200 bg-amber-50 p-3 text-[12px]">
              <p className="mb-2 font-semibold text-amber-900">Possible duplicate accounts</p>
              <ul className="space-y-1">
                {duplicates.map((dup) => (
                  <li key={dup.id} className="flex flex-wrap items-center justify-between gap-2">
                    <span>{dup.name} ({dup.reasons.join(", ")})</span>
                    <Button type="button" variant="secondary" size="sm" onClick={() => setConvertForm((c) => ({ ...c, companyId: dup.id, confirmDuplicate: false }))}>
                      Use this account
                    </Button>
                  </li>
                ))}
              </ul>
              <label className="mt-2 flex items-center gap-2 text-amber-900">
                <input type="checkbox" checked={convertForm.confirmDuplicate} onChange={(e) => setConvertForm({ ...convertForm, confirmDuplicate: e.target.checked, companyId: "" })} />
                Create a new account anyway
              </label>
            </div>
          )}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="Account">
              <select className="w-full" value={convertForm.companyId} onChange={(e) => setConvertForm({ ...convertForm, companyId: e.target.value, confirmDuplicate: false })}>
                <option value="">Create new account</option>
                {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </FormField>
            <FormField label="Company Name">
              <input className="w-full" value={convertForm.companyName} disabled={Boolean(convertForm.companyId)} onChange={(e) => setConvertForm({ ...convertForm, companyName: e.target.value })} />
            </FormField>
            <FormField label="Contact Name">
              <input className="w-full" value={convertForm.contactName} onChange={(e) => setConvertForm({ ...convertForm, contactName: e.target.value })} />
            </FormField>
            <FormField label="Email">
              <input type="email" className="w-full" value={convertForm.email} onChange={(e) => setConvertForm({ ...convertForm, email: e.target.value })} />
            </FormField>
            <FormField label="Phone">
              <input className="w-full" value={convertForm.phone} onChange={(e) => setConvertForm({ ...convertForm, phone: e.target.value })} />
            </FormField>
            <FormField label="Opportunity Type">
              <select className="w-full" value={convertForm.opportunityType} onChange={(e) => setConvertForm({ ...convertForm, opportunityType: e.target.value })}>
                {LEAD_TYPES.map((t) => <option key={t} value={t}>{LEAD_TYPE_LABELS[t] || t}</option>)}
              </select>
            </FormField>
            <FormField label="Estimated Value (PHP)">
              <MoneyInput prefix={null} value={convertForm.estimatedValue} onChange={(v) => setConvertForm({ ...convertForm, estimatedValue: v })} />
            </FormField>
            <FormField label="Next Follow-Up">
              <input type="date" className="w-full" value={convertForm.nextFollowUp} onChange={(e) => setConvertForm({ ...convertForm, nextFollowUp: e.target.value })} />
            </FormField>
            <FormField label="Opportunity Owner" span={2}>
              <select className="w-full" value={convertForm.opportunityOwnerId} onChange={(e) => setConvertForm({ ...convertForm, opportunityOwnerId: e.target.value })}>
                <option value="">Assign later</option>
                {assignableUsers.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              </select>
            </FormField>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setConvertOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary" busy={saving}><RefreshCw size={13} /> Convert</Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={deleteOpen}
        title="Delete lead"
        message={`Delete "${title}"? This cannot be undone.`}
        onCancel={() => setDeleteOpen(false)}
        onConfirm={deleteLead}
      />
    </div>
  );
}
