"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Lock, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { fmtMoney } from "@/lib/format-number";
import { useCapabilities } from "@/components/shell/capabilities-context";
import { ListView, type ListViewColumn } from "@/components/crm/list-view";
import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  FormField,
  Modal,
  MoneyInput,
  PageHeader,
  SearchInput,
} from "@/components/ui";

interface PriceBookRow {
  id: string;
  itemMasterId: string;
  vendorId: string | null;
  brand: string | null;
  equipmentType: string | null;
  netUnitPrice: string | number;
  currency: string;
  vendorDiscountBps: number | null;
  clientDiscountBps: number | null;
  effectiveFrom: string | null;
  effectiveTo: string | null;
  isActive: boolean;
  notes: string | null;
  itemMaster: { id: string; name: string; sku: string | null; unit: string | null };
  vendor: { id: string; name: string } | null;
}

const emptyForm = {
  itemMasterId: "",
  vendorId: "",
  brand: "",
  equipmentType: "",
  netUnitPrice: "",
  currency: "PHP",
  vendorDiscountPct: "",
  clientDiscountPct: "",
  effectiveFrom: "",
  effectiveTo: "",
  isActive: true,
  notes: "",
};

function bpsToPctStr(bps: number | null | undefined): string {
  if (bps === null || bps === undefined) return "";
  return (bps / 100).toFixed(2).replace(/\.00$/, "");
}

function pctStrToBps(pct: string): number | null {
  const trimmed = pct.trim();
  if (!trimmed) return null;
  const n = Number(trimmed);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 100);
}

