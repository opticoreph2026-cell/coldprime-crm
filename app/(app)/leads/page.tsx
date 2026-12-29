"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { Pencil, Plus, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { notifyCrmMutation, useCrmSync } from "@/lib/crm-sync";
import { exportRowsToCsv, type SavedListView } from "@/lib/list-view";
import { ListView } from "@/components/crm/list-view";
import {
  DISQUALIFICATION_REASONS,
  LEAD_SOURCES,
  LEAD_TYPES,
  LEAD_TYPE_LABELS,
  STATUS_SEMANTIC_LABELS,
  type StatusSemantic,
} from "@/lib/enums";
import type { CompanyOption, Lead } from "@/lib/types";
import {
  Badge,
  Button,
  CollapsibleSection,
  ConfirmDialog,
  Drawer,
  ErrorBanner,
  FormField,
  Modal,
  MoneyInput,
  PageHeader,
  Pagination,
  SearchInput,
} from "@/components/ui";

const LEAD_BUILT_IN_VIEWS: SavedListView[] = [
  { id: "all", name: "All Leads", filters: {}, viewMode: "table" },
  { id: "board", name: "Inquiry Board", filters: {}, viewMode: "kanban" },
  { id: "unconverted", name: "Not Converted", filters: { convertedFilter: "false" } },
];

type StatusDefinitionRow = {
  id: string;
  name: string;
  semantic: StatusSemantic | null;
  probability: number | null;
  sortOrder: number;
};

const PRIORITIES = ["Low", "Medium", "High"];
const TYPE_LABELS = LEAD_TYPE_LABELS;

const emptyForm = {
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
};

const emptyConvert = {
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
};

const fmtDate = (value?: string | null) =>
  value ? new Date(value).toLocaleDateString("en-PH") : "—";

