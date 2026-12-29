"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Copy, ExternalLink, Plus, Trash2 } from "lucide-react";
import { useSession } from "next-auth/react";
import { toast } from "sonner";
import { fmtMoney } from "@/lib/format-number";
import { QUOTATION_PRIORITIES } from "@/lib/enums";
import { bidDeadlineCountdown } from "@/lib/bid-deadline";
import { notifyCrmMutation, useCrmSync } from "@/lib/crm-sync";
import { useCapabilities } from "@/components/shell/capabilities-context";
import { ListView, type ListViewColumn } from "@/components/crm/list-view";
import type { SavedListView } from "@/lib/list-view";
import {
  AvatarBadge,
  Badge,
  Button,
  CollapsibleSection,
  ConfirmDialog,
  Drawer,
  ErrorBanner,
  FormField,
  LoadingState,
  PageHeader,
  Pagination,
  SearchInput,
} from "@/components/ui";

interface QuotationRow {
  id: string;
  quoteNumber: string;
  title: string;
  status: string;
  vatDisplayMode: string;
  validUntil: string | null;
  dueDate: string | null;
  priority: string;
  currentRevisionNumber: number;
  revisionCount: number;
  lineCount: number;
  updatedAt: string;
  company: { id: string; name: string } | null;
  opportunity: { id: string; status: string; company?: { name: string } | null } | null;
  owner: { id: string; name: string } | null;
  assignee: { id: string; name: string; email?: string | null } | null;
  currentRevision: {
    revisionNumber: number;
    grossInclusive: string;
    netExclusive: string;
    discountAmount: string;
    vatAmount: string;
    internalCost?: string;
    marginAmount?: string;
    marginPct?: string | null;
    isFrozen: boolean;
  } | null;
}

const QUOTE_BUILT_IN_VIEWS: SavedListView[] = [
  { id: "all", name: "All Quotations", filters: {} },
  { id: "mine", name: "Assigned to Me", filters: { scope: "mine" } },
  { id: "overdue", name: "Overdue Deadlines", filters: { overdue: "1" } },
  { id: "draft", name: "Drafts", filters: { status: "DRAFT" } },
  { id: "issued", name: "Issued", filters: { status: "ISSUED" } },
  { id: "accepted", name: "Accepted", filters: { status: "ACCEPTED" } },
];

const PRIORITY_BADGE: Record<string, "red" | "yellow" | "blue" | "gray"> = {
  Urgent: "red",
  High: "yellow",
  Normal: "blue",
  Low: "gray",
};

const STATUS_BADGE: Record<string, "gray" | "blue" | "green" | "yellow" | "red" | "navy"> = {
  DRAFT: "gray",
  IN_REVIEW: "yellow",
  ISSUED: "blue",
  ACCEPTED: "green",
  SUPERSEDED: "navy",
  CANCELLED: "red",
};

