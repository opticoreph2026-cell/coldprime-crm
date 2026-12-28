"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowUp, Plus, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { useCapabilities } from "@/components/shell/capabilities-context";
import {
  Badge,
  Button,
  EmptyState,
  ErrorBanner,
  FormField,
  LoadingState,
  Modal,
  PageHeader,
  Table,
} from "@/components/ui";

interface InventoryRow {
  id: string;
  sku: string | null;
  name: string;
  category: string | null;
  unit: string;
  onHandQty: number;
  reservedQty: number;
  availableQty: number;
  reorderPoint: number;
  warehouse: { id: string; code: string; name: string };
}

export default function InventoryPage() {
  const caps = useCapabilities();
  const canWrite = caps.has("crm.write");

  const [items, setItems] = useState<InventoryRow[]>([]);
  const [warehouses, setWarehouses] = useState<Array<{ id: string; code: string; name: string }>>([]);
  const [projects, setProjects] = useState<Array<{ id: string; projectName: string }>>([]);
  const [warehouseFilter, setWarehouseFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const [addOpen, setAddOpen] = useState(false);
  const [addForm, setAddForm] = useState({
    warehouseId: "",
    sku: "",
    name: "",
    category: "Equipment",
    unit: "unit",
    onHandQty: "0",
    reorderPoint: "2",
  });

  const [moveTarget, setMoveTarget] = useState<InventoryRow | null>(null);
  const [moveForm, setMoveForm] = useState({
    movementType: "IN",
    quantity: "1",
    projectId: "",
    referenceNo: "",
    notes: "",
  });

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const w = params.get("warehouseId") || "";
    if (w) setWarehouseFilter(w);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const qs = warehouseFilter ? `?warehouseId=${encodeURIComponent(warehouseFilter)}` : "";
      const [invRes, whRes, projRes] = await Promise.all([
        fetch(`/api/operations/inventory${qs}`),
        fetch("/api/operations/warehouses"),
        fetch("/api/projects?limit=200"),
      ]);
      const d = await invRes.json().catch(() => ({}));
      if (!invRes.ok) setError(d.error || "Failed to load inventory");
      else setItems(Array.isArray(d.data) ? d.data : []);
      if (whRes.ok) {
        const w = await whRes.json();
        setWarehouses(Array.isArray(w.data) ? w.data : []);
      }
      if (projRes.ok) {
        const p = await projRes.json();
        setProjects(Array.isArray(p.data) ? p.data : []);
      }
    } finally {
      setLoading(false);
    }
  }, [warehouseFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleAddItem = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/operations/inventory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "create_item", ...addForm }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || "Failed to add stock SKU");
        return;
      }
      toast.success("Inventory item registered");
      setAddOpen(false);
      await load();
    } finally {
      setSaving(false);
    }
  };

  const handleMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!moveTarget) return;
    setSaving(true);
    try {
      const res = await fetch("/api/operations/inventory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "movement",
          inventoryItemId: moveTarget.id,
          movementType: moveForm.movementType,
          quantity: Number(moveForm.quantity),
          projectId: moveForm.projectId || null,
          referenceNo: moveForm.referenceNo || null,
          notes: moveForm.notes || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || "Failed to record stock movement");
        return;
      }
      toast.success("Stock movement posted");
      setMoveTarget(null);
      await load();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="page">
      <PageHeader
        title="Warehouse Inventory"
        subtitle="Track on-hand stock, project reservations, and site material issuances"
        actions={
          <div className="flex items-center gap-2">
            <select className="text-[12px]" value={warehouseFilter} onChange={(e) => setWarehouseFilter(e.target.value)}>
              <option value="">All Warehouses</option>
              {warehouses.map((w) => (
                <option key={w.id} value={w.id}>{w.code} — {w.name}</option>
              ))}
            </select>
            <Button variant="secondary" size="sm" onClick={load}>
              <RefreshCw size={13} /> Refresh
            </Button>
            {canWrite && warehouses.length > 0 && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  setAddForm({ ...addForm, warehouseId: warehouseFilter || warehouses[0].id });
                  setAddOpen(true);
                }}
              >
                <Plus size={13} /> Register Stock SKU
              </Button>
            )}
          </div>
        }
      />

      <ErrorBanner message={error} />

      <div className="page-scroll">
        {loading ? (
          <LoadingState message="Loading stock balances…" />
        ) : items.length === 0 ? (
          <EmptyState message="No inventory items registered yet. Create a warehouse first, then add stock items." />
        ) : (
          <Table columns={["SKU", "Item Name", "Warehouse", "On Hand", "Reserved", "Available", "Status", "Actions"]}>
            {items.map((it) => {
              const low = it.availableQty <= it.reorderPoint;
              return (
                <tr key={it.id}>
                  <td className="font-mono text-[12px] text-ink-muted">{it.sku || "—"}</td>
                  <td>
                    <div className="font-medium text-ink">{it.name}</div>
                    <div className="text-[11px] text-ink-muted">{it.category || it.unit}</div>
                  </td>
                  <td className="text-[12px]">{it.warehouse.code}</td>
                  <td className="font-semibold text-ink">{it.onHandQty} {it.unit}</td>
                  <td className="text-ink-muted">{it.reservedQty}</td>
                  <td className="font-semibold text-[#2e844a]">{it.availableQty}</td>
                  <td>
                    <Badge color={low ? "yellow" : "green"}>{low ? "Low Stock" : "Healthy"}</Badge>
                  </td>
                  <td>
                    {canWrite && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setMoveTarget(it);
                          setMoveForm({ movementType: "IN", quantity: "1", projectId: "", referenceNo: "", notes: "" });
                        }}
                      >
                        <ArrowUp size={12} /> Move / Issue
                      </Button>
                    )}
                  </td>
                </tr>
              );
            })}
          </Table>
        )}
      </div>

      <Modal open={addOpen} title="Register Warehouse Stock Item" onClose={() => setAddOpen(false)}>
        <form onSubmit={handleAddItem} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="Warehouse" required span={2}>
              <select required className="w-full" value={addForm.warehouseId} onChange={(e) => setAddForm({ ...addForm, warehouseId: e.target.value })}>
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>{w.code} — {w.name}</option>
                ))}
              </select>
            </FormField>
            <FormField label="SKU / Model">
              <input className="w-full font-mono" value={addForm.sku} onChange={(e) => setAddForm({ ...addForm, sku: e.target.value })} />
            </FormField>
            <FormField label="Unit">
              <input className="w-full" value={addForm.unit} onChange={(e) => setAddForm({ ...addForm, unit: e.target.value })} />
            </FormField>
            <FormField label="Item Name" required span={2}>
              <input required className="w-full" value={addForm.name} onChange={(e) => setAddForm({ ...addForm, name: e.target.value })} />
            </FormField>
            <FormField label="Initial Qty">
              <input className="w-full text-right" value={addForm.onHandQty} onChange={(e) => setAddForm({ ...addForm, onHandQty: e.target.value })} />
            </FormField>
            <FormField label="Reorder Point">
              <input className="w-full text-right" value={addForm.reorderPoint} onChange={(e) => setAddForm({ ...addForm, reorderPoint: e.target.value })} />
            </FormField>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setAddOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary" busy={saving}>Register Item</Button>
          </div>
        </form>
      </Modal>

      <Modal open={moveTarget !== null} title={moveTarget ? `Stock Movement — ${moveTarget.name}` : "Stock Movement"} onClose={() => setMoveTarget(null)}>
        <form onSubmit={handleMovement} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="Movement Type">
              <select className="w-full" value={moveForm.movementType} onChange={(e) => setMoveForm({ ...moveForm, movementType: e.target.value })}>
                <option value="IN">Stock Receipt (IN)</option>
                <option value="RESERVE">Reserve for Project</option>
                <option value="OUT">Issue to Project (OUT)</option>
                <option value="ADJUST">Physical Count Override (ADJUST)</option>
              </select>
            </FormField>
            <FormField label="Quantity" required>
              <input required className="w-full text-right" value={moveForm.quantity} onChange={(e) => setMoveForm({ ...moveForm, quantity: e.target.value })} />
            </FormField>
            <FormField label="Project (optional)" span={2}>
              <select className="w-full" value={moveForm.projectId} onChange={(e) => setMoveForm({ ...moveForm, projectId: e.target.value })}>
                <option value="">General Stock</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>{p.projectName}</option>
                ))}
              </select>
            </FormField>
            <FormField label="Reference # (DR / PO / RIS)" span={2}>
              <input className="w-full font-mono" value={moveForm.referenceNo} onChange={(e) => setMoveForm({ ...moveForm, referenceNo: e.target.value })} />
            </FormField>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setMoveTarget(null)}>Cancel</Button>
            <Button type="submit" variant="primary" busy={saving}>Post Movement</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