export default function LeadsPage() {
  const router = useRouter();
  const { data: session } = useSession();
  const currentUserId = session?.user?.id || "";
  const [leads, setLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [companies, setCompanies] = useState<CompanyOption[]>([]);
  const [assignableUsers, setAssignableUsers] = useState<{ id: string; name: string; role: string }[]>([]);
  const [statusDefs, setStatusDefs] = useState<StatusDefinitionRow[]>([]);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [convertedFilter, setConvertedFilter] = useState("");
  const [companyFilter, setCompanyFilter] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingVersion, setEditingVersion] = useState<number | undefined>(undefined);
  const [form, setForm] = useState(emptyForm);
  const [deleteTarget, setDeleteTarget] = useState<Lead | null>(null);
  const [convertTarget, setConvertTarget] = useState<Lead | null>(null);
  const [convertForm, setConvertForm] = useState(emptyConvert);
  const [duplicates, setDuplicates] = useState<{ id: string; name: string; reasons: string[] }[]>([]);

  const statusNames = useMemo(() => statusDefs.map((definition) => definition.name), [statusDefs]);
  const formStatusSemantic = useMemo(
    () => statusDefs.find((definition) => definition.name === form.status)?.semantic ?? null,
    [statusDefs, form.status]
  );

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const companyId = params.get("companyId") || "";
    if (companyId) setCompanyFilter(companyId);
    if (params.get("new") === "1") {
      setShowForm(true);
      setEditingId(null);
      setForm({ ...emptyForm, companyId });
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    fetch("/api/status-definitions?type=lead")
      .then((r) => r.json())
      .then((data) => {
        if (!Array.isArray(data)) return;
        setStatusDefs(
          data
            .filter((row: { type?: string }) => row.type === "lead")
            .map((row: StatusDefinitionRow) => ({
              id: row.id,
              name: row.name,
              semantic: row.semantic,
              probability: row.probability,
              sortOrder: row.sortOrder,
            }))
        );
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

  const fetchLeads = useCallback(async () => {
    try {
      setError("");
      const params = new URLSearchParams({ page: String(page), limit: "50" });
      if (debouncedSearch) params.set("search", debouncedSearch);
      if (statusFilter) params.set("status", statusFilter);
      if (convertedFilter) params.set("converted", convertedFilter);
      if (companyFilter) params.set("companyId", companyFilter);
      const res = await fetch(`/api/leads?${params}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to load leads");
        return;
      }
      setLeads(data.data || []);
      setTotal(data.pagination?.total || 0);
    } catch {
      setError("Failed to load leads");
    } finally {
      setLoading(false);
    }
  }, [page, debouncedSearch, statusFilter, convertedFilter, companyFilter]);

  useEffect(() => {
    fetchLeads();
  }, [fetchLeads]);

  useCrmSync(["lead", "opportunity", "activity", "company", "status", "notification"], fetchLeads);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError("");
    if (editingId && formStatusSemantic === "disqualified" && !form.disqualificationReason.trim()) {
      setFormError("Select a disqualification reason.");
      return;
    }
    setSaving(true);
    try {
      const url = editingId ? `/api/leads/${editingId}` : "/api/leads";
      const method = editingId ? "PUT" : "POST";
      const { status: rawStatus, ...leadRest } = form;
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...leadRest,
          ...(rawStatus?.trim() ? { status: rawStatus.trim() } : {}),
          companyId: form.companyId || null,
          ...(editingId && editingVersion !== undefined ? { version: editingVersion } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 409 && data.code === "CONFLICT") {
          setFormError(data.error || "This lead was modified by another user. Refreshing…");
          fetchLeads();
        } else {
          const firstField = data.fields ? Object.values(data.fields)[0] : null;
          setFormError(String(firstField || data.error || "Failed to save lead"));
        }
        return;
      }
      if (!editingId && Array.isArray(data.duplicates) && data.duplicates.length > 0) {
        toast.warning(
          `Lead saved. Possible duplicate account: ${data.duplicates
            .slice(0, 3)
            .map((d: { name: string; reasons?: string[] }) => `${d.name}${d.reasons?.length ? ` (${d.reasons.join(", ")})` : ""}`)
            .join("; ")}. Link it before converting.`
        );
      } else {
        toast.success(editingId ? "Lead updated" : "Lead created");
      }
      setShowForm(false);
      setEditingId(null);
      setEditingVersion(undefined);
      setForm(emptyForm);
      notifyCrmMutation(["lead", "dashboard"]);
      fetchLeads();
    } finally {
      setSaving(false);
    }
  };

  const openEdit = (lead: Lead) => {
    setFormError("");
    setForm({
      title: lead.title || "",
      companyId: lead.company?.id || "",
      companyName: lead.companyName || "",
      contactName: lead.contactName || "",
      email: lead.email || "",
      phone: lead.phone || "",
      source: lead.source || "",
      type: lead.type,
      status: lead.status,
      priority: lead.priority || "Medium",
      assignedTo: lead.assignedTo || "",
      disqualificationReason: lead.disqualificationReason || "",
      disqualificationNotes: lead.disqualificationNotes || "",
      notes: lead.notes || "",
    });
    setEditingId(lead.id);
    setEditingVersion(lead.version);
    setShowForm(true);
  };

  const openConvert = (lead: Lead) => {
    setFormError("");
    setDuplicates([]);
    setConvertTarget(lead);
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
  };

  const submitConvert = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!convertTarget) return;
    setSaving(true);
    setFormError("");
    setDuplicates([]);
    try {
      const assignedOwner = assignableUsers.find((u) => u.id === convertForm.opportunityOwnerId);
      const res = await fetch(`/api/leads/${convertTarget.id}/convert`, {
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
          setFormError(data.error || "Possible duplicate account found.");
        } else {
          setFormError(data.error || "Failed to convert lead");
        }
        return;
      }
      toast.success(`Lead converted to opportunity for ${data.company?.name || "account"}`);
      notifyCrmMutation(["lead", "company", "contact", "opportunity", "activity", "dashboard", "notification"]);
      setConvertTarget(null);
      if (data.opportunity?.id) {
        router.push(`/opportunities/${data.opportunity.id}`);
      } else {
        fetchLeads();
      }
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!deleteTarget) return;
    const res = await fetch(`/api/leads/${deleteTarget.id}`, { method: "DELETE" });
    setDeleteTarget(null);
    if (res.ok) {
      toast.success("Lead deleted");
      notifyCrmMutation(["lead", "dashboard"]);
      fetchLeads();
    } else {
      toast.error("Failed to delete lead");
    }
  };

  return (
    <div className="page">
      <PageHeader
        title="Leads"
        subtitle={`${total} inquiries total`}
        actions={
          <Button
            variant="primary"
            onClick={() => {
              setEditingId(null);
              setEditingVersion(undefined);
              setForm(emptyForm);
              setFormError("");
              setShowForm(true);
            }}
          >
            <Plus size={14} /> New Lead
          </Button>
        }
      />

      <ErrorBanner message={error} />

      <Drawer
        open={showForm}
        title={editingId ? "Edit Lead" : "New Lead"}
        subtitle="Capture key inquiry details. Optional fields can be expanded below."
        onClose={() => {
          setShowForm(false);
          setEditingId(null);
        }}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setShowForm(false)}>
              Cancel
            </Button>
            <Button type="submit" form="lead-form" variant="primary" busy={saving}>
              {editingId ? "Update Lead" : "Create Lead"}
            </Button>
          </div>
        }
      >
        <form id="lead-form" onSubmit={handleSubmit}>
          <ErrorBanner message={formError} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="Title / Inquiry" span={2}>
              <input
                className="w-full"
                value={form.title}
                onChange={(event) => setForm({ ...form, title: event.target.value })}
                placeholder="e.g. ITB for Cebu office HVAC retrofit"
              />
            </FormField>
            <FormField label="Link Existing Account">
              <select
                className="w-full"
                value={form.companyId}
                onChange={(event) => setForm({ ...form, companyId: event.target.value })}
              >
                <option value="">No account yet</option>
                {companies.map((company) => (
                  <option key={company.id} value={company.id}>
                    {company.name}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Company Name (if no account)">
              <input
                className="w-full"
                value={form.companyName}
                onChange={(event) => setForm({ ...form, companyName: event.target.value })}
              />
            </FormField>
            <FormField label="Contact Name">
              <input
                className="w-full"
                value={form.contactName}
                onChange={(event) => setForm({ ...form, contactName: event.target.value })}
              />
            </FormField>
            <FormField label="Email">
              <input
                type="email"
                className="w-full"
                value={form.email}
                onChange={(event) => setForm({ ...form, email: event.target.value })}
              />
            </FormField>
            <FormField label="Phone">
              <input
                className="w-full"
                value={form.phone}
                onChange={(event) => setForm({ ...form, phone: event.target.value })}
              />
            </FormField>
            <FormField label="Source">
              <select
                className="w-full"
                value={form.source}
                onChange={(event) => setForm({ ...form, source: event.target.value })}
              >
                <option value="">Select source…</option>
                {LEAD_SOURCES.map((source) => (
                  <option key={source}>{source}</option>
                ))}
              </select>
            </FormField>
            <FormField label="Type">
              <select
                className="w-full"
                value={form.type}
                onChange={(event) => setForm({ ...form, type: event.target.value })}
              >
                {LEAD_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {TYPE_LABELS[type] || type}
                  </option>
                ))}
              </select>
            </FormField>
            {editingId && (
              <FormField label="Status">
                <select
                  className="w-full"
                  value={form.status}
                  onChange={(event) => setForm({ ...form, status: event.target.value })}
                >
                  {statusDefs
                    .filter((d) => d.name === form.status || d.semantic !== "converted")
                    .map((d) => (
                      <option key={d.id} value={d.name}>{d.name}</option>
                    ))}
                </select>
              </FormField>
            )}
            {editingId && formStatusSemantic === "disqualified" && (
              <>
                <FormField label="Disqualification Reason" required>
                  <select
                    required
                    className="w-full"
                    value={form.disqualificationReason}
                    onChange={(event) =>
                      setForm({ ...form, disqualificationReason: event.target.value })
                    }
                  >
                    <option value="">Select reason…</option>
                    {DISQUALIFICATION_REASONS.map((reason) => (
                      <option key={reason}>{reason}</option>
                    ))}
                  </select>
                </FormField>
                <FormField label="Disqualification Notes" span={2}>
                  <textarea
                    rows={2}
                    className="w-full"
                    value={form.disqualificationNotes}
                    onChange={(event) =>
                      setForm({ ...form, disqualificationNotes: event.target.value })
                    }
                  />
                </FormField>
              </>
            )}
            <FormField label="Priority">
              <select
                className="w-full"
                value={form.priority}
                onChange={(event) => setForm({ ...form, priority: event.target.value })}
              >
                {PRIORITIES.map((priority) => (
                  <option key={priority}>{priority}</option>
                ))}
              </select>
            </FormField>
            <CollapsibleSection
              title="More details (assigned owner, notes)"
              defaultOpen={Boolean(editingId || form.notes || form.assignedTo)}
              className="sm:col-span-2"
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <FormField label="Assigned To">
                  <select
                    className="w-full"
                    value={form.assignedTo}
                    onChange={(event) => setForm({ ...form, assignedTo: event.target.value })}
                  >
                    <option value="">Unassigned</option>
                    {assignableUsers.map((user) => (
                      <option key={user.id} value={user.name}>
                        {user.name}
                      </option>
                    ))}
                    {form.assignedTo && !assignableUsers.some((u) => u.name === form.assignedTo) && (
                      <option value={form.assignedTo}>{form.assignedTo}</option>
                    )}
                  </select>
                </FormField>
                <FormField label="Notes" span={2}>
                  <textarea
                    rows={3}
                    className="w-full"
                    value={form.notes}
                    onChange={(event) => setForm({ ...form, notes: event.target.value })}
                  />
                </FormField>
              </div>
            </CollapsibleSection>
          </div>
        </form>
      </Drawer>

      <Modal
        open={convertTarget !== null}
        title="Convert Lead to Opportunity"
        onClose={() => setConvertTarget(null)}
      >
        <form onSubmit={submitConvert}>
          <ErrorBanner message={formError} />
          <p className="mb-3 text-[12px] text-ink-muted">
            Conversion creates the account, contact and opportunity together. If any step fails, nothing is saved.
          </p>
          {duplicates.length > 0 && (
            <div className="mb-3 rounded-md border border-amber-200 bg-amber-50 p-3 text-[12px]">
              <p className="mb-2 font-semibold text-amber-900">Possible duplicate accounts</p>
              <ul className="space-y-1">
                {duplicates.map((duplicate) => (
                  <li key={duplicate.id} className="flex flex-wrap items-center justify-between gap-2">
                    <span>
                      {duplicate.name}{" "}
                      <span className="text-amber-700">({duplicate.reasons.join(", ")})</span>
                    </span>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() =>
                        setConvertForm((current) => ({ ...current, companyId: duplicate.id, confirmDuplicate: false }))
                      }
                    >
                      Use this account
                    </Button>
                  </li>
                ))}
              </ul>
              <label className="mt-2 flex items-center gap-2 text-amber-900">
                <input
                  type="checkbox"
                  checked={convertForm.confirmDuplicate}
                  onChange={(event) =>
                    setConvertForm({ ...convertForm, confirmDuplicate: event.target.checked, companyId: "" })
                  }
                />
                Create a new account anyway
              </label>
            </div>
          )}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="Account">
              <select
                className="w-full"
                value={convertForm.companyId}
                onChange={(event) =>
                  setConvertForm({ ...convertForm, companyId: event.target.value, confirmDuplicate: false })
                }
              >
                <option value="">Create new account</option>
                {companies.map((company) => (
                  <option key={company.id} value={company.id}>
                    {company.name}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Company Name">
              <input
                className="w-full"
                value={convertForm.companyName}
                onChange={(event) => setConvertForm({ ...convertForm, companyName: event.target.value })}
                disabled={Boolean(convertForm.companyId)}
              />
            </FormField>
            <FormField label="Contact Name">
              <input
                className="w-full"
                value={convertForm.contactName}
                onChange={(event) => setConvertForm({ ...convertForm, contactName: event.target.value })}
              />
            </FormField>
            <FormField label="Email">
              <input
                type="email"
                className="w-full"
                value={convertForm.email}
                onChange={(event) => setConvertForm({ ...convertForm, email: event.target.value })}
              />
            </FormField>
            <FormField label="Phone">
              <input
                className="w-full"
                value={convertForm.phone}
                onChange={(event) => setConvertForm({ ...convertForm, phone: event.target.value })}
              />
            </FormField>
            <FormField label="Opportunity Type">
              <select
                className="w-full"
                value={convertForm.opportunityType}
                onChange={(event) => setConvertForm({ ...convertForm, opportunityType: event.target.value })}
              >
                {LEAD_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {TYPE_LABELS[type] || type}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Estimated Value (PHP)">
              <MoneyInput
                prefix={null}
                value={convertForm.estimatedValue}
                onChange={(value) => setConvertForm({ ...convertForm, estimatedValue: value })}
              />
            </FormField>
            <FormField label="Next Follow-Up">
              <input
                type="date"
                className="w-full"
                value={convertForm.nextFollowUp}
                onChange={(event) => setConvertForm({ ...convertForm, nextFollowUp: event.target.value })}
              />
            </FormField>
            <FormField label="Opportunity Owner" span={2}>
              <select
                className="w-full"
                value={convertForm.opportunityOwnerId}
                onChange={(event) =>
                  setConvertForm({ ...convertForm, opportunityOwnerId: event.target.value })
                }
              >
                <option value="">Assign later</option>
                {assignableUsers.map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.name}
                  </option>
                ))}
              </select>
            </FormField>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setConvertTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" busy={saving}>
              <RefreshCw size={13} /> Convert
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete lead"
        message={`Delete "${deleteTarget?.title || deleteTarget?.companyName || "this lead"}"? This cannot be undone.`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={remove}
      />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <SearchInput
          placeholder="Search leads..."
          value={search}
          onChange={(value) => {
            setSearch(value);
            setPage(1);
          }}
        />
        <select
          value={statusFilter}
          onChange={(event) => {
            setStatusFilter(event.target.value);
            setPage(1);
          }}
        >
          <option value="">All Statuses</option>
          {statusNames.map((status) => (
            <option key={status}>{status}</option>
          ))}
        </select>
        <select
          value={convertedFilter}
          onChange={(event) => {
            setConvertedFilter(event.target.value);
            setPage(1);
          }}
        >
          <option value="">All Leads</option>
          <option value="false">Not converted</option>
          <option value="true">Converted</option>
        </select>
        <select
          value={companyFilter}
          onChange={(event) => {
            setCompanyFilter(event.target.value);
            setPage(1);
          }}
        >
          <option value="">All Companies</option>
          {companies.map((company) => (
            <option key={company.id} value={company.id}>
              {company.name}
            </option>
          ))}
        </select>
      </div>

      <div className="page-scroll">
        <ListView<Lead>
          listKey="leads"
          rows={leads}
          getRowId={(lead) => lead.id}
          loading={loading}
          hasActiveFilters={Boolean(
            search || debouncedSearch || statusFilter || convertedFilter || companyFilter || error
          )}
          emptyMessage="No leads yet — capture your first inquiry."
          emptyFilteredMessage="No leads match your filters."
          emptyAction={
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                setEditingId(null);
                setEditingVersion(undefined);
                setForm(emptyForm);
                setFormError("");
                setShowForm(true);
              }}
            >
              <Plus size={14} /> New Lead
            </Button>
          }
          builtInViews={LEAD_BUILT_IN_VIEWS}
          activeFilters={{ search, statusFilter, convertedFilter, companyFilter }}
          onApplyView={(view) => {
            setSearch(view.filters?.search || "");
            setStatusFilter(view.filters?.statusFilter || "");
            setConvertedFilter(view.filters?.convertedFilter || "");
            setCompanyFilter(view.filters?.companyFilter || "");
            setPage(1);
          }}
          kanban={{
            stages: statusNames,
            getStage: (lead) => lead.status,
            renderCard: (lead) => (
              <div>
                <Link
                  href={`/leads/${lead.id}`}
                  className="block truncate font-medium text-ink hover:text-brand"
                >
                  {lead.title || lead.companyName || lead.contactName || "Untitled inquiry"}
                </Link>
                <p className="mt-0.5 truncate text-[11px] text-ink-muted">
                  {lead.company?.name || lead.companyName || "No company"}
                  {lead.source ? ` · ${lead.source}` : ""}
                </p>
                <div className="mt-2 flex items-center justify-between gap-2 text-[11px]">
                  <Badge color={lead.priority === "High" ? "red" : lead.priority === "Low" ? "gray" : "blue"}>
                    {lead.priority}
                  </Badge>
                  {!lead.convertedOpportunityId ? (
                    <button
                      type="button"
                      onClick={() => openConvert(lead)}
                      className="text-brand hover:underline"
                    >
                      Convert
                    </button>
                  ) : (
                    <span className="text-[#2e844a]">Converted</span>
                  )}
                </div>
              </div>
            ),
          }}
          bulkActions={[
            {
              id: "export-csv",
              label: "Export Selected CSV",
              variant: "secondary",
              onClick: (selected) => {
                exportRowsToCsv(
                  "leads-selected",
                  ["Date", "Inquiry", "Company", "Contact", "Source", "Status", "Priority", "Converted"],
                  selected.map((lead) => [
                    fmtDate(lead.dateAdded),
                    lead.title || lead.companyName || lead.contactName || "",
                    lead.company?.name || lead.companyName || "",
                    lead.contact
                      ? `${lead.contact.firstName} ${lead.contact.lastName || ""}`.trim()
                      : lead.contactName || "",
                    lead.source || "",
                    lead.status,
                    lead.priority,
                    lead.convertedOpportunityId ? "Yes" : "No",
                  ])
                );
                toast.success(`Exported ${selected.length} selected leads`);
              },
            },
          ]}
          columns={[
            {
              key: "date",
              label: "Date",
              sortable: true,
              sortValue: (lead) => lead.dateAdded,
              cellClassName: "whitespace-nowrap text-ink-muted",
              render: (lead) => fmtDate(lead.dateAdded),
            },
            {
              key: "title",
              label: "Inquiry",
              locked: true,
              sortable: true,
              sortValue: (lead) => lead.title || lead.companyName || lead.contactName || "",
              cellClassName: "font-medium text-ink",
              render: (lead) => (
                <Link href={`/leads/${lead.id}`} className="text-brand hover:underline">
                  {lead.title || lead.companyName || lead.contactName || "Untitled inquiry"}
                </Link>
              ),
            },
            {
              key: "company",
              label: "Company",
              sortable: true,
              sortValue: (lead) => lead.company?.name || lead.companyName || "",
              cellClassName: "whitespace-nowrap",
              render: (lead) =>
                lead.company ? (
                  <Link href={`/companies/${lead.company.id}`} className="text-brand hover:underline">
                    {lead.company.name}
                  </Link>
                ) : (
                  lead.companyName || "—"
                ),
            },
            {
              key: "contact",
              label: "Contact",
              cellClassName: "whitespace-nowrap",
              render: (lead) =>
                lead.contact ? (
                  <Link href={`/contacts/${lead.contact.id}`} className="text-brand hover:underline">
                    {lead.contact.firstName} {lead.contact.lastName || ""}
                  </Link>
                ) : (
                  lead.contactName || "—"
                ),
            },
            {
              key: "source",
              label: "Source",
              cellClassName: "whitespace-nowrap",
              render: (lead) => lead.source || "—",
            },
            {
              key: "status",
              label: "Status",
              sortable: true,
              sortValue: (lead) => lead.status,
              cellClassName: "whitespace-nowrap",
              render: (lead) => {
                const semantic = statusDefs.find((definition) => definition.name === lead.status)?.semantic;
                return (
                  <>
                    <Badge
                      title={lead.disqualificationReason || undefined}
                      color={
                        semantic === "converted"
                          ? "green"
                          : semantic === "disqualified"
                            ? "red"
                            : semantic === "nurture"
                              ? "yellow"
                              : "blue"
                      }
                    >
                      {lead.status}
                    </Badge>
                    {semantic === "disqualified" && lead.disqualificationReason && (
                      <span className="ml-1 text-[11px] text-ink-muted">{lead.disqualificationReason}</span>
                    )}
                  </>
                );
              },
            },
            {
              key: "priority",
              label: "Priority",
              sortable: true,
              sortValue: (lead) => lead.priority,
              cellClassName: "whitespace-nowrap",
              render: (lead) => (
                <Badge color={lead.priority === "High" ? "red" : lead.priority === "Low" ? "gray" : "blue"}>
                  {lead.priority}
                </Badge>
              ),
            },
            {
              key: "converted",
              label: "Converted",
              cellClassName: "whitespace-nowrap",
              render: (lead) =>
                lead.convertedOpportunityId ? (
                  <Link href={`/opportunities/${lead.convertedOpportunityId}`} className="text-brand hover:underline">
                    View opportunity
                  </Link>
                ) : (
                  "—"
                ),
            },
            {
              key: "actions",
              label: "Actions",
              locked: true,
              cellClassName: "whitespace-nowrap",
              render: (lead) => (
                <>
                  {!lead.convertedOpportunityId && (
                    <>
                      <Button variant="ghost" size="sm" onClick={() => openConvert(lead)}>
                        <RefreshCw size={12} /> Convert
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => openEdit(lead)}>
                        <Pencil size={12} /> Edit
                      </Button>
                    </>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-danger"
                    onClick={() => setDeleteTarget(lead)}
                  >
                    <Trash2 size={12} /> Delete
                  </Button>
                </>
              ),
            },
          ]}
        />
        <p className="mt-2 text-[11px] text-ink-muted">
          {STATUS_SEMANTIC_LABELS.converted}: converted leads stay listed and locked for provenance.
        </p>
      </div>

      {total > 50 && <Pagination page={page} total={total} onPage={setPage} />}
    </div>
  );
}