export default function PriceBookPage() {
  const caps = useCapabilities();
  const canViewCost = caps.has("cost.view");

  const [rows, setRows] = useState<PriceBookRow[]>([]);
  const [items, setItems] = useState<{ id: string; name: string; sku: string | null; brand: string | null; equipmentType: string | null }[]>([]);
  const [vendors, setVendors] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [error, setError] = useState("");

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; label: string } | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 250);
    return () => clearTimeout(t);
  }, [search]);

  const fetchEntries = useCallback(async () => {
    if (!canViewCost) {
      setLoading(false);
      return;
    }
    try {
      setError("");
      const params = new URLSearchParams();
      if (debouncedSearch) params.set("search", debouncedSearch);
      const res = await fetch(`/api/price-book?${params}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to load Price Book");
        return;
      }
      setRows(data.data || []);
    } catch {
      setError("Network error while loading Price Book");
    } finally {
      setLoading(false);
    }
  }, [canViewCost, debouncedSearch]);

  useEffect(() => {
    fetchEntries();
  }, [fetchEntries]);

  useEffect(() => {
    if (!formOpen || !canViewCost) return;
    Promise.all([
      fetch("/api/item-master?limit=200&active=true").then((r) => (r.ok ? r.json() : { data: [] })),
      fetch("/api/vendors?limit=200").then((r) => (r.ok ? r.json() : { data: [] })),
    ])
      .then(([itemJson, vendorJson]) => {
        setItems(Array.isArray(itemJson.data) ? itemJson.data : []);
        setVendors(Array.isArray(vendorJson.data) ? vendorJson.data : []);
      })
      .catch(() => {});
  }, [formOpen, canViewCost]);

  const openCreate = () => {
    setEditingId(null);
    setForm(emptyForm);
    setFormError("");
    setFormOpen(true);
  };

  const openEdit = useCallback((r: PriceBookRow) => {
    setEditingId(r.id);
    setForm({
      itemMasterId: r.itemMasterId,
      vendorId: r.vendorId || "",
      brand: r.brand || "",
      equipmentType: r.equipmentType || "",
      netUnitPrice: String(r.netUnitPrice ?? ""),
      currency: r.currency || "PHP",
      vendorDiscountPct: bpsToPctStr(r.vendorDiscountBps),
      clientDiscountPct: bpsToPctStr(r.clientDiscountBps),
      effectiveFrom: r.effectiveFrom ? String(r.effectiveFrom).slice(0, 10) : "",
      effectiveTo: r.effectiveTo ? String(r.effectiveTo).slice(0, 10) : "",
      isActive: r.isActive,
      notes: r.notes || "",
    });
    setFormError("");
    setFormOpen(true);
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingId && !form.itemMasterId) {
      setFormError("Please select an Item Master entry");
      return;
    }
    if (!form.netUnitPrice) {
      setFormError("Net unit price is required");
      return;
    }
    setBusy(true);
    setFormError("");
    try {
      const payload: Record<string, unknown> = {
        ...(editingId ? {} : { itemMasterId: form.itemMasterId }),
        vendorId: form.vendorId || null,
        brand: form.brand || null,
        equipmentType: form.equipmentType || null,
        netUnitPrice: Number(form.netUnitPrice),
        currency: form.currency,
        vendorDiscountBps: pctStrToBps(form.vendorDiscountPct),
        clientDiscountBps: pctStrToBps(form.clientDiscountPct),
        effectiveFrom: form.effectiveFrom || null,
        effectiveTo: form.effectiveTo || null,
        isActive: form.isActive,
        notes: form.notes || null,
      };
      const res = await fetch(editingId ? `/api/price-book/${editingId}` : "/api/price-book", {
        method: editingId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setFormError(data.error || "Failed to save price book entry");
        return;
      }
      toast.success(editingId ? "Price book entry updated" : "Price book entry added");
      setFormOpen(false);
      fetchEntries();
    } catch {
      setFormError("Network error while saving entry");
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/price-book/${deleteTarget.id}`, { method: "DELETE" });
      if (!res.ok) {
        const d = await res.json();
        toast.error(d.error || "Failed to delete entry");
        return;
      }
      toast.success(`Removed "${deleteTarget.label}"`);
      setDeleteTarget(null);
      fetchEntries();
    } finally {
      setBusy(false);
    }
  };

  const columns: ListViewColumn<PriceBookRow>[] = useMemo(
    () => [
      {
        key: "item",
        label: "Item Master",
        locked: true,
        sortable: true,
        sortValue: (r) => r.itemMaster?.name || "",
        render: (r) => (
          <div>
            <div className="font-medium text-ink">{r.itemMaster?.name}</div>
            {r.itemMaster?.sku && (
              <div className="font-mono text-[11px] text-ink-muted">{r.itemMaster.sku}</div>
            )}
          </div>
        ),
      },
      {
        key: "vendor",
        label: "Vendor",
        sortable: true,
        sortValue: (r) => r.vendor?.name || "",
        render: (r) => r.vendor?.name || "—",
      },
      {
        key: "brand",
        label: "Brand / Equip",
        render: (r) => (
          <div className="text-[12px]">
            <span>{r.brand || "—"}</span>
            {r.equipmentType && (
              <span className="ml-1.5">
                <Badge color="navy">{r.equipmentType}</Badge>
              </span>
            )}
          </div>
        ),
      },
      {
        key: "netUnitPrice",
        label: "Net Unit Cost",
        locked: true,
        cellClassName: "text-right whitespace-nowrap font-semibold text-ink",
        sortable: true,
        sortValue: (r) => Number(r.netUnitPrice),
        render: (r) => fmtMoney(r.netUnitPrice, r.currency),
      },
      {
        key: "discounts",
        label: "Vendor / Client Disc",
        render: (r) => (
          <span className="text-[12px] text-ink-muted">
            {r.vendorDiscountBps !== null ? `${(r.vendorDiscountBps / 100).toFixed(1)}%` : "—"} /{" "}
            {r.clientDiscountBps !== null ? `${(r.clientDiscountBps / 100).toFixed(1)}%` : "—"}
          </span>
        ),
      },
      {
        key: "effective",
        label: "Effective Window",
        render: (r) => (
          <span className="whitespace-nowrap text-[12px] text-ink-muted">
            {r.effectiveFrom ? String(r.effectiveFrom).slice(0, 10) : "Open"} →{" "}
            {r.effectiveTo ? String(r.effectiveTo).slice(0, 10) : "Open"}
          </span>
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
        render: (r) => (
          <div className="flex justify-end gap-1.5">
            <Button variant="secondary" size="sm" onClick={() => openEdit(r)} title="Edit entry">
              <Pencil size={13} />
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={() => setDeleteTarget({ id: r.id, label: r.itemMaster?.name || "entry" })}
              title="Delete entry"
            >
              <Trash2 size={13} />
            </Button>
          </div>
        ),
      },
    ],
    [openEdit]
  );

  if (!canViewCost) {
    return (
      <div className="page">
        <PageHeader title="Price Book" subtitle="Multi-vendor effective-dated net cost history" />
        <EmptyState
          message="Access restricted: the cost.view capability is required to inspect or manage vendor net pricing."
          action={<Lock size={20} className="mx-auto text-ink-muted" />}
        />
      </div>
    );
  }

  return (
    <div className="page">
      <PageHeader
        title="Price Book"
        subtitle="Multi-vendor effective-dated net unit costs and discount rules (cost.view)"
        actions={
          <Button variant="primary" size="sm" onClick={openCreate}>
            <Plus size={14} /> Add Price Entry
          </Button>
        }
      />

      {error && (
        <ErrorBanner message={error}>
          <Button variant="secondary" size="sm" onClick={fetchEntries}>
            Retry
          </Button>
        </ErrorBanner>
      )}

      <div className="mb-3 flex items-center gap-2.5">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Search item, vendor, brand, equipment type..."
          width={340}
        />
      </div>

      <div className="page-scroll">
        <ListView
          listKey="price_book"
          rows={rows}
          getRowId={(r) => r.id}
          columns={columns}
          loading={loading}
          hasActiveFilters={Boolean(debouncedSearch)}
          emptyMessage="No price book entries recorded yet."
          emptyAction={
            <Button variant="primary" size="sm" onClick={openCreate}>
              <Plus size={14} /> Add First Price Entry
            </Button>
          }
        />
      </div>

      <Modal
        open={formOpen}
        title={editingId ? "Edit Price Book Entry" : "Add Price Book Entry"}
        onClose={() => setFormOpen(false)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setFormOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" disabled={busy} onClick={handleSave}>
              {editingId ? "Save Changes" : "Add Entry"}
            </Button>
          </>
        }
      >
        <form onSubmit={handleSave} className="space-y-3">
          {formError && <ErrorBanner message={formError} />}
          {!editingId && (
            <FormField label="Item Master" required>
              <select
                value={form.itemMasterId}
                onChange={(e) => {
                  const chosen = items.find((i) => i.id === e.target.value);
                  setForm({
                    ...form,
                    itemMasterId: e.target.value,
                    brand: chosen?.brand || form.brand,
                    equipmentType: chosen?.equipmentType || form.equipmentType,
                  });
                }}
                required
              >
                <option value="">Select item...</option>
                {items.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.sku ? `[${i.sku}] ` : ""}
                    {i.name}
                  </option>
                ))}
              </select>
            </FormField>
          )}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="Vendor">
              <select
                value={form.vendorId}
                onChange={(e) => setForm({ ...form, vendorId: e.target.value })}
              >
                <option value="">Any / Catalog</option>
                {vendors.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Brand">
              <input
                value={form.brand}
                onChange={(e) => setForm({ ...form, brand: e.target.value })}
                placeholder="Daikin / Carrier"
              />
            </FormField>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="Equipment Type">
              <input
                value={form.equipmentType}
                onChange={(e) => setForm({ ...form, equipmentType: e.target.value })}
                placeholder="VRV / SPLIT - RA"
              />
            </FormField>
            <FormField label="Net Unit Cost" required>
              <MoneyInput
                value={form.netUnitPrice}
                onChange={(val) => setForm({ ...form, netUnitPrice: val })}
                placeholder="0.00"
              />
            </FormField>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="Vendor Discount (%)">
              <MoneyInput
                value={form.vendorDiscountPct}
                onChange={(val) => setForm({ ...form, vendorDiscountPct: val })}
                placeholder="e.g. 60.00"
              />
            </FormField>
            <FormField label="Client Discount (%)">
              <MoneyInput
                value={form.clientDiscountPct}
                onChange={(val) => setForm({ ...form, clientDiscountPct: val })}
                placeholder="e.g. 40.00"
              />
            </FormField>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="Effective From">
              <input
                type="date"
                value={form.effectiveFrom}
                onChange={(e) => setForm({ ...form, effectiveFrom: e.target.value })}
              />
            </FormField>
            <FormField label="Effective To">
              <input
                type="date"
                value={form.effectiveTo}
                onChange={(e) => setForm({ ...form, effectiveTo: e.target.value })}
              />
            </FormField>
          </div>
          <FormField label="Status">
            <label className="flex items-center gap-2 text-[13px] text-ink">
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
              />
              Active price book rule
            </label>
          </FormField>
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
        title="Remove Price Book Entry"
        message={`Delete this vendor price rule for "${deleteTarget?.label || ""}"?`}
        confirmLabel="Remove"
        busy={busy}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
