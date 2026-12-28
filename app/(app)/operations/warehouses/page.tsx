"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Building2, Plus, RefreshCw } from "lucide-react";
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

interface WarehouseRow {
  id: string;
  code: string;
  name: string;
  location: string | null;
  managerName: string | null;
  isActive: boolean;
  _count: { items: number };
}

export default function WarehousesPage() {
  const caps = useCapabilities();
  const canWrite = caps.has("crm.write");

  const [rows, setRows] = useState<WarehouseRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ code: "", name: "", location: "", managerName: "" });

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/operations/warehouses");
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setError(data.error || "Failed to load warehouses");
      else setRows(Array.isArray(data.data) ? data.data : []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/operations/warehouses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || "Failed to create warehouse");
        return;
      }
      toast.success(`Warehouse ${data.code} added`);
      setOpen(false);
      setForm({ code: "", name: "", location: "", managerName: "" });
      await load();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="page">
      <PageHeader
        title="Warehouses"
        subtitle="Manage stockrooms and staging depots across branches"
        actions={
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={load}>
              <RefreshCw size={13} /> Refresh
            </Button>
            {canWrite && (
              <Button variant="primary" size="sm" onClick={() => setOpen(true)}>
                <Plus size={13} /> Add Warehouse
              </Button>
            )}
          </div>
        }
      />

      <ErrorBanner message={error} />

      <div className="page-scroll">
        {loading ? (
          <LoadingState message="Loading warehouses…" />
        ) : rows.length === 0 ? (
          <EmptyState message="No warehouses configured yet. Add your primary stockroom to track inventory." />
        ) : (
          <Table columns={["Code", "Warehouse Name", "Location", "Custodian / Manager", "SKUs Tracked", "Status", "Inventory"]}>
            {rows.map((w) => (
              <tr key={w.id}>
                <td className="font-mono text-[12px] font-semibold text-ink">{w.code}</td>
                <td className="font-medium text-ink">
                  <span className="inline-flex items-center gap-1.5">
                    <Building2 size={13} className="text-brand" /> {w.name}
                  </span>
                </td>
                <td className="text-ink-muted">{w.location || "—"}</td>
                <td className="text-ink-muted">{w.managerName || "—"}</td>
                <td>{w._count.items}</td>
                <td>
                  <Badge color={w.isActive ? "green" : "gray"}>{w.isActive ? "Active" : "Inactive"}</Badge>
                </td>
                <td>
                  <Link href={`/operations/inventory?warehouseId=${encodeURIComponent(w.id)}`} className="text-[12px] font-medium text-brand hover:underline">
                    View Stock
                  </Link>
                </td>
              </tr>
            ))}
          </Table>
        )}
      </div>

      <Modal open={open} title="New Warehouse" onClose={() => setOpen(false)}>
        <form onSubmit={handleCreate} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="Code" required>
              <input required className="w-full font-mono uppercase" placeholder="e.g. CEB-MAIN" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} />
            </FormField>
            <FormField label="Name" required>
              <input required className="w-full" placeholder="Cebu Main Depot" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </FormField>
            <FormField label="Location" span={2}>
              <input className="w-full" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} />
            </FormField>
            <FormField label="Custodian / Manager" span={2}>
              <input className="w-full" value={form.managerName} onChange={(e) => setForm({ ...form, managerName: e.target.value })} />
            </FormField>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary" busy={saving}>Create Warehouse</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
