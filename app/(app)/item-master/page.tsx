"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { fmtMoney } from "@/lib/format-number";
import { useCapabilities } from "@/components/shell/capabilities-context";
import { ListView, type ListViewColumn } from "@/components/crm/list-view";
import type { SavedListView } from "@/lib/list-view";
import {
  Badge,
  Button,
  ConfirmDialog,
  ErrorBanner,
  FormField,
  IntegerInput,
  Modal,
  MoneyInput,
  PageHeader,
  Pagination,
  SearchInput,
} from "@/components/ui";

interface ItemMasterRow {
  id: string;
  sku: string | null;
  name: string;
  category: string | null;
  subcategory: string | null;
  brand: string | null;
  model: string | null;
  unit: string | null;
  equipmentType: string | null;
  defaultMaterialCost?: string | number | null;
  defaultLaborCost?: string | number | null;
  defaultLeadTimeDays: number | null;
  isActive: boolean;
  notes: string | null;
  version: number;
  _count?: { priceBookEntries: number };
}

const ITEM_BUILT_IN_VIEWS: SavedListView[] = [
  { id: "all", name: "All Items", filters: {} },
  { id: "equipment", name: "A. EQUIPMENT", filters: { category: "A. EQUIPMENT" } },
  { id: "pipes", name: "B. REFRIGERANT PIPES", filters: { category: "B. REFRIGERANT PIPES" } },
  { id: "electrical", name: "C. ELECTRICAL WORKS", filters: { category: "C. ELECTRICAL WORKS" } },
  { id: "ducting", name: "D. DUCTING WORKS", filters: { category: "D. DUCTING WORKS" } },
];

const emptyForm = {
  sku: "",
  name: "",
  category: "A. EQUIPMENT",
  subcategory: "",
  brand: "",
  model: "",
  unit: "unit",
  equipmentType: "",
  defaultMaterialCost: "",
  defaultLaborCost: "",
  defaultLeadTimeDays: "",
  isActive: true,
  notes: "",
};

