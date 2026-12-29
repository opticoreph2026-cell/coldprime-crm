"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Award, ExternalLink, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { Competitor } from "@/lib/types";
import { notifyCrmMutation, useCrmSync } from "@/lib/crm-sync";
import { exportRowsToCsv, type SavedListView } from "@/lib/list-view";
import { ListView } from "@/components/crm/list-view";
import {
  Badge,
  Button,
  ConfirmDialog,
  Drawer,
  ErrorBanner,
  FormField,
  PageHeader,
  SearchInput,
} from "@/components/ui";

const COMPETITOR_BUILT_IN_VIEWS: SavedListView[] = [
  { id: "all", name: "All Competitors", filters: {} },
  { id: "active", name: "Active Only", filters: { showInactive: "false" } },
];

const emptyForm = {
  name: "",
  brandsCarried: "",
  typicalPricing: "",
  website: "",
  notes: "",
  isActive: true,
};

export default function CompetitorsPage() {
  const [competitors, setCompetitors] = useState<Competitor[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [showInactive, setShowInactive] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingVersion, setEditingVersion] = useState<number | undefined>(undefined);
  const [deleteTarget, setDeleteTarget] = useState<Competitor | null>(null);
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(emptyForm);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("new") === "1") {
      setEditingId(null);
      setForm(emptyForm);
      setShowForm(true);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const fetchCompetitors = useCallback(async () => {
    try {
      setError("");
      const params = new URLSearchParams();
      if (debouncedSearch) params.set("search", debouncedSearch);
      if (showInactive) params.set("all", "1");
      const res = await fetch(`/api/competitors?${params}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to load competitors");
        return;
      }
      setCompetitors(Array.isArray(data.data) ? data.data : []);
    } catch {
      setError("Failed to load competitors");
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, showInactive]);

  useEffect(() => {
    fetchCompetitors();
  }, [fetchCompetitors]);

  useCrmSync(["competitor", "opportunity"], fetchCompetitors);

  const openCreate = () => {
    setEditingId(null);
    setEditingVersion(undefined);
    setForm(emptyForm);
    setFormError("");
    setShowForm(true);
  };

  const openEdit = (competitor: Competitor) => {
    setEditingId(competitor.id);
    setEditingVersion(competitor.version);
    setForm({
      name: competitor.name,
      brandsCarried: competitor.brandsCarried || "",
      typicalPricing: competitor.typicalPricing || "",
      website: competitor.website || "",
      notes: competitor.notes || "",
      isActive: competitor.isActive,
    });
    setFormError("");
    setShowForm(true);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setFormError("");
    try {
      const url = editingId ? `/api/competitors/${editingId}` : "/api/competitors";
      const method = editingId ? "PUT" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          editingId && editingVersion !== undefined ? { ...form, version: editingVersion } : form
        ),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 409 && data.code === "CONFLICT") {
          setFormError(data.error || "Competitor was updated by another user. Refreshing...");
          fetchCompetitors();
          return;
        }
        const firstField = data.fields ? Object.values(data.fields)[0] : null;
        setFormError(String(firstField || data.error || "Failed to save competitor"));
        return;
      }
      toast.success(editingId ? "Competitor updated" : "Competitor added");
      notifyCrmMutation(["competitor", "opportunity"]);
      setShowForm(false);
      setEditingId(null);
      setEditingVersion(undefined);
      fetchCompetitors();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const res = await fetch(`/api/competitors/${deleteTarget.id}`, { method: "DELETE" });
    setDeleteTarget(null);
    if (res.ok) {
      toast.success("Competitor removed");
      notifyCrmMutation(["competitor", "opportunity"]);
      fetchCompetitors();
    } else {
      const data = await res.json().catch(() => ({}));
      toast.error(data.error || "Failed to remove competitor");
    }
  };

  const hasFilters = Boolean(search || debouncedSearch || !showInactive || error);

  const competitorBulkActions = useMemo(
    () => [
      {
        id: "export-csv",
        label: "Export Selected CSV",
        variant: "secondary" as const,
        onClick: (selected: Competitor[]) => {
          exportRowsToCsv(
            "competitors-selected",
            ["Name", "Brands Carried", "Typical Pricing", "Website", "Opportunities", "Status"],
            selected.map((c) => [
              c.name,
              c.brandsCarried || "",
              c.typicalPricing || "",
              c.website || "",
              String(c._count?.opportunities ?? 0),
              c.isActive ? "Active" : "Inactive",
            ])
          );
          toast.success(`Exported ${selected.length} selected competitors`);
        },
      },
    ],
    []
  );

  return (
    <div className="page">
      <PageHeader
        title="Competitors"
        subtitle={`${competitors.length} competitor${competitors.length === 1 ? "" : "s"} in the register`}
        actions={
          <Button variant="primary" onClick={openCreate}>
            <Plus size={14} /> New Competitor
          </Button>
        }
      />

      <ErrorBanner message={error} />

      <Drawer
        open={showForm}
        title={editingId ? "Edit Competitor" : "New Competitor"}
        onClose={() => {
          setShowForm(false);
          setEditingId(null);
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
            <Button type="submit" form="competitor-drawer-form" variant="primary" busy={saving}>
              {editingId ? "Update Competitor" : "Add Competitor"}
            </Button>
          </div>
        }
      >
        <form id="competitor-drawer-form" onSubmit={handleSubmit}>
          <ErrorBanner message={formError} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="Name" required>
              <input
                required
                className="w-full"
                value={form.name}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
              />
            </FormField>
            <FormField label="Website">
              <input
                className="w-full"
                value={form.website}
                onChange={(event) => setForm({ ...form, website: event.target.value })}
                placeholder="https://…"
              />
            </FormField>
            <FormField label="Brands Carried" span={2}>
              <input
                className="w-full"
                value={form.brandsCarried}
                onChange={(event) => setForm({ ...form, brandsCarried: event.target.value })}
                placeholder="e.g. Carrier, Daikin, Trane"
              />
            </FormField>
            <FormField label="Typical Pricing" span={2}>
              <input
                className="w-full"
                value={form.typicalPricing}
                onChange={(event) => setForm({ ...form, typicalPricing: event.target.value })}
                placeholder="e.g. Mid-market, 5–10% below list"
              />
            </FormField>
            <FormField label="Notes" span={2}>
              <textarea
                rows={3}
                className="w-full"
                value={form.notes}
                onChange={(event) => setForm({ ...form, notes: event.target.value })}
              />
            </FormField>
            <label className="flex items-center gap-2 text-[12px] text-ink">
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(event) => setForm({ ...form, isActive: event.target.checked })}
              />
              Active competitor
            </label>
          </div>
        </form>
      </Drawer>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Remove competitor"
        message={`Remove "${deleteTarget?.name}" from the competitor register? Linked opportunities keep their history.`}
        confirmLabel="Remove"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <SearchInput
          placeholder="Search competitors or brands…"
          value={search}
          onChange={setSearch}
        />
        <label className="flex items-center gap-2 text-[12px] text-ink">
          <input
            type="checkbox"
            checked={showInactive}
            onChange={(event) => setShowInactive(event.target.checked)}
          />
          Show inactive
        </label>
      </div>

      <div className="page-scroll">
        <ListView<Competitor>
          listKey="competitors"
          rows={competitors}
          getRowId={(c) => c.id}
          loading={loading}
          hasActiveFilters={hasFilters}
          emptyMessage="No competitors yet — add the brands you compete against to enrich win/loss analysis."
          emptyFilteredMessage="No competitors match your search."
          emptyAction={
            <Button variant="primary" size="sm" onClick={openCreate}>
              <Plus size={14} /> New Competitor
            </Button>
          }
          builtInViews={COMPETITOR_BUILT_IN_VIEWS}
          activeFilters={{ search, showInactive: String(showInactive) }}
          onApplyView={(view) => {
            setSearch(view.filters?.search || "");
            if (view.filters?.showInactive !== undefined) {
              setShowInactive(view.filters.showInactive === "true");
            }
          }}
          bulkActions={competitorBulkActions}
          columns={[
            {
              key: "name",
              label: "Name",
              locked: true,
              sortable: true,
              sortValue: (c) => c.name,
              cellClassName: "font-medium text-ink",
              render: (c) => (
                <Link href={`/competitors/${c.id}`} className="inline-flex items-center gap-1.5 text-brand hover:underline">
                  <Award size={13} className="text-ink-muted" />
                  {c.name}
                </Link>
              ),
            },
            {
              key: "brandsCarried",
              label: "Brands Carried",
              sortable: true,
              sortValue: (c) => c.brandsCarried || "",
              cellClassName: "max-w-[220px] truncate text-ink-muted",
              render: (c) => (
                <span title={c.brandsCarried || undefined}>{c.brandsCarried || "—"}</span>
              ),
            },
            {
              key: "typicalPricing",
              label: "Typical Pricing",
              cellClassName: "text-ink-muted",
              render: (c) => c.typicalPricing || "—",
            },
            {
              key: "website",
              label: "Website",
              render: (c) =>
                c.website ? (
                  <a
                    href={c.website}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-brand hover:underline"
                  >
                    Visit <ExternalLink size={11} />
                  </a>
                ) : (
                  <span className="text-ink-muted">—</span>
                ),
            },
            {
              key: "opportunities",
              label: "Opportunities",
              sortable: true,
              sortValue: (c) => c._count?.opportunities ?? 0,
              cellClassName: "whitespace-nowrap",
              render: (c) => c._count?.opportunities ?? 0,
            },
            {
              key: "status",
              label: "Status",
              sortable: true,
              sortValue: (c) => (c.isActive ? "Active" : "Inactive"),
              render: (c) => (
                <Badge color={c.isActive ? "green" : "gray"}>
                  {c.isActive ? "Active" : "Inactive"}
                </Badge>
              ),
            },
            {
              key: "actions",
              label: "Actions",
              locked: true,
              cellClassName: "whitespace-nowrap",
              render: (c) => (
                <>
                  <Link href={`/competitors/${c.id}`} className="px-1 text-[11px] font-medium text-brand hover:underline">
                    Details
                  </Link>
                  <Button variant="ghost" size="sm" onClick={() => openEdit(c)}>
                    <Pencil size={12} /> Edit
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-danger"
                    onClick={() => setDeleteTarget(c)}
                  >
                    <Trash2 size={12} /> Remove
                  </Button>
                </>
              ),
            },
          ]}
        />
      </div>
    </div>
  );
}
