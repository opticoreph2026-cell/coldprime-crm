"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import Link from "next/link";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { LEAD_TYPES, LEAD_TYPE_STAGES } from "@/lib/enums";
import type { Lead, CompanyOption } from "@/lib/types";
import { exportRowsToCsv, type SavedListView } from "@/lib/list-view";
import { ListView } from "@/components/crm/list-view";
import {
  Badge,
  Button,
  ConfirmDialog,
  ErrorBanner,
  FormField,
  Modal,
  PageHeader,
  Pagination,
  SearchInput,
} from "@/components/ui";

const OPPORTUNITY_BUILT_IN_VIEWS: SavedListView[] = [
  { id: "all", name: "All Opportunities", filters: {}, viewMode: "table" },
  { id: "board", name: "Pipeline Board", filters: {}, viewMode: "kanban" },
  { id: "project_bids", name: "Project Bids", filters: { typeFilter: "PROJECT_BID" } },
  { id: "accreditation", name: "Accreditation", filters: { typeFilter: "ACCREDITATION" } },
];

const PRIORITIES = ["Low", "Medium", "High"];

const TYPE_LABELS: Record<string, string> = {
  ACCREDITATION: "Accreditation",
  PROJECT_BID: "Project Bid",
  DESIGN_PARTNERSHIP: "Design Partnership",
};

const emptyForm = {
  companyId: "",
  type: "PROJECT_BID",
  status: "New",
  source: "",
  industry: "",
  priority: "Medium",
  estimatedValue: "",
  nextFollowUp: "",
  notes: "",
};