export default function ItemMasterPage() {
  const caps = useCapabilities();
  const canViewCost = caps.has("cost.view");
  const canWrite = caps.has("crm.write");

  const [items, setItems] = useState<ItemMasterRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [category, setCategory] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState("");

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingVersion, setEditingVersion] = useState<number | undefined>(undefined);
  const [form, setForm] = useState(emptyForm);
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 250);
    return () => clearTimeout(t);
  }, [search]);

  const fetchItems = useCallback(async () => {
    try {
      setError("");
      const params = new URLSearchParams({ page: String(page), limit: "50" });
      if (debouncedSearch) params.set("search", debouncedSearch);
      if (category) params.set("category", category);
      const res = await fetch(`/api/item-master?${params}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to load Item Master");
        return;
      }
      setItems(data.data || []);
      setTotal(data.pagination?.total ?? 0);
    } catch {
      setError("Network error while loading Item Master");
    } finally {
      setLoading(false);
    }
  }, [page, debouncedSearch, category]);

  useEffect(() => {
    fetchItems();
  }, [fetchItems]);

  const openCreate = () => {
    setEditingId(null);
    setEditingVersion(undefined);
    setForm(emptyForm);
    setFormError("");
    setFormOpen(true);
  };

  const openEdit = useCallback((row: ItemMasterRow) => {
    setEditingId(row.id);
    setEditingVersion(row.version);
    setForm({
      sku: row.sku || "",
      name: row.name,
      category: row.category || "",
      subcategory: row.subcategory || "",
      brand: row.brand || "",
      model: row.model || "",
      unit: row.unit || "",
      equipmentType: row.equipmentType || "",
      defaultMaterialCost:
        row.defaultMaterialCost !== undefined && row.defaultMaterialCost !== null
          ? String(row.defaultMaterialCost)
          : "",
      defaultLaborCost:
        row.defaultLaborCost !== undefined && row.defaultLaborCost !== null
          ? String(row.defaultLaborCost)
          : "",
      defaultLeadTimeDays:
        row.defaultLeadTimeDays !== undefined && row.defaultLeadTimeDays !== null
          ? String(row.defaultLeadTimeDays)
          : "",
      isActive: row.isActive,
      notes: row.notes || "",
    });
    setFormError("");
    setFormOpen(true);
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      setFormError("Item name is required");
      return;
    }
    setBusy(true);
    setFormError("");
    try {
      const payload: Record<string, unknown> = {
        sku: form.sku || null,
        name: form.name.trim(),
        category: form.category || null,
        subcategory: form.subcategory || null,
        brand: form.brand || null,
        model: form.model || null,
        unit: form.unit || null,
        equipmentType: form.equipmentType || null,
        defaultLeadTimeDays: form.defaultLeadTimeDays ? parseInt(form.defaultLeadTimeDays, 10) : null,
        isActive: form.isActive,
        notes: form.notes || null,
      };
      if (canViewCost) {
        payload.defaultMaterialCost = form.defaultMaterialCost ? Number(form.defaultMaterialCost) : null;
        payload.defaultLaborCost = form.defaultLaborCost ? Number(form.defaultLaborCost) : null;
      }
      if (editingId && editingVersion !== undefined) {
        payload.version = editingVersion;
      }

      const res = await fetch(editingId ? `/api/item-master/${editingId}` : "/api/item-master", {
        method: editingId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setFormError(data.error || "Failed to save item");
        return;
      }
      toast.success(editingId ? "Item updated" : "Item added to Item Master");
      setFormOpen(false);
      fetchItems();
    } catch {
      setFormError("Network error while saving item");
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/item-master/${deleteTarget.id}`, { method: "DELETE" });
      if (!res.ok) {
        const d = await res.json();
        toast.error(d.error || "Failed to delete item");
        return;
      }
      toast.success(`Removed "${deleteTarget.name}"`);
      setDeleteTarget(null);
      fetchItems();
    } finally {
      setBusy(false);
    }
  };

  const columns: ListViewColumn<ItemMasterRow>[] = useMemo(() => {
    const base: ListViewColumn<ItemMasterRow>[] = [
      {
        key: "sku",
        label: "SKU / Code",
        sortable: true,
        sortValue: (r) => r.sku || "",
        render: (r) => (
          <span className="font-mono text-[12px] text-ink-muted">{r.sku || "—"}</span>
        ),
      },
      {
        key: "name",
        label: "Item Name",
        locked: true,
        sortable: true,
        sortValue: (r) => r.name,
        render: (r) => (
          <div>
            <div className="font-medium text-ink">{r.name}</div>
            {(r.brand || r.model) && (
              <div className="text-[11px] text-ink-muted">
                {[r.brand, r.model].filter(Boolean).join(" · ")}
              </div>
            )}
          </div>
        ),
      },
      {
        key: "category",
        label: "Category",
        sortable: true,
        sortValue: (r) => r.category || "",
        render: (r) => r.category || "—",
      },
      {
        key: "equipmentType",
        label: "Equip Type",
        sortable: true,
        sortValue: (r) => r.equipmentType || "",
        render: (r) => r.equipmentType ? <Badge color="navy">{r.equipmentType}</Badge> : "—",
      },
      {
        key: "unit",
        label: "Unit",
        render: (r) => r.unit || "—",
      },
    ];

    if (canViewCost) {
      base.push(
        {
          key: "defaultMaterialCost",
          label: "Default Mat Cost",
          cellClassName: "text-right whitespace-nowrap",
          sortable: true,
          sortValue: (r) => Number(r.defaultMaterialCost ?? 0),
          render: (r) => fmtMoney(r.defaultMaterialCost),
        },
        {
          key: "defaultLaborCost",
          label: "Default Lab Cost",
          cellClassName: "text-right whitespace-nowrap",
          sortable: true,
          sortValue: (r) => Number(r.defaultLaborCost ?? 0),
          render: (r) => fmtMoney(r.defaultLaborCost),
        }
      );
    }

    base.push(
      {
        key: "priceBookEntries",
        label: "Price Book",
        cellClassName: "text-center",
        render: (r) => (
          <Badge color={(r._count?.priceBookEntries ?? 0) > 0 ? "green" : "gray"}>
            {r._count?.priceBookEntries ?? 0} vendor{(r._count?.priceBookEntries ?? 0) === 1 ? "" : "s"}
          </Badge>
        ),
      },
      {
        key: "isActive",
        label: "Status",
        render: (r) => (
          <Badge color={r.isActive ? "green" : "gray"}>{r.isActive ? "Active" : "Inactive"}</Badge>
        ),
      },
      {
        key: "actions",
        label: "Actions",
        locked: true,
        cellClassName: "text-right whitespace-nowrap",
        render: (r) =>
          canWrite ? (
            <div className="flex justify-end gap-1.5">
              <Button variant="secondary" size="sm" onClick={() => openEdit(r)} title="Edit item">
                <Pencil size={13} />
              </Button>
              <Button
                variant="danger"
                size="sm"
                onClick={() => setDeleteTarget({ id: r.id, name: r.name })}
                title="Delete item"
              >
                <Trash2 size={13} />
              </Button>
            </div>
          ) : (
            "—"
          ),
      }
    );

    return base;
  }, [canViewCost, canWrite, openEdit]);

  return (
    <div className="page">
      <PageHeader
        title="Item Master"
        subtitle="Standardized BOQ & procurement catalog across divisions"
        actions={
          canWrite ? (
            <Button variant="primary" size="sm" onClick={openCreate}>
              <Plus size={14} /> Add Item
            </Button>
          ) : undefined
        }
      />

      {error && (
        <ErrorBanner message={error}>
          <Button variant="secondary" size="sm" onClick={fetchItems}>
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
          placeholder="Search SKU, item name, brand, model..."
          width={320}
        />
        <select
          aria-label="Filter category"
          className="w-56"
          value={category}
          onChange={(e) => {
            setCategory(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All Categories</option>
          <option value="General Requirements">General Requirements</option>
          <option value="A. EQUIPMENT">A. EQUIPMENT</option>
          <option value="B. REFRIGERANT PIPES">B. REFRIGERANT PIPES</option>
          <option value="C. ELECTRICAL WORKS">C. ELECTRICAL WORKS</option>
          <option value="D. DUCTING WORKS">D. DUCTING WORKS</option>
          <option value="E. TESTING AND COMMISSIONING">E. TESTING AND COMMISSIONING</option>
        </select>
      </div>

      <div className="page-scroll">
        <ListView
          listKey="item_master"
          rows={items}
          getRowId={(r) => r.id}
          columns={columns}
          builtInViews={ITEM_BUILT_IN_VIEWS}
          activeFilters={{ category }}
          onApplyView={(view) => {
            setCategory(String(view.filters?.category || ""));
            setPage(1);
          }}
          loading={loading}
          hasActiveFilters={Boolean(debouncedSearch || category)}
          emptyMessage="No items in Item Master yet."
          emptyAction={
            canWrite ? (
              <Button variant="primary" size="sm" onClick={openCreate}>
                <Plus size={14} /> Add First Item
              </Button>
            ) : undefined
          }
        />
      </div>

      <Pagination page={page} total={total} limit={50} onPage={setPage} />

      <Modal
        open={formOpen}
        title={editingId ? "Edit Item Master Entry" : "Add Item Master Entry"}
        onClose={() => setFormOpen(false)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setFormOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" disabled={busy} onClick={handleSave}>
              {editingId ? "Save Changes" : "Create Item"}
            </Button>
          </>
        }
      >
        <form onSubmit={handleSave} className="space-y-3">
          {formError && <ErrorBanner message={formError} />}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="SKU / Code">
              <input
                value={form.sku}
                onChange={(e) => setForm({ ...form, sku: e.target.value })}
                placeholder="e.g. DAIKIN-VRV-10HP"
              />
            </FormField>
            <FormField label="Unit of Measure">
              <input
                value={form.unit}
                onChange={(e) => setForm({ ...form, unit: e.target.value })}
                placeholder="unit / set / lot / m / length"
              />
            </FormField>
          </div>
          <FormField label="Item Name" required>
            <input
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="e.g. 10HP VRV Outdoor Unit Heat Pump"
              required
            />
          </FormField>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="BOQ Category">
              <input
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                placeholder="A. EQUIPMENT"
              />
            </FormField>
            <FormField label="Equipment Type (Discount Key)">
              <input
                value={form.equipmentType}
                onChange={(e) => setForm({ ...form, equipmentType: e.target.value })}
                placeholder="VRV / SPLIT - RA / SPLIT - SA / WINDOW"
              />
            </FormField>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="Brand">
              <input
                value={form.brand}
                onChange={(e) => setForm({ ...form, brand: e.target.value })}
                placeholder="Daikin / Carrier / Koppel"
              />
            </FormField>
            <FormField label="Model">
              <input
                value={form.model}
                onChange={(e) => setForm({ ...form, model: e.target.value })}
                placeholder="RXYQ10TAY1"
              />
            </FormField>
          </div>
          {canViewCost && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <FormField label="Default Material Unit Cost (PHP)">
                <MoneyInput
                  value={form.defaultMaterialCost}
                  onChange={(val) => setForm({ ...form, defaultMaterialCost: val })}
                  placeholder="0.00"
                />
              </FormField>
              <FormField label="Default Labor Unit Cost (PHP)">
                <MoneyInput
                  value={form.defaultLaborCost}
                  onChange={(val) => setForm({ ...form, defaultLaborCost: val })}
                  placeholder="0.00"
                />
              </FormField>
            </div>
          )}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="Default Lead Time (Days)">
              <IntegerInput
                value={form.defaultLeadTimeDays}
                onChange={(val) => setForm({ ...form, defaultLeadTimeDays: val })}
                placeholder="14"
              />
            </FormField>
            <FormField label="Status">
              <label className="flex items-center gap-2 pt-2 text-[13px] text-ink">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                />
                Active for quotations
              </label>
            </FormField>
          </div>
          <FormField label="Notes">
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
            />
          </FormField>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Remove Item Master Entry"
        message={`Soft-delete "${deleteTarget?.name || ""}"? Existing quotation lines keep their snapshots.`}
        confirmLabel="Remove"
        busy={busy}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
