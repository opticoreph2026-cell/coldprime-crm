"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { notifyCrmMutation, useCrmSync } from "@/lib/crm-sync";
import {
  ACCREDITATION_STATUSES,
  ACCREDITATION_STATUS_LABELS,
} from "@/lib/enums";
import type { Accreditation, CompanyOption } from "@/lib/types";
import type { SavedListView } from "@/lib/list-view";
import { ListView } from "@/components/crm/list-view";
import {
  Badge,
  Button,
  CollapsibleSection,
  ConfirmDialog,
  Drawer,
  ErrorBanner,
  FormField,
  PageHeader,
  Pagination,
  SearchInput,
} from "@/components/ui";

const ACCREDITATION_BUILT_IN_VIEWS: SavedListView[] = [
  { id: "all", name: "All Accreditations", filters: {} },
  { id: "under_review", name: "Under Review", filters: { statusFilter: "UNDER_REVIEW" } },
  { id: "submitted", name: "Documents Submitted", filters: { statusFilter: "DOCUMENTS_SUBMITTED" } },
  { id: "accredited", name: "Accredited", filters: { statusFilter: "ACCREDITED" } },
];

const emptyForm = {
  companyId: "",
  status: "NOT_STARTED",
  submittedAt: "",
  decisionAt: "",
  notes: "",
};

const fmtDate = (value?: string | null) =>
  value
    ? new Date(value).toLocaleDateString("en-PH", {
        year: "numeric",
        month: "short",
        day: "numeric",
      })
    : "—";

const toDateInput = (value?: string | null) =>
  value ? new Date(value).toISOString().slice(0, 10) : "";

function statusColor(status: string): "green" | "red" | "yellow" | "blue" | "gray" {
  if (status === "ACCREDITED") return "green";
  if (status === "REJECTED") return "red";
  if (status === "UNDER_REVIEW") return "yellow";
  if (status === "DOCUMENTS_SUBMITTED") return "blue";
  return "gray";
}