function QuotationsPageContent() {
  const { data: session } = useSession();
  const currentUserId = session?.user?.id || "";
  const router = useRouter();
  const searchParams = useSearchParams();
  const caps = useCapabilities();
  const canViewCost = caps.has("cost.view");
  const canViewMargin = caps.has("margin.view");
  const canWrite = caps.has("crm.write");

  const [rows, setRows] = useState<QuotationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [status, setStatus] = useState("");
  const [assigneeFilter, setAssigneeFilter] = useState("");
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState("");

  const [createOpen, setCreateOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState("");
  const [opportunities, setOpportunities] = useState<{ id: string; label: string; companyId?: string }[]>([]);
  const [companies, setCompanies] = useState<{ id: string; name: string }[]>([]);
  const [assignableUsers, setAssignableUsers] = useState<{ id: string; name: string; role: string }[]>([]);
  const [form, setForm] = useState({
    title: "",
    opportunityId: "",
    companyId: "",
    assigneeId: "",
    dueDate: "",
    priority: "Normal",
    vatDisplayMode: "exclusive",
    validUntil: "",
    notes: "",
    templateQuotationId: "",
  });
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; label: string } | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 250);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    const oppParam = searchParams.get("opportunityId");
    const companyParam = searchParams.get("companyId");
    const newParam = searchParams.get("new");
    if (oppParam || companyParam || newParam === "1") {
      setForm((prev) => ({
        ...prev,
        opportunityId: oppParam || prev.opportunityId,
        companyId: companyParam || prev.companyId,
      }));
      setCreateOpen(true);
      const next = new URLSearchParams(window.location.search);
      next.delete("opportunityId");
      next.delete("companyId");
      next.delete("new");
      const qs = next.toString();
      window.history.replaceState({}, "", `${window.location.pathname}${qs ? `?${qs}` : ""}`);
    }
  }, [searchParams]);

  const fetchQuotations = useCallback(async () => {
    try {
      setError("");
      const params = new URLSearchParams({ page: String(page), limit: "50" });
      if (debouncedSearch) params.set("search", debouncedSearch);
      if (status) params.set("status", status);
      if (assigneeFilter) params.set("assigneeId", assigneeFilter);
      if (overdueOnly) params.set("overdue", "1");
      const res = await fetch(`/api/quotations?${params}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to load quotations");
        return;
      }
      setRows(data.data || []);
      setTotal(data.pagination?.total ?? 0);
    } catch {
      setError("Network error while loading quotations");
    } finally {
      setLoading(false);
    }
  }, [page, debouncedSearch, status, assigneeFilter, overdueOnly]);

  useEffect(() => {
    fetchQuotations();
  }, [fetchQuotations]);

  useCrmSync(["quotation", "opportunity", "company", "notification"], fetchQuotations);

  useEffect(() => {
    fetch("/api/users/assignable")
      .then((r) => (r.ok ? r.json() : { data: [] }))
      .then((d) => setAssignableUsers(Array.isArray(d.data) ? d.data : []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!createOpen) return;
    Promise.all([
      fetch("/api/opportunities?limit=100").then((r) => (r.ok ? r.json() : { data: [] })),
      fetch("/api/companies?limit=100").then((r) => (r.ok ? r.json() : { data: [] })),
    ])
      .then(([oppJson, compJson]) => {
        const oppList = Array.isArray(oppJson.data) ? oppJson.data : [];
        setOpportunities(
          oppList.map((o: { id: string; status: string; company?: { id: string; name: string } | null }) => ({
            id: o.id,
            companyId: o.company?.id,
            label: `${o.company?.name || "Opportunity"} (${o.status})`,
          }))
        );
        setCompanies(Array.isArray(compJson.data) ? compJson.data : []);
      })
      .catch(() => {});
  }, [createOpen]);

  const openCreateModal = (template?: QuotationRow) => {
    setFormError("");
    setForm({
      title: template ? `${template.title} (Copy)` : "",
      opportunityId: "",
      companyId: "",
      assigneeId: template?.assignee?.id || "",
      dueDate: "",
      priority: template?.priority || "Normal",
      vatDisplayMode: template?.vatDisplayMode || "exclusive",
      validUntil: "",
      notes: "",
      templateQuotationId: template?.id || "",
    });
    setCreateOpen(true);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) {
      setFormError("Quotation title is required");
      return;
    }
    setBusy(true);
    setFormError("");
    try {
      const res = await fetch("/api/quotations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: form.title.trim(),
          opportunityId: form.opportunityId || null,
          companyId: form.companyId || null,
          assigneeId: form.assigneeId || null,
          dueDate: form.dueDate || null,
          priority: form.priority || "Normal",
          vatDisplayMode: form.vatDisplayMode,
          validUntil: form.validUntil || null,
          notes: form.notes || null,
          templateQuotationId: form.templateQuotationId || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFormError(data.error || "Failed to create quotation");
        return;
      }
      toast.success(`Created Quotation ${data.quoteNumber}`);
      notifyCrmMutation(["quotation", "opportunity", "dashboard", "notification"]);
      setCreateOpen(false);
      router.push(`/quotations/${data.id}`);
    } catch {
      setFormError("Network error creating quotation");
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/quotations/${deleteTarget.id}`, { method: "DELETE" });
      if (!res.ok) {
        const d = await res.json();
        toast.error(d.error || "Failed to delete quotation");
        return;
      }
      toast.success(`Deleted ${deleteTarget.label}`);
      setDeleteTarget(null);
      notifyCrmMutation(["quotation", "opportunity", "dashboard"]);
      fetchQuotations();
    } finally {
      setBusy(false);
    }
  };

  const columns: ListViewColumn<QuotationRow>[] = useMemo(() => {
    const base: ListViewColumn<QuotationRow>[] = [
      {
        key: "quoteNumber",
        label: "Quote #",
        locked: true,
        sortable: true,
        sortValue: (r) => r.quoteNumber,
        render: (r) => (
          <Link href={`/quotations/${r.id}`} className="font-mono font-semibold text-navy hover:underline">
            {r.quoteNumber}
          </Link>
        ),
      },
      {
        key: "title",
        label: "Title & Account",
        locked: true,
        sortable: true,
        sortValue: (r) => r.title,
        render: (r) => (
          <div>
            <Link href={`/quotations/${r.id}`} className="font-medium text-ink hover:text-navy hover:underline">
              {r.title}
            </Link>
            {r.company && (
              <div className="text-[11px] text-ink-muted">{r.company.name}</div>
            )}
          </div>
        ),
      },
      {
        key: "status",
        label: "Status",
        render: (r) => (
          <Badge color={STATUS_BADGE[r.status] || "gray"}>{r.status}</Badge>
        ),
      },
      {
        key: "assignee",
        label: "Assignee",
        render: (r) =>
          r.assignee ? (
            <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-ink">
              <AvatarBadge name={r.assignee.name} size="sm" />
              {r.assignee.name}
            </span>
          ) : (
            <span className="text-[12px] text-ink-muted">Unassigned</span>
          ),
      },
      {
        key: "priority",
        label: "Priority",
        render: (r) => (
          <Badge color={PRIORITY_BADGE[r.priority] || "blue"}>{r.priority || "Normal"}</Badge>
        ),
      },
      {
        key: "dueDate",
        label: "Prep Deadline",
        sortable: true,
        sortValue: (r) => (r.dueDate ? new Date(r.dueDate) : null),
        render: (r) => {
          if (!r.dueDate) return <span className="text-[12px] text-ink-muted">—</span>;
          const isOpen = r.status === "DRAFT" || r.status === "IN_REVIEW";
          const countdown = isOpen ? bidDeadlineCountdown(r.dueDate) : null;
          return (
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[12px] tabular-nums">
              <span className="text-ink-muted">
                {new Date(r.dueDate).toLocaleDateString("en-PH")}
              </span>
              {countdown && <Badge color={countdown.tone}>{countdown.label}</Badge>}
            </span>
          );
        },
      },
      {
        key: "revision",
        label: "Current Rev",
        render: (r) => (
          <span className="text-[12px] tabular-nums">
            Rev {r.currentRevisionNumber} ({r.lineCount} lines)
            {r.currentRevision?.isFrozen && <Badge color="navy">Frozen</Badge>}
          </span>
        ),
      },
      {
        key: "grossInclusive",
        label: "Gross (VAT Incl.)",
        cellClassName: "text-right whitespace-nowrap font-semibold tabular-nums",
        sortable: true,
        sortValue: (r) => Number(r.currentRevision?.grossInclusive ?? 0),
        render: (r) => fmtMoney(r.currentRevision?.grossInclusive),
      },
      {
        key: "discount",
        label: "Discount",
        cellClassName: "text-right whitespace-nowrap tabular-nums",
        render: (r) => fmtMoney(r.currentRevision?.discountAmount),
      },
    ];

    if (canViewCost) {
      base.push({
        key: "internalCost",
        label: "COGS",
        cellClassName: "text-right whitespace-nowrap",
        render: (r) => fmtMoney(r.currentRevision?.internalCost),
      });
    }

    if (canViewMargin) {
      base.push({
        key: "margin",
        label: "Margin",
        cellClassName: "text-right whitespace-nowrap",
        render: (r) => {
          const rev = r.currentRevision;
          if (!rev?.marginAmount) return "—";
          return (
            <span>
              {fmtMoney(rev.marginAmount)}
              {rev.marginPct ? ` (${rev.marginPct}%)` : ""}
            </span>
          );
        },
      });
    }

    base.push({
      key: "actions",
      label: "Actions",
      locked: true,
      cellClassName: "text-right whitespace-nowrap",
      render: (r) => (
        <div className="flex justify-end gap-1.5">
          <Link
            href={`/quotations/${r.id}`}
            className="inline-flex items-center gap-1 rounded border border-line px-2 py-1 text-[12px] text-ink hover:bg-shell"
            title="Open builder"
          >
            <ExternalLink size={12} /> Open
          </Link>
          {canWrite && (
            <>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => openCreateModal(r)}
                title="Clone as new quotation"
              >
                <Copy size={12} />
              </Button>
              <Button
                variant="danger"
                size="sm"
                onClick={() => setDeleteTarget({ id: r.id, label: `${r.quoteNumber} (${r.title})` })}
                title="Delete quotation"
              >
                <Trash2 size={12} />
              </Button>
            </>
          )}
        </div>
      ),
    });

    return base;
  }, [canViewCost, canViewMargin, canWrite]);

  return (
    <div className="page">
      <PageHeader
        title="Quotations"
        subtitle="Commercial BOQ quotation builder, revisions, and Excel round-trip"
        actions={
          canWrite ? (
            <Button variant="primary" size="sm" onClick={() => openCreateModal()}>
              <Plus size={14} /> New Quotation
            </Button>
          ) : undefined
        }
      />

      {error && (
        <ErrorBanner message={error}>
          <Button variant="secondary" size="sm" onClick={fetchQuotations}>
            Retry
          </Button>
        </ErrorBanner>
      )}

      <div className="mb-3 flex flex-wrap items-center gap-2.5">
        <SearchInput
          value={search}
          onChange={(v) => {
            setSearch(v);
            setPage(1);
          }}
          placeholder="Search quote #, title, account..."
          width={320}
        />
        <select
          aria-label="Filter quotation status"
          className="w-44"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All Statuses</option>
          <option value="DRAFT">DRAFT</option>
          <option value="IN_REVIEW">IN_REVIEW</option>
          <option value="ISSUED">ISSUED</option>
          <option value="ACCEPTED">ACCEPTED</option>
          <option value="SUPERSEDED">SUPERSEDED</option>
          <option value="CANCELLED">CANCELLED</option>
        </select>
        <select
          aria-label="Filter assignee"
          className="w-44"
          value={assigneeFilter}
          onChange={(e) => {
            setAssigneeFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All Assignees</option>
          {assignableUsers.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-1.5 text-[12px] font-medium text-ink">
          <input
            type="checkbox"
            checked={overdueOnly}
            onChange={(e) => {
              setOverdueOnly(e.target.checked);
              setPage(1);
            }}
          />
          Overdue only
        </label>
      </div>

      <div className="page-scroll">
        <ListView
          listKey="quotations"
          rows={rows}
          getRowId={(r) => r.id}
          columns={columns}
          builtInViews={QUOTE_BUILT_IN_VIEWS}
          activeFilters={{
            status,
            assigneeFilter,
            ...(overdueOnly ? { overdue: "1" } : {}),
          }}
          onApplyView={(view) => {
            setStatus(String(view.filters?.status || ""));
            if (view.filters?.scope === "mine" && currentUserId) {
              setAssigneeFilter(currentUserId);
            } else {
              setAssigneeFilter(String(view.filters?.assigneeFilter || ""));
            }
            setOverdueOnly(view.filters?.overdue === "1");
            setPage(1);
          }}
          loading={loading}
          hasActiveFilters={Boolean(debouncedSearch || status || assigneeFilter || overdueOnly)}
          emptyMessage="No quotations created yet."
          emptyAction={
            canWrite ? (
              <Button variant="primary" size="sm" onClick={() => openCreateModal()}>
                <Plus size={14} /> Create First Quotation
              </Button>
            ) : undefined
          }
        />
      </div>

      <Pagination page={page} total={total} limit={50} onPage={setPage} />

      <Drawer
        open={createOpen}
        title={form.templateQuotationId ? "Clone Quotation from Template" : "New Commercial Quotation"}
        subtitle="Link to an opportunity/account and assign a preparer & deadline."
        onClose={() => setCreateOpen(false)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="quotation-create-form" variant="primary" busy={busy}>
              Create Quotation
            </Button>
          </>
        }
      >
        <form id="quotation-create-form" onSubmit={handleCreate} className="space-y-3">
          {formError && <ErrorBanner message={formError} />}
          <FormField label="Quotation Title" required>
            <input
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="e.g. VRF System Supply & Installation — Tower A"
              required
            />
          </FormField>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="Linked Opportunity">
              <select
                value={form.opportunityId}
                onChange={(e) => {
                  const opp = opportunities.find((o) => o.id === e.target.value);
                  setForm({
                    ...form,
                    opportunityId: e.target.value,
                    companyId: opp?.companyId || form.companyId,
                  });
                }}
              >
                <option value="">— Optional —</option>
                {opportunities.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.label}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Account">
              <select
                value={form.companyId}
                onChange={(e) => setForm({ ...form, companyId: e.target.value })}
              >
                <option value="">— Optional —</option>
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </FormField>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <FormField label="Assign To">
              <select
                value={form.assigneeId}
                onChange={(e) => setForm({ ...form, assigneeId: e.target.value })}
              >
                <option value="">Unassigned</option>
                {assignableUsers.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Priority">
              <select
                value={form.priority}
                onChange={(e) => setForm({ ...form, priority: e.target.value })}
              >
                {QUOTATION_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Prep Deadline">
              <input
                type="date"
                value={form.dueDate}
                onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
              />
            </FormField>
          </div>

          <CollapsibleSection title="More details (VAT display mode, validity, notes)" defaultOpen={Boolean(form.validUntil || form.notes)}>
            <div className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <FormField label="VAT Display Mode">
                  <select
                    value={form.vatDisplayMode}
                    onChange={(e) => setForm({ ...form, vatDisplayMode: e.target.value })}
                  >
                    <option value="exclusive">Exclusive (Net + 12% VAT)</option>
                    <option value="inclusive">Inclusive</option>
                    <option value="both">Both Exclusive &amp; Inclusive</option>
                  </select>
                </FormField>
                <FormField label="Valid Until">
                  <input
                    type="date"
                    value={form.validUntil}
                    onChange={(e) => setForm({ ...form, validUntil: e.target.value })}
                  />
                </FormField>
              </div>
              <FormField label="Notes">
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                />
              </FormField>
            </div>
          </CollapsibleSection>
        </form>
      </Drawer>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Quotation"
        message={`Soft-delete ${deleteTarget?.label || "this quotation"}?`}
        confirmLabel="Delete"
        busy={busy}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

export default function QuotationsPage() {
  return (
    <Suspense fallback={<LoadingState message="Loading Quotations..." />}>
      <QuotationsPageContent />
    </Suspense>
  );
}
