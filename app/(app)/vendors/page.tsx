"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { toast } from "sonner";
import type { Vendor } from "@/lib/types";
import { PageHeader, ErrorBanner, EmptyState, Pagination, SearchInput, Modal, ConfirmDialog, Button } from "@/components/ui";

export default function VendorsPage() {
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [category, setCategory] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const [form, setForm] = useState({ name: "", category: "", status: "Active" });
  const [error, setError] = useState("");
  const [view, setView] = useState<"vendors" | "priceList">("vendors");

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const fetchVendors = useCallback(async () => {
    try {
      setError("");
      const params = new URLSearchParams({ page: String(page), limit: "50" });
      if (debouncedSearch) params.set("search", debouncedSearch);
      if (category) params.set("category", category);
      const res = await fetch(`/api/vendors?${params}`);
      const data = await res.json();
      setVendors(data.data || []);
      setTotal(data.pagination?.total || 0);
    } catch {
      setError("Failed to load vendors");
    } finally {
      setLoading(false);
    }
  }, [page, debouncedSearch, category]);

  useEffect(() => { fetchVendors(); }, [fetchVendors]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    const url = editingId ? `/api/vendors/${editingId}` : "/api/vendors";
    const method = editingId ? "PUT" : "POST";
    try {
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      if (res.ok) {
        toast.success(editingId ? "Vendor updated" : "Vendor created");
        setShowForm(false);
        setEditingId(null);
        setForm({ name: "", category: "", status: "Active" });
        fetchVendors();
      } else {
        const data = await res.json();
        setError(data.error || "Failed to save");
      }
    } catch {
      setError("Network error");
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      const res = await fetch(`/api/vendors/${deleteTarget.id}`, { method: "DELETE" });
      setDeleteTarget(null);
      if (res.ok) {
        toast.success("Vendor deleted");
        fetchVendors();
      } else {
        toast.error("Failed to delete vendor");
      }
    } catch {
      setError("Failed to delete");
    }
  };

  return (
    <div className="page">
      <PageHeader
        title="Vendors"
        subtitle="Equipment and materials suppliers — HVAC, IAQ, and related"
        actions={
          <Button variant="primary" onClick={() => { setShowForm(true); setEditingId(null); setForm({ name: "", category: "", status: "Active" }); }}>
            + Add Vendor
          </Button>
        }
      />

      {error && <ErrorBanner message={error} />}

      <div className="mb-3 flex flex-wrap gap-2">
        {(["vendors", "priceList"] as const).map((v) => (
          <Button key={v} variant={view === v ? "primary" : "secondary"} onClick={() => setView(v)}>
            {v === "vendors" ? "Vendors" : "Price List"}
          </Button>
        ))}
      </div>

      <Modal open={showForm} title={editingId ? "Edit Vendor" : "New Vendor"} onClose={() => { setShowForm(false); setEditingId(null); }}>
        <form onSubmit={handleSubmit}>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] font-bold block mb-1 text-ink-muted">Name *</label>
              <input required className="w-full border border-line rounded bg-white" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            <div>
              <label className="text-[11px] font-bold block mb-1 text-ink-muted">Category</label>
              <input className="w-full border border-line rounded bg-white" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} />
            </div>
            <div>
              <label className="text-[11px] font-bold block mb-1 text-ink-muted">Status</label>
              <select className="w-full border border-line rounded bg-white" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
                <option value="Pending">Pending</option>
              </select>
            </div>
          </div>
          <div className="mt-3 flex gap-2">
            <Button type="submit" variant="primary">{editingId ? "Update" : "Create"}</Button>
            <Button variant="secondary" onClick={() => { setShowForm(false); setEditingId(null); }}>Cancel</Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete vendor"
        message={`Delete "${deleteTarget?.name}"? This cannot be undone.`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />

      <div className="mb-3 flex flex-wrap gap-2">
        <SearchInput width={400} placeholder="Search vendors..." value={search} onChange={setSearch} />
        <select className="border border-line rounded bg-white text-[12px]" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">All Categories</option>
          <option value="Equipment Supplier">Equipment Supplier</option>
          <option value="Materials Supplier">Materials Supplier</option>
          <option value="Refrigerant Supplier">Refrigerant Supplier</option>
          <option value="IAQ Sensor">IAQ Sensor</option>
        </select>
      </div>

      <div className="page-scroll">
        {view === "priceList" ? (
          (() => {
            const rows = vendors.flatMap((v) =>
              (v.materials || []).map((m) => ({ vendor: v, m }))
            ).sort((a, b) => a.vendor.name.localeCompare(b.vendor.name) || a.m.itemName.localeCompare(b.m.itemName));
            return (
              <div className="bg-white border border-line overflow-x-auto rounded">
                {rows.length === 0 ? (
                  <div className="text-center text-ink-muted p-4">
                    No materials found on this page of vendors. Open a vendor and add items to its Price List.
                  </div>
                ) : (
                  <table className="w-full border-collapse text-[12px]">
                    <thead>
                      <tr className="bg-[#fafaf9]">
                        {["Vendor", "Item", "Category", "Brand", "Model", "Unit", "Unit Price", "Valid Until"].map((h) => (
                          <th key={h} className="text-ink-muted font-bold text-left pb-2 px-2">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map(({ vendor, m }) => (
                        <tr key={m.id} className="border-b border-[#ecebea]">
                          <td className="py-2 whitespace-nowrap text-ink">
                            <Link href={`/vendors/${vendor.id}`} className="text-brand hover:text-brand-dark no-underline">{vendor.name}</Link>
                          </td>
                          <td className="py-2 font-medium text-ink">{m.itemName}</td>
                          <td className="py-2 text-ink-muted">{m.category || "—"}</td>
                          <td className="py-2 text-ink-muted">{m.brand || "—"}</td>
                          <td className="py-2 text-ink-muted">{m.model || "—"}</td>
                          <td className="py-2 text-ink-muted">{m.unit || "—"}</td>
                          <td className="py-2 whitespace-nowrap text-ink-muted">{m.unitPrice !== undefined ? `${m.unitPrice} ${m.currency}` : "—"}</td>
                          <td className="py-2 text-ink-muted">{m.priceValidUntil ? new Date(m.priceValidUntil).toLocaleDateString() : "-"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            );
          })()
        ) : !loading && vendors.length === 0 && !search && !debouncedSearch && !category && !error ? (
          <EmptyState message="No vendors yet — use + Add Vendor to create the first one." />
        ) : (
          <div className="bg-white border border-line rounded">
            {vendors.length === 0 ? (
              <div className="text-center text-ink-muted p-4">{loading ? "Loading…" : "No vendors found"}</div>
            ) : (
              vendors.map((v) => (
                <div key={v.id} className="border-b border-[#ecebea] px-3 py-2 flex justify-between items-center">
                  <div>
                    <div className="font-medium text-ink">{v.name}</div>
                    <div className="text-[11px] text-ink-muted">
                      {v.category} • {v.contacts.length} contacts • {v.materials.length} materials
                    </div>
                  </div>
                  <div className="flex gap-1">
                    <Link href={`/vendors/${v.id}`} className="px-2 py-1 text-[11px] text-brand hover:text-brand-dark no-underline border border-brand-light rounded">View</Link>
                    <Button variant="ghost" size="sm" onClick={() => { setEditingId(v.id); setForm({ name: v.name, category: v.category || "", status: v.status }); setShowForm(true); }}>Edit</Button>
                    <Button variant="ghost" size="sm" onClick={() => setDeleteTarget({ id: v.id, name: v.name })}>Delete</Button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {total > 50 && (
        <Pagination page={page} total={total} onPage={setPage} />
      )}
    </div>
  );
}