export default function AccreditationsPage() {
  const [accreditations, setAccreditations] = useState<Accreditation[]>([]);
  const [companies, setCompanies] = useState<CompanyOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [queryReady, setQueryReady] = useState(false);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [companyFilter, setCompanyFilter] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState("");

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingVersion, setEditingVersion] = useState<number | undefined>(undefined);
  const [form, setForm] = useState(emptyForm);
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const initialStatus = params.get("status") || "";
    const initialCompany = params.get("companyId") || "";
    if (ACCREDITATION_STATUSES.includes(initialStatus as (typeof ACCREDITATION_STATUSES)[number])) {
      setStatusFilter(initialStatus);
    }
    if (initialCompany) setCompanyFilter(initialCompany);
    if (params.get("new") === "1") {
      setForm({ ...emptyForm, companyId: initialCompany });
      setEditingId(null);
      setEditingVersion(undefined);
      setShowForm(true);
    }
    setQueryReady(true);
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    fetch("/api/companies?limit=999")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (Array.isArray(data?.data)) {
          setCompanies(data.data.map((c: CompanyOption) => ({ id: c.id, name: c.name })));
        }
      })
      .catch(() => {});
  }, []);

  const fetchAccreditations = useCallback(async () => {
    if (!queryReady) return;
    try {
      setError("");
      const params = new URLSearchParams({ page: String(page), limit: "50" });
      if (debouncedSearch) params.set("search", debouncedSearch);
      if (statusFilter) params.set("status", statusFilter);
      if (companyFilter) params.set("companyId", companyFilter);
      const res = await fetch(`/api/accreditations?${params}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Failed to load accreditations");
        return;
      }
      setAccreditations(data.data || []);
      setTotal(data.pagination?.total || 0);
    } catch {
      setError("Failed to load accreditations");
    } finally {
      setLoading(false);
    }
  }, [queryReady, page, debouncedSearch, statusFilter, companyFilter]);

  useEffect(() => {
    fetchAccreditations();
  }, [fetchAccreditations]);

  useCrmSync(["accreditation", "company", "opportunity", "notification"], fetchAccreditations);

  const openCreate = () => {
    setForm({ ...emptyForm, companyId: companyFilter });
    setEditingId(null);
    setEditingVersion(undefined);
    setFormError("");
    setShowForm(true);
  };

  const openEdit = (accreditation: Accreditation) => {
    setForm({
      companyId: accreditation.companyId,
      status: accreditation.status,
      submittedAt: toDateInput(accreditation.submittedAt),
      decisionAt: toDateInput(accreditation.decisionAt),
      notes: accreditation.notes || "",
    });
    setEditingId(accreditation.id);
    setEditingVersion(accreditation.version);
    setFormError("");
    setShowForm(true);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError("");
    if (!editingId && !form.companyId) {
      setFormError("Select a company.");
      return;
    }
    setSaving(true);
    try {
      const url = editingId ? `/api/accreditations/${editingId}` : "/api/accreditations";
      const method = editingId ? "PUT" : "POST";
      const payload = {
        ...(editingId ? {} : { companyId: form.companyId }),
        status: form.status,
        submittedAt: form.submittedAt || null,
        decisionAt: form.decisionAt || null,
        notes: form.notes,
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
          setFormError(
            data.error || "This accreditation was modified by another user. Reloading latest data."
          );
          fetchAccreditations();
          return;
        }
        const firstField = data.fields ? Object.values(data.fields)[0] : null;
        setFormError(String(firstField || data.error || "Failed to save accreditation"));
        return;
      }
      toast.success(
        data.companyPromoted
          ? "Accreditation updated · Company promoted to Active"
          : editingId
            ? "Accreditation updated"
            : "Accreditation created"
      );
      notifyCrmMutation(["accreditation", "company", "opportunity", "dashboard", "notification"]);
      setShowForm(false);
      setEditingId(null);
      setEditingVersion(undefined);
      setForm(emptyForm);
      fetchAccreditations();
    } catch {
      setFormError("Network error while saving accreditation");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    const res = await fetch(`/api/accreditations/${target.id}`, { method: "DELETE" });
    if (res.ok) {
      toast.success("Accreditation deleted");
      fetchAccreditations();
    } else {
      const data = await res.json().catch(() => ({}));
      toast.error(data.error || "Failed to delete accreditation");
    }
  };

  const hasFilters = Boolean(search || debouncedSearch || statusFilter || companyFilter);

  const companyOptions = useMemo(() => {
    if (companyFilter && !companies.some((c) => c.id === companyFilter)) {
      const record = accreditations.find((a) => a.companyId === companyFilter);
      if (record?.company) {
        return [{ id: record.company.id, name: record.company.name }, ...companies];
      }
    }
    return companies;
  }, [companies, companyFilter, accreditations]);

  return (
    <div className="page">
      <PageHeader
        title="Accreditations"
        subtitle={`${total} accreditation${total === 1 ? "" : "s"} total`}
        actions={
          <Button variant="primary" onClick={openCreate}>
            <Plus size={14} /> New Accreditation
          </Button>
        }
      />

      <ErrorBanner message={error} />

      <Drawer
        open={showForm}
        title={editingId ? "Edit Accreditation" : "New Accreditation"}
        onClose={() => {
          setShowForm(false);
          setEditingId(null);
          setEditingVersion(undefined);
        }}
        footer={
          <div className="flex justify-end gap-2">
            <Button
              variant="secondary"
              onClick={() => {
                setShowForm(false);
                setEditingId(null);
                setEditingVersion(undefined);
              }}
            >
              Cancel
            </Button>
            <Button type="submit" form="accreditation-drawer-form" variant="primary" busy={saving}>
              {editingId ? "Update Accreditation" : "Create Accreditation"}
            </Button>
          </div>
        }
      >
        <form id="accreditation-drawer-form" onSubmit={handleSubmit}>
          <ErrorBanner message={formError} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="Company" required>
              <select
                required
                className="w-full"
                value={form.companyId}
                disabled={Boolean(editingId)}
                onChange={(e) => setForm({ ...form, companyId: e.target.value })}
              >
                <option value="">Select company…</option>
                {companyOptions.map((company) => (
                  <option key={company.id} value={company.id}>
                    {company.name}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Status">
              <select
                className="w-full"
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
              >
                {ACCREDITATION_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {ACCREDITATION_STATUS_LABELS[status] || status}
                  </option>
                ))}
              </select>
            </FormField>
            <CollapsibleSection
              title="More details (dates, notes)"
              defaultOpen={Boolean(editingId || form.submittedAt || form.decisionAt || form.notes)}
              className="sm:col-span-2"
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <FormField label="Submitted Date">
                  <input
                    type="date"
                    className="w-full"
                    value={form.submittedAt}
                    onChange={(e) => setForm({ ...form, submittedAt: e.target.value })}
                  />
                </FormField>
                <FormField label="Decision Date">
                  <input
                    type="date"
                    className="w-full"
                    value={form.decisionAt}
                    onChange={(e) => setForm({ ...form, decisionAt: e.target.value })}
                  />
                </FormField>
                <FormField label="Notes" span={2}>
                  <textarea
                    rows={3}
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
        title="Delete accreditation"
        message={`Delete the accreditation for "${deleteTarget?.name}"? Linked activities and documents will remain but lose this accreditation link.`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <SearchInput
          placeholder="Search accreditations..."
          value={search}
          onChange={(value) => {
            setSearch(value);
            setPage(1);
          }}
        />
        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All Statuses</option>
          {ACCREDITATION_STATUSES.map((status) => (
            <option key={status} value={status}>
              {ACCREDITATION_STATUS_LABELS[status] || status}
            </option>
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
          {companyOptions.map((company) => (
            <option key={company.id} value={company.id}>
              {company.name}
            </option>
          ))}
        </select>
        {hasFilters && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setSearch("");
              setStatusFilter("");
              setCompanyFilter("");
              setPage(1);
            }}
          >
            Clear
          </Button>
        )}
      </div>

      <div className="page-scroll">
        {error ? (
          <ErrorBanner message={error} />
        ) : (
          <ListView<Accreditation>
            listKey="accreditations"
            rows={accreditations}
            getRowId={(row) => row.id}
            loading={loading}
            hasActiveFilters={Boolean(hasFilters)}
            emptyMessage="No accreditations yet — create one for a company."
            emptyFilteredMessage="No accreditations match the active filters"
            emptyAction={
              <Button variant="primary" size="sm" onClick={openCreate}>
                <Plus size={14} /> New Accreditation
              </Button>
            }
            builtInViews={ACCREDITATION_BUILT_IN_VIEWS}
            activeFilters={{ search, statusFilter, companyFilter }}
            onApplyView={(view) => {
              const filters = view.filters || {};
              setSearch(filters.search || "");
              setStatusFilter(filters.statusFilter || "");
              setPage(1);
            }}
            columns={[
              {
                key: "company",
                label: "Company",
                locked: true,
                sortable: true,
                sortValue: (row) => row.company?.name || "",
                cellClassName: "font-medium",
                render: (row) => (
                  <Link
                    href={`/accreditations/${row.id}`}
                    className="text-brand hover:underline"
                  >
                    {row.company?.name || "Accreditation"}
                  </Link>
                ),
              },
              {
                key: "status",
                label: "Status",
                sortable: true,
                sortValue: (row) => row.status,
                render: (row) => (
                  <Badge color={statusColor(row.status)}>
                    {ACCREDITATION_STATUS_LABELS[row.status] || row.status}
                  </Badge>
                ),
              },
              {
                key: "submitted",
                label: "Submitted",
                sortable: true,
                sortValue: (row) => row.submittedAt || "",
                cellClassName: "whitespace-nowrap",
                render: (row) => fmtDate(row.submittedAt),
              },
              {
                key: "decision",
                label: "Decision",
                sortable: true,
                sortValue: (row) => row.decisionAt || "",
                cellClassName: "whitespace-nowrap",
                render: (row) => fmtDate(row.decisionAt),
              },
              {
                key: "updated",
                label: "Updated",
                sortable: true,
                sortValue: (row) => row.updatedAt || "",
                cellClassName: "whitespace-nowrap",
                render: (row) => fmtDate(row.updatedAt),
              },
              {
                key: "activities",
                label: "Activities",
                sortable: true,
                sortValue: (row) => row._count?.activities ?? 0,
                render: (row) => row._count?.activities ?? 0,
              },
              {
                key: "documents",
                label: "Documents",
                sortable: true,
                sortValue: (row) => row._count?.documents ?? 0,
                render: (row) => row._count?.documents ?? 0,
              },
              {
                key: "actions",
                label: "Actions",
                locked: true,
                cellClassName: "whitespace-nowrap",
                render: (row) => (
                  <>
                    <Button variant="ghost" size="sm" onClick={() => openEdit(row)}>
                      <Pencil size={12} /> Edit
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-danger"
                      onClick={() =>
                        setDeleteTarget({
                          id: row.id,
                          name: row.company?.name || "this company",
                        })
                      }
                    >
                      <Trash2 size={12} /> Delete
                    </Button>
                  </>
                ),
              },
            ]}
          />
        )}
      </div>

      {total > 50 && <Pagination page={page} total={total} onPage={setPage} />}
    </div>
  );
}