export default function OpportunitiesPage() {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [companies, setCompanies] = useState<CompanyOption[]>([]);
  const [statuses, setStatuses] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingVersion, setEditingVersion] = useState<number | undefined>(undefined);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(emptyForm);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("new") === "1") {
      setShowForm(true);
      setEditingId(null);
      setForm(emptyForm);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    fetch("/api/status-definitions?type=lead")
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d)) {
          const leadStatuses = d
            .filter((s: { type: string }) => s.type === "lead")
            .map((s: { name: string }) => s.name);
          if (leadStatuses.length > 0) setStatuses(leadStatuses);
        }
      })
      .catch(() => {});
  }, []);

  const stagesFor = (type: string, current?: string): string[] => {
    const stages = LEAD_TYPE_STAGES[type] || statuses;
    const available = stages.filter((s) => statuses.length === 0 || statuses.includes(s));
    if (current && !available.includes(current)) available.unshift(current);
    return available;
  };

  const fetchLeads = useCallback(async () => {
    try {
      setError("");
      const params = new URLSearchParams({ page: String(page), limit: "50" });
      if (debouncedSearch) params.set("search", debouncedSearch);
      if (statusFilter) params.set("status", statusFilter);
      if (typeFilter) params.set("type", typeFilter);
      const res = await fetch(`/api/leads?${params}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to load opportunities");
        return;
      }
      setLeads(data.data || []);
      setTotal(data.pagination?.total || 0);
    } catch (err) {
      setError("Failed to load opportunities");
      console.error("Failed to fetch opportunities:", err);
    } finally {
      setLoading(false);
    }
  }, [page, debouncedSearch, statusFilter, typeFilter]);

  useEffect(() => {
    fetchLeads();
  }, [fetchLeads]);

  useEffect(() => {
    fetch("/api/companies?limit=999")
      .then((r) => r.json())
      .then((d) => setCompanies((d.data || []).map((c: CompanyOption) => ({ id: c.id, name: c.name }))))
      .catch(console.error);
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");
    setSaving(true);
    try {
      const url = editingId ? `/api/leads/${editingId}` : "/api/leads";
      const method = editingId ? "PUT" : "POST";
      const payload = {
        ...form,
        companyId: form.companyId || null,
        estimatedValue: form.estimatedValue || null,
        nextFollowUp: form.nextFollowUp || null,
        ...(editingId && editingVersion !== undefined ? { version: editingVersion } : {}),
      };
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 409 && data.code === "CONFLICT") {
          setFormError(data.error || "This opportunity was modified by another user. Refreshing list...");
          fetchLeads();
        } else {
          const firstField = data.fields ? Object.values(data.fields)[0] : null;
          setFormError(String(firstField || data.error || "Failed to save opportunity"));
        }
        return;
      }
      toast.success(editingId ? "Opportunity updated" : "Opportunity created");
      setShowForm(false);
      setEditingId(null);
      setEditingVersion(undefined);
      setForm(emptyForm);
      fetchLeads();
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = (l: Lead) => {
    setFormError("");
    setForm({
      companyId: l.company?.id || "",
      type: l.type,
      status: l.status,
      source: l.source || "",
      industry: l.industry || "",
      priority: l.priority || "Medium",
      estimatedValue: l.estimatedValue !== null && l.estimatedValue !== undefined ? String(l.estimatedValue) : "",
      nextFollowUp: l.nextFollowUp ? String(l.nextFollowUp).slice(0, 10) : "",
      notes: l.notes || "",
    });
    setEditingId(l.id);
    setEditingVersion(l.version);
    setShowForm(true);
  };

  const handleStatusChange = async (id: string, status: string) => {
    const current = leads.find((l) => l.id === id);
    const res = await fetch(`/api/leads/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        status,
        ...(current?.version !== undefined ? { version: current.version } : {}),
      }),
    });
    if (res.ok) {
      toast.success(`Status updated to ${status}`);
      fetchLeads();
    } else {
      const data = await res.json().catch(() => ({}));
      toast.error(data.error || "Failed to update status");
      if (res.status === 409) fetchLeads();
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const res = await fetch(`/api/leads/${deleteTarget.id}`, { method: "DELETE" });
    setDeleteTarget(null);
    if (res.ok) {
      toast.success("Opportunity deleted");
      fetchLeads();
    } else {
      toast.error("Failed to delete opportunity");
    }
  };

  const hasFilters = Boolean(search || debouncedSearch || statusFilter || typeFilter);

  const leadBulkActions = useMemo(
    () => [
      {
        id: "export-csv",
        label: "Export Selected CSV",
        variant: "secondary" as const,
        onClick: (selected: Lead[]) => {
          exportRowsToCsv(
            "opportunities-selected",
            ["Date", "Company", "Type", "Value", "Source", "Status", "Priority", "Next Follow-Up"],
            selected.map((l) => [
              new Date(l.dateAdded).toLocaleDateString("en-PH"),
              l.company?.name || "Walk-in",
              TYPE_LABELS[l.type] || l.type,
              l.estimatedValue ?? "",
              l.source || "",
              l.status,
              l.priority,
              l.nextFollowUp ? new Date(l.nextFollowUp).toLocaleDateString("en-PH") : "",
            ])
          );
          toast.success(`Exported ${selected.length} selected opportunities`);
        },
      },
    ],
    []
  );

  return (
    <div className="page">
      <PageHeader
        title="Opportunities"
        subtitle={`${total} opportunities total`}
        actions={
          <Button
            variant="primary"
            onClick={() => {
              setEditingId(null);
              setForm(emptyForm);
              setFormError("");
              setShowForm(true);
            }}
          >
            <Plus size={14} /> New Opportunity
          </Button>
        }
      />

      <ErrorBanner message={error} />

      <Modal open={showForm} title={editingId ? "Edit Opportunity" : "New Opportunity"} onClose={() => { setShowForm(false); setEditingId(null); }}>
        <form onSubmit={handleSubmit}>
          <ErrorBanner message={formError} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="Company">
              <select className="w-full" value={form.companyId} onChange={(e) => setForm({ ...form, companyId: e.target.value })}>
                <option value="">Walk-in / Unassigned</option>
                {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </FormField>
            <FormField label="Opportunity Type">
              <select className="w-full" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
                {LEAD_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABELS[t] || t}</option>)}
              </select>
            </FormField>
            {editingId && (
              <FormField label="Status">
                <select className="w-full" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                  {stagesFor(form.type, form.status).map((s) => <option key={s}>{s}</option>)}
                </select>
              </FormField>
            )}
            <FormField label="Priority">
              <select className="w-full" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
                {PRIORITIES.map((p) => <option key={p}>{p}</option>)}
              </select>
            </FormField>
            <FormField label="Estimated Value (PHP)">
              <input type="number" step="0.01" className="w-full" value={form.estimatedValue} onChange={(e) => setForm({ ...form, estimatedValue: e.target.value })} placeholder="0.00" />
            </FormField>
            <FormField label="Next Follow-Up">
              <input type="date" className="w-full" value={form.nextFollowUp} onChange={(e) => setForm({ ...form, nextFollowUp: e.target.value })} />
            </FormField>
            <FormField label="Source">
              <input className="w-full" value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })} placeholder="Referral, Website, Walk-in..." />
            </FormField>
            <FormField label="Industry">
              <input className="w-full" value={form.industry} onChange={(e) => setForm({ ...form, industry: e.target.value })} />
            </FormField>
            <FormField label="Notes" span={2}>
              <textarea rows={2} className="w-full" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            </FormField>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => { setShowForm(false); setEditingId(null); }}>Cancel</Button>
            <Button type="submit" variant="primary" busy={saving}>{editingId ? "Update Opportunity" : "Create Opportunity"}</Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete opportunity"
        message={`Delete the opportunity for "${deleteTarget?.name}"? This cannot be undone.`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <SearchInput placeholder="Search opportunities..." value={search} onChange={(v) => { setSearch(v); setPage(1); }} />
        <select value={typeFilter} onChange={(e) => { setTypeFilter(e.target.value); setStatusFilter(""); setPage(1); }}>
          <option value="">All Types</option>
          {LEAD_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABELS[t] || t}</option>)}
        </select>
        <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}>
          <option value="">All Statuses</option>
          {(typeFilter ? stagesFor(typeFilter) : statuses).map((s) => <option key={s}>{s}</option>)}
        </select>
      </div>

      <div className="page-scroll">
        <ListView<Lead>
          listKey="opportunities"
          rows={leads}
          getRowId={(l) => l.id}
          loading={loading}
          hasActiveFilters={Boolean(hasFilters || error)}
          emptyMessage="No opportunities yet — create your first opportunity."
          emptyFilteredMessage="No opportunities found"
          emptyAction={
            <Button variant="primary" size="sm" onClick={() => setShowForm(true)}>
              <Plus size={14} /> New Opportunity
            </Button>
          }
          builtInViews={OPPORTUNITY_BUILT_IN_VIEWS}
          activeFilters={{ search, typeFilter, statusFilter }}
          onApplyView={(view) => {
            const f = view.filters || {};
            setSearch(f.search || "");
            setTypeFilter(f.typeFilter || "");
            setStatusFilter(f.statusFilter || "");
            setPage(1);
          }}
          bulkActions={leadBulkActions}
          kanban={{
            stages: (typeFilter ? stagesFor(typeFilter) : statuses.length > 0 ? statuses : stagesFor("PROJECT_BID")),
            getStage: (l) => l.status,
            onMoveStage: (l, nextStage) => handleStatusChange(l.id, nextStage),
            renderCard: (l) => (
              <div className="space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="font-semibold text-ink">
                    {l.company ? (
                      <Link href={`/companies/${l.company.id}`} className="text-brand hover:underline">
                        {l.company.name}
                      </Link>
                    ) : (
                      "Walk-in"
                    )}
                  </div>
                  <Badge color={l.priority === "High" ? "red" : l.priority === "Low" ? "gray" : "blue"}>
                    {l.priority}
                  </Badge>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-ink-muted">
                  <span>{TYPE_LABELS[l.type] || l.type}</span>
                  <span className="font-medium text-ink">
                    {l.estimatedValue ? `₱${Number(l.estimatedValue).toLocaleString()}` : "—"}
                  </span>
                </div>
                <div className="flex items-center justify-between pt-1">
                  <span className="text-[11px] text-ink-muted">
                    {l.nextFollowUp ? `Follow-up ${new Date(l.nextFollowUp).toLocaleDateString("en-PH")}` : "No follow-up"}
                  </span>
                  <Button variant="ghost" size="sm" onClick={() => handleEdit(l)}>
                    <Pencil size={11} /> Edit
                  </Button>
                </div>
              </div>
            ),
          }}
          columns={[
            {
              key: "dateAdded",
              label: "Date",
              sortable: true,
              sortValue: (l) => new Date(l.dateAdded),
              cellClassName: "whitespace-nowrap text-ink-muted",
              render: (l) => new Date(l.dateAdded).toLocaleDateString("en-PH"),
            },
            {
              key: "company",
              label: "Company",
              locked: true,
              sortable: true,
              sortValue: (l) => l.company?.name || "Walk-in",
              cellClassName: "font-medium text-ink",
              render: (l) =>
                l.company ? (
                  <Link href={`/companies/${l.company.id}`} className="text-brand hover:underline">
                    {l.company.name}
                  </Link>
                ) : (
                  "Walk-in"
                ),
            },
            {
              key: "type",
              label: "Type",
              sortable: true,
              sortValue: (l) => TYPE_LABELS[l.type] || l.type,
              render: (l) => <Badge color="blue">{TYPE_LABELS[l.type] || l.type}</Badge>,
            },
            {
              key: "estimatedValue",
              label: "Value",
              sortable: true,
              sortValue: (l) => (l.estimatedValue !== null && l.estimatedValue !== undefined ? Number(l.estimatedValue) : null),
              cellClassName: "whitespace-nowrap text-ink",
              render: (l) => (l.estimatedValue ? `₱${Number(l.estimatedValue).toLocaleString()}` : "—"),
            },
            {
              key: "source",
              label: "Source",
              sortable: true,
              sortValue: (l) => l.source || "",
              cellClassName: "text-ink-muted",
              render: (l) => l.source || "—",
            },
            {
              key: "status",
              label: "Status",
              sortable: true,
              sortValue: (l) => l.status,
              render: (l) => (
                <select
                  aria-label="Opportunity status"
                  value={l.status}
                  onChange={(e) => handleStatusChange(l.id, e.target.value)}
                  className="min-h-0 px-1.5 py-0.5 text-[11px]"
                >
                  {stagesFor(l.type, l.status).map((s) => <option key={s}>{s}</option>)}
                </select>
              ),
            },
            {
              key: "priority",
              label: "Priority",
              sortable: true,
              sortValue: (l) => l.priority,
              render: (l) => (
                <Badge color={l.priority === "High" ? "red" : l.priority === "Low" ? "gray" : "blue"}>
                  {l.priority}
                </Badge>
              ),
            },
            {
              key: "nextFollowUp",
              label: "Next Follow-Up",
              sortable: true,
              sortValue: (l) => (l.nextFollowUp ? new Date(l.nextFollowUp) : null),
              cellClassName: "whitespace-nowrap text-ink-muted",
              render: (l) => (l.nextFollowUp ? new Date(l.nextFollowUp).toLocaleDateString("en-PH") : "—"),
            },
            {
              key: "actions",
              label: "Actions",
              locked: true,
              cellClassName: "whitespace-nowrap",
              render: (l) => (
                <>
                  <Link href={`/opportunities/${l.id}`} className="px-1 text-[11px] font-medium text-brand hover:underline">
                    Open
                  </Link>
                  <Button variant="ghost" size="sm" onClick={() => handleEdit(l)}>
                    <Pencil size={12} /> Edit
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-danger"
                    onClick={() => setDeleteTarget({ id: l.id, name: l.company?.name || "Walk-in" })}
                  >
                    <Trash2 size={12} /> Delete
                  </Button>
                </>
              ),
            },
          ]}
        />
      </div>

      {total > 50 && <Pagination page={page} total={total} onPage={setPage} />}
    </div>
  );
}
