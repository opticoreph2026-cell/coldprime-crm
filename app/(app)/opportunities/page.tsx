"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarClock, ClipboardList, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  LEAD_SOURCES,
  LEAD_TYPES,
  LEAD_TYPE_LABELS,
  STATUS_SEMANTIC_LABELS,
  isClosingSemantic,
  type StatusSemantic,
} from "@/lib/enums";
import type { Opportunity, CompanyOption } from "@/lib/types";
import { bidDeadlineCountdown } from "@/lib/bid-deadline";
import { notifyCrmMutation, useCrmSync } from "@/lib/crm-sync";
import { exportRowsToCsv, type SavedListView } from "@/lib/list-view";
import { ListView } from "@/components/crm/list-view";
import { BidCalendar } from "@/components/crm/bid-calendar";
import { fmtMoney } from "@/lib/format-number";
import {
  Badge,
  Button,
  CollapsibleSection,
  ConfirmDialog,
  Drawer,
  ErrorBanner,
  FormField,
  MoneyInput,
  PageHeader,
  Pagination,
  SearchInput,
} from "@/components/ui";

const OPPORTUNITY_BUILT_IN_VIEWS: SavedListView[] = [
  { id: "all", name: "All Opportunities", filters: {}, viewMode: "table" },
  { id: "board", name: "Pipeline Board", filters: {}, viewMode: "kanban" },
  { id: "project_bids", name: "Project Bids", filters: { typeFilter: "PROJECT_BID" } },
];

const PRIORITIES = ["Low", "Medium", "High"];
const TYPE_LABELS = LEAD_TYPE_LABELS;

type StatusDefinitionRow = {
  id: string;
  name: string;
  semantic: StatusSemantic | null;
  probability: number | null;
  sortOrder: number;
};

const emptyForm = {
  companyId: "",
  type: "PROJECT_BID",
  status: "",
  source: "",
  industry: "",
  priority: "Medium",
  estimatedValue: "",
  nextFollowUp: "",
  closeDate: "",
  nextStep: "",
  ownerId: "",
  assignedTo: "",
  notes: "",
};

export default function OpportunitiesPage() {
  const router = useRouter();
  const [viewMode, setViewMode] = useState<"list" | "calendar">("list");
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [loading, setLoading] = useState(true);
  const [companies, setCompanies] = useState<CompanyOption[]>([]);
  const [assignableUsers, setAssignableUsers] = useState<{ id: string; name: string; role: string }[]>([]);
  const [statusDefs, setStatusDefs] = useState<StatusDefinitionRow[]>([]);
  const [industries, setIndustries] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [semanticFilter, setSemanticFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [companyFilter, setCompanyFilter] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingVersion, setEditingVersion] = useState<number | undefined>(undefined);
  const [editingQuoteLockedLabel, setEditingQuoteLockedLabel] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [duplicateCount, setDuplicateCount] = useState(0);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(emptyForm);

  const statuses = useMemo(() => statusDefs.map((definition) => definition.name), [statusDefs]);

  const semanticByStatus = useMemo(() => {
    const map = new Map<string, StatusSemantic | null>();
    for (const definition of statusDefs) map.set(definition.name, definition.semantic);
    return map;
  }, [statusDefs]);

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

  const fetchStatuses = useCallback(() => {
    fetch("/api/status-definitions?type=opportunity")
      .then((r) => r.json())
      .then((data) => {
        if (!Array.isArray(data)) return;
        setStatusDefs(
          data
            .filter((row: { type?: string }) => row.type === "opportunity")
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
  }, []);

  useEffect(() => {
    fetchStatuses();
  }, [fetchStatuses]);

  const fetchOpportunities = useCallback(async () => {
    try {
      setError("");
      const params = new URLSearchParams({ page: String(page), limit: "50" });
      if (debouncedSearch) params.set("search", debouncedSearch);
      if (statusFilter) params.set("status", statusFilter);
      if (semanticFilter) params.set("semantic", semanticFilter);
      if (typeFilter) params.set("type", typeFilter);
      if (companyFilter) params.set("companyId", companyFilter);
      const res = await fetch(`/api/opportunities?${params}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to load opportunities");
        return;
      }
      setOpportunities(data.data || []);
      setTotal(data.pagination?.total || 0);
    } catch (err) {
      setError("Failed to load opportunities");
      console.error("Failed to fetch opportunities:", err);
    } finally {
      setLoading(false);
    }
  }, [page, debouncedSearch, statusFilter, semanticFilter, typeFilter, companyFilter]);

  useEffect(() => {
    fetchOpportunities();
  }, [fetchOpportunities]);

  useCrmSync(
    ["opportunity", "quotation", "company", "accreditation", "activity", "project", "status", "notification"],
    () => {
      fetchStatuses();
      fetchOpportunities();
    }
  );

  useEffect(() => {
    fetch("/api/companies?limit=999")
      .then((r) => r.json())
      .then((d) => setCompanies((d.data || []).map((c: CompanyOption) => ({ id: c.id, name: c.name }))))
      .catch(console.error);
    fetch("/api/users/assignable")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setAssignableUsers(Array.isArray(d?.data) ? d.data : []))
      .catch(() => {});
    fetch("/api/status-definitions?type=industry")
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => {
        if (Array.isArray(d)) setIndustries(d.map((s: { name: string }) => s.name));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!form.companyId) {
      setDuplicateCount(0);
      return;
    }
    const timer = setTimeout(() => {
      fetch(`/api/opportunities/duplicates?companyId=${encodeURIComponent(form.companyId)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          const rows = Array.isArray(d?.data) ? d.data : [];
          setDuplicateCount(rows.filter((row: { id: string }) => row.id !== editingId).length);
        })
        .catch(() => setDuplicateCount(0));
    }, 250);
    return () => clearTimeout(timer);
  }, [form.companyId, editingId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");
    setSaving(true);
    try {
      const url = editingId ? `/api/opportunities/${editingId}` : "/api/opportunities";
      const method = editingId ? "PUT" : "POST";
      const { estimatedValue: _est, status: rawStatus, ...restForm } = form;
      void _est;
      const baseFields = editingQuoteLockedLabel ? restForm : { ...restForm, estimatedValue: form.estimatedValue || null };
      const payload = {
        ...baseFields,
        ...(rawStatus?.trim() ? { status: rawStatus.trim() } : {}),
        companyId: form.companyId || null,
        ownerId: form.ownerId || null,
        nextFollowUp: form.nextFollowUp || null,
        closeDate: form.closeDate || null,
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
          fetchOpportunities();
        } else {
          const firstField = data.fields ? Object.values(data.fields)[0] : null;
          setFormError(String(firstField || data.error || "Failed to save opportunity"));
        }
        return;
      }
      toast.success(editingId ? "Opportunity updated" : "Opportunity created");
      notifyCrmMutation(["opportunity", "company", "dashboard"]);
      setShowForm(false);
      setEditingId(null);
      setEditingVersion(undefined);
      setEditingQuoteLockedLabel(null);
      setForm(emptyForm);
      fetchOpportunities();
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = (row: Opportunity) => {
    setFormError("");
    setDuplicateCount(0);
    setEditingQuoteLockedLabel(
      row.financialSummary?.isQuoteLinked ? row.financialSummary.sourceLabel : null
    );
    setForm({
      companyId: row.company?.id || "",
      type: row.type,
      status: row.status,
      source: row.source || "",
      industry: row.industry || "",
      priority: row.priority || "Medium",
      estimatedValue:
        row.financialSummary?.isQuoteLinked && row.financialSummary.amount
          ? String(row.financialSummary.amount)
          : row.estimatedValue !== null && row.estimatedValue !== undefined
            ? String(row.estimatedValue)
            : "",
      nextFollowUp: row.nextFollowUp ? String(row.nextFollowUp).slice(0, 10) : "",
      closeDate: row.closeDate ? String(row.closeDate).slice(0, 10) : "",
      nextStep: row.nextStep || "",
      ownerId: row.ownerId || row.owner?.id || "",
      assignedTo: row.assignedTo || row.owner?.name || "",
      notes: row.notes || "",
    });
    setEditingId(row.id);
    setEditingVersion(row.version);
    setShowForm(true);
  };

  const handleStatusChange = async (id: string, status: string) => {
    const current = opportunities.find((row) => row.id === id);
    const semantic = semanticByStatus.get(status);
    if (semantic === "won" || semantic === "lost" || semantic === "disqualified") {
      // Closing outcomes must be recorded through the outcome endpoint so the
      // reason, notes, competitor and price gap are captured together.
      router.push(`/opportunities/${id}?outcome=${encodeURIComponent(status)}`);
      return;
    }
    const res = await fetch(`/api/opportunities/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        status,
        ...(current?.version !== undefined ? { version: current.version } : {}),
      }),
    });
    if (res.ok) {
      toast.success(`Status updated to ${status}`);
      notifyCrmMutation(["opportunity", "dashboard"]);
      fetchOpportunities();
    } else {
      const data = await res.json().catch(() => ({}));
      toast.error(data.error || "Failed to update status");
      if (res.status === 409) fetchOpportunities();
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const res = await fetch(`/api/opportunities/${deleteTarget.id}`, { method: "DELETE" });
    setDeleteTarget(null);
    if (res.ok) {
      toast.success("Opportunity deleted");
      notifyCrmMutation(["opportunity", "dashboard"]);
      fetchOpportunities();
    } else {
      toast.error("Failed to delete opportunity");
    }
  };

  const hasFilters = Boolean(
    search || debouncedSearch || statusFilter || semanticFilter || typeFilter || companyFilter
  );

  const bulkActions = useMemo(
    () => [
      {
        id: "export-csv",
        label: "Export Selected CSV",
        variant: "secondary" as const,
        onClick: (selected: Opportunity[]) => {
          exportRowsToCsv(
            "opportunities-selected",
            ["Date", "Company", "Type", "Value", "Legacy Amount", "Source", "Status", "Priority", "Next Follow-Up"],
            selected.map((row) => [
              new Date(row.dateAdded).toLocaleDateString("en-PH"),
              row.company?.name || "Walk-in",
              TYPE_LABELS[row.type] || row.type,
              row.estimatedValue ?? "",
              row.legacyAmount ?? "",
              row.source || "",
              row.status,
              row.priority,
              row.nextFollowUp ? new Date(row.nextFollowUp).toLocaleDateString("en-PH") : "",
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
          <>
            <div className="inline-flex rounded-md border border-line bg-canvas p-0.5">
              <button
                type="button"
                onClick={() => setViewMode("list")}
                className={`inline-flex items-center gap-1.5 rounded px-3 py-1 text-[12px] font-medium transition-colors ${
                  viewMode === "list" ? "bg-white text-[#1e3a8a] shadow-xs" : "text-ink-muted hover:text-ink"
                }`}
              >
                <ClipboardList size={13} /> List
              </button>
              <button
                type="button"
                onClick={() => setViewMode("calendar")}
                className={`inline-flex items-center gap-1.5 rounded px-3 py-1 text-[12px] font-medium transition-colors ${
                  viewMode === "calendar" ? "bg-white text-[#1e3a8a] shadow-xs" : "text-ink-muted hover:text-ink"
                }`}
              >
                <CalendarClock size={13} /> Bid Calendar
              </button>
            </div>
            <Button
              variant="primary"
              onClick={() => {
                setEditingId(null);
                setEditingVersion(undefined);
                setEditingQuoteLockedLabel(null);
                setForm(emptyForm);
                setFormError("");
                setShowForm(true);
              }}
            >
              <Plus size={14} /> New Opportunity
            </Button>
          </>
        }
      />

      <ErrorBanner message={error} />

      <Drawer
        open={showForm}
        title={editingId ? "Edit Opportunity" : "New Opportunity"}
        subtitle="Set the core deal value, stage, and owner. Optional fields are below."
        onClose={() => {
          setShowForm(false);
          setEditingId(null);
          setEditingQuoteLockedLabel(null);
        }}
        footer={
          <div className="flex justify-end gap-2">
            <Button
              variant="secondary"
              onClick={() => {
                setShowForm(false);
                setEditingId(null);
              }}
            >
              Cancel
            </Button>
            <Button type="submit" form="opportunity-drawer-form" variant="primary" busy={saving}>
              {editingId ? "Update Opportunity" : "Create Opportunity"}
            </Button>
          </div>
        }
      >
        <form id="opportunity-drawer-form" onSubmit={handleSubmit}>
          <ErrorBanner message={formError} />
          {duplicateCount > 0 && (
            <p className="mb-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-amber-800">
              {duplicateCount} possible duplicate opportunit{duplicateCount === 1 ? "y" : "ies"} found for this
              account. You can still save, then merge duplicates from the record page.
            </p>
          )}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="Company">
              <select
                className="w-full"
                value={form.companyId}
                onChange={(e) => setForm({ ...form, companyId: e.target.value })}
              >
                <option value="">Walk-in / Unassigned</option>
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Opportunity Type">
              <select
                className="w-full"
                value={form.type}
                onChange={(e) => setForm({ ...form, type: e.target.value })}
              >
                {LEAD_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {TYPE_LABELS[t] || t}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Stage / Status">
              <select
                className="w-full"
                value={form.status || statuses.find((s) => !isClosingSemantic(semanticByStatus.get(s))) || ""}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
              >
                {statuses
                  .filter((s) => s === form.status || !isClosingSemantic(semanticByStatus.get(s)))
                  .map((status) => (
                    <option key={status} value={status}>{status}</option>
                  ))}
              </select>
            </FormField>
            <FormField label="Priority">
              <select
                className="w-full"
                value={form.priority}
                onChange={(e) => setForm({ ...form, priority: e.target.value })}
              >
                {PRIORITIES.map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </select>
            </FormField>
            <FormField
              label={
                editingQuoteLockedLabel
                  ? `Estimated Value (${editingQuoteLockedLabel})`
                  : "Estimated Value (PHP)"
              }
            >
              <MoneyInput
                prefix={null}
                disabled={Boolean(editingQuoteLockedLabel)}
                value={form.estimatedValue}
                onChange={(value) => setForm({ ...form, estimatedValue: value })}
                placeholder="0.00"
              />
            </FormField>
            <FormField label="Sales Owner">
              <select
                className="w-full"
                value={form.ownerId}
                onChange={(e) => {
                  const u = assignableUsers.find((user) => user.id === e.target.value);
                  setForm({
                    ...form,
                    ownerId: e.target.value,
                    assignedTo: u ? u.name : form.assignedTo,
                  });
                }}
              >
                <option value="">Unassigned</option>
                {assignableUsers.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Next Follow-Up" span={2}>
              <input
                type="date"
                className="w-full"
                value={form.nextFollowUp}
                onChange={(e) => setForm({ ...form, nextFollowUp: e.target.value })}
              />
            </FormField>

            <CollapsibleSection
              title="More details (close date, next step, source, industry, notes)"
              defaultOpen={Boolean(editingId || form.closeDate || form.nextStep || form.source || form.notes)}
              className="sm:col-span-2"
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <FormField label="Expected Close Date">
                  <input
                    type="date"
                    className="w-full"
                    value={form.closeDate}
                    onChange={(e) => setForm({ ...form, closeDate: e.target.value })}
                  />
                </FormField>
                <FormField label="Next Step">
                  <input
                    className="w-full"
                    value={form.nextStep}
                    onChange={(e) => setForm({ ...form, nextStep: e.target.value })}
                    placeholder="e.g. Submit revised quotation"
                  />
                </FormField>
                <FormField label="Source">
                  <select
                    className="w-full"
                    value={form.source}
                    onChange={(e) => setForm({ ...form, source: e.target.value })}
                  >
                    <option value="">Select source…</option>
                    {LEAD_SOURCES.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                    {form.source && !(LEAD_SOURCES as readonly string[]).includes(form.source) && (
                      <option value={form.source}>{form.source}</option>
                    )}
                  </select>
                </FormField>
                <FormField label="Industry">
                  <select
                    className="w-full"
                    value={form.industry}
                    onChange={(e) => setForm({ ...form, industry: e.target.value })}
                  >
                    <option value="">Select industry…</option>
                    {industries.map((ind) => (
                      <option key={ind} value={ind}>{ind}</option>
                    ))}
                    {form.industry && !industries.includes(form.industry) && (
                      <option value={form.industry}>{form.industry}</option>
                    )}
                  </select>
                </FormField>
                <FormField label="Notes" span={2}>
                  <textarea
                    rows={2}
                    className="w-full"
                    value={form.notes}
                    onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  />
                </FormField>
              </div>
            </CollapsibleSection>
          </div>
        </form>
      </Drawer>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete opportunity"
        message={`Delete the opportunity for "${deleteTarget?.name}"? This cannot be undone.`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />

      {viewMode === "calendar" ? (
        <BidCalendar />
      ) : (
        <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <SearchInput
          placeholder="Search opportunities..."
          value={search}
          onChange={(v) => {
            setSearch(v);
            setPage(1);
          }}
        />
        <select
          value={typeFilter}
          onChange={(e) => {
            setTypeFilter(e.target.value);
            setStatusFilter("");
            setPage(1);
          }}
        >
          <option value="">All Types</option>
          {LEAD_TYPES.map((t) => (
            <option key={t} value={t}>
              {TYPE_LABELS[t] || t}
            </option>
          ))}
        </select>
        <select
          value={semanticFilter}
          onChange={(e) => {
            setSemanticFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All Outcomes</option>
          {Object.entries(STATUS_SEMANTIC_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All Statuses</option>
          {statuses.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <select
          value={companyFilter}
          onChange={(e) => {
            setCompanyFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All Companies</option>
          {companies.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>

      <div className="page-scroll">
        <ListView<Opportunity>
          listKey="opportunities"
          rows={opportunities}
          getRowId={(row) => row.id}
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
          activeFilters={{ search, typeFilter, statusFilter, semanticFilter, companyFilter }}
          onApplyView={(view) => {
            const f = view.filters || {};
            setSearch(f.search || "");
            setTypeFilter(f.typeFilter || "");
            setStatusFilter(f.statusFilter || "");
            setSemanticFilter(f.semanticFilter || "");
            setPage(1);
          }}
          bulkActions={bulkActions}
          kanban={{
            stages: statuses,
            getStage: (row) => row.status,
            onMoveStage: (row, nextStage) => handleStatusChange(row.id, nextStage),
            renderCard: (row) => (
              <div className="space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="font-semibold text-ink">
                    {row.company ? (
                      <Link href={`/companies/${row.company.id}`} className="text-brand hover:underline">
                        {row.company.name}
                      </Link>
                    ) : (
                      "Walk-in"
                    )}
                  </div>
                  <Badge color={row.priority === "High" ? "red" : row.priority === "Low" ? "gray" : "blue"}>
                    {row.priority}
                  </Badge>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-ink-muted">
                  <span>{TYPE_LABELS[row.type] || row.type}</span>
                  <span className="font-medium text-ink">{fmtMoney(row.estimatedValue)}</span>
                </div>
                {typeof row.probability === "number" && (
                  <div className="text-[11px] text-ink-muted">{row.probability}% probability</div>
                )}
                {(() => {
                  const countdown = bidDeadlineCountdown(row.bidDeadline);
                  if (!countdown) return null;
                  return (
                    <div>
                      <Badge color={countdown.tone}>{countdown.label}</Badge>
                    </div>
                  );
                })()}
                <div className="flex items-center justify-between pt-1">
                  <span className="text-[11px] text-ink-muted">
                    {row.nextFollowUp
                      ? `Follow-up ${new Date(row.nextFollowUp).toLocaleDateString("en-PH")}`
                      : "No follow-up"}
                  </span>
                  <Button variant="ghost" size="sm" onClick={() => handleEdit(row)}>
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
              sortValue: (row) => new Date(row.dateAdded),
              cellClassName: "whitespace-nowrap text-ink-muted",
              render: (row) => new Date(row.dateAdded).toLocaleDateString("en-PH"),
            },
            {
              key: "company",
              label: "Company",
              locked: true,
              sortable: true,
              sortValue: (row) => row.company?.name || "Walk-in",
              cellClassName: "font-medium text-ink",
              render: (row) =>
                row.company ? (
                  <Link href={`/companies/${row.company.id}`} className="text-brand hover:underline">
                    {row.company.name}
                  </Link>
                ) : (
                  "Walk-in"
                ),
            },
            {
              key: "type",
              label: "Type",
              sortable: true,
              sortValue: (row) => TYPE_LABELS[row.type] || row.type,
              render: (row) => <Badge color="blue">{TYPE_LABELS[row.type] || row.type}</Badge>,
            },
            {
              key: "estimatedValue",
              label: "Value",
              sortable: true,
              sortValue: (row) =>
                row.estimatedValue !== null && row.estimatedValue !== undefined
                  ? Number(row.estimatedValue)
                  : null,
              cellClassName: "whitespace-nowrap text-ink",
              render: (row) => fmtMoney(row.estimatedValue),
            },
            {
              key: "source",
              label: "Source",
              sortable: true,
              sortValue: (row) => row.source || "",
              cellClassName: "text-ink-muted",
              render: (row) => row.source || "—",
            },
            {
              key: "status",
              label: "Status",
              sortable: true,
              sortValue: (row) => row.status,
              render: (row) => (
                <select
                  aria-label="Opportunity status"
                  value={row.status}
                  onChange={(e) => handleStatusChange(row.id, e.target.value)}
                  className="min-h-0 px-1.5 py-0.5 text-[11px]"
                >
                  {statuses.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              ),
            },
            {
              key: "probability",
              label: "Prob.",
              sortable: true,
              sortValue: (row) => row.probability ?? null,
              cellClassName: "whitespace-nowrap text-ink-muted",
              render: (row) => (typeof row.probability === "number" ? `${row.probability}%` : "—"),
            },
            {
              key: "priority",
              label: "Priority",
              sortable: true,
              sortValue: (row) => row.priority,
              render: (row) => (
                <Badge color={row.priority === "High" ? "red" : row.priority === "Low" ? "gray" : "blue"}>
                  {row.priority}
                </Badge>
              ),
            },
            {
              key: "nextFollowUp",
              label: "Next Follow-Up",
              sortable: true,
              sortValue: (row) => (row.nextFollowUp ? new Date(row.nextFollowUp) : null),
              cellClassName: "whitespace-nowrap text-ink-muted",
              render: (row) =>
                row.nextFollowUp ? new Date(row.nextFollowUp).toLocaleDateString("en-PH") : "—",
            },
            {
              key: "bidDeadline",
              label: "Bid Deadline",
              sortable: true,
              sortValue: (row) => (row.bidDeadline ? new Date(row.bidDeadline) : null),
              cellClassName: "whitespace-nowrap",
              render: (row) => {
                const countdown = bidDeadlineCountdown(row.bidDeadline);
                if (!row.bidDeadline) return <span className="text-ink-muted">—</span>;
                return (
                  <span className="inline-flex items-center gap-1.5">
                    <span className="text-ink-muted">
                      {new Date(row.bidDeadline).toLocaleDateString("en-PH")}
                    </span>
                    {countdown && <Badge color={countdown.tone}>{countdown.label}</Badge>}
                  </span>
                );
              },
            },
            {
              key: "actions",
              label: "Actions",
              locked: true,
              cellClassName: "whitespace-nowrap",
              render: (row) => (
                <>
                  <Link
                    href={`/opportunities/${row.id}`}
                    className="px-1 text-[11px] font-medium text-brand hover:underline"
                  >
                    Open
                  </Link>
                  <Button variant="ghost" size="sm" onClick={() => handleEdit(row)}>
                    <Pencil size={12} /> Edit
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-danger"
                    onClick={() => setDeleteTarget({ id: row.id, name: row.company?.name || "Walk-in" })}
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
        </>
      )}
    </div>
  );
}
