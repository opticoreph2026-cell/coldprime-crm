"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import Link from "next/link";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { Vendor } from "@/lib/types";
import { exportRowsToCsv, type SavedListView } from "@/lib/list-view";
import { ListView } from "@/components/crm/list-view";
import { Badge, PageHeader, ErrorBanner, Pagination, SearchInput, Modal, ConfirmDialog, Button } from "@/components/ui";

const VENDOR_BUILT_IN_VIEWS: SavedListView[] = [
  { id: "all", name: "All Vendors", filters: {} },
  { id: "hvac", name: "HVAC Suppliers", filters: { category: "HVAC" } },
];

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

  const vendorBulkActions = useMemo(
    () => [
      {
        id: "export-csv",
        label: "Export Selected CSV",
        variant: "secondary" as const,
        onClick: (selected: Vendor[]) => {
          exportRowsToCsv(
            "vendors-selected",
            ["Vendor", "Category", "Status", "Contacts", "Materials"],
            selected.map((v) => [
              v.name,
              v.category || "",
              v.status,
              v.contacts.length,
              v.materials.length,
            ])
          );
          toast.success(`Exported ${selected.length} selected vendors`);
        },
      },
    ],
    []
  );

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
        ) : (
          <ListView<Vendor>
            listKey="vendors"
            rows={vendors}
            getRowId={(v) => v.id}
            loading={loading}
            hasActiveFilters={Boolean(search || debouncedSearch || category || error)}
            emptyMessage="No vendors yet — add your first supplier."
            emptyFilteredMessage="No vendors found"
            emptyAction={
              <Button variant="primary" size="sm" onClick={() => { setShowForm(true); setEditingId(null); setForm({ name: "", category: "", status: "Active" }); }}>
                <Plus size={14} /> Add Vendor
              </Button>
            }
            builtInViews={VENDOR_BUILT_IN_VIEWS}
            activeFilters={{ search, category }}
            onApplyView={(view) => {
              const f = view.filters || {};
              setSearch(f.search || "");
              setCategory(f.category || "");
              setPage(1);
            }}
            bulkActions={vendorBulkActions}
            columns={[
              {
                key: "name",
                label: "Vendor",
                locked: true,
                sortable: true,
                sortValue: (v) => v.name,
                cellClassName: "font-medium text-ink",
                render: (v) => (
                  <Link href={`/vendors/${v.id}`} className="text-brand hover:underline">
                    {v.name}
                  </Link>
                ),
              },
              {
                key: "category",
                label: "Category",
                sortable: true,
                sortValue: (v) => v.category || "",
                cellClassName: "text-ink-muted",
                render: (v) => v.category || "—",
              },
              {
                key: "status",
                label: "Status",
                sortable: true,
                sortValue: (v) => v.status,
                render: (v) => (
                  <Badge color={v.status === "Active" ? "green" : v.status === "Pending" ? "yellow" : "gray"}>
                    {v.status}
                  </Badge>
                ),
              },
              {
                key: "contacts",
                label: "Contacts",
                sortable: true,
                sortValue: (v) => v.contacts.length,
                render: (v) => v.contacts.length,
              },
              {
                key: "materials",
                label: "Materials",
                sortable: true,
                sortValue: (v) => v.materials.length,
                render: (v) => v.materials.length,
              },
              {
                key: "actions",
                label: "Actions",
                locked: true,
                cellClassName: "whitespace-nowrap",
                render: (v) => (
                  <>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setEditingId(v.id);
                        setForm({ name: v.name, category: v.category || "", status: v.status });
                        setShowForm(true);
                      }}
                    >
                      <Pencil size={12} /> Edit
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-danger"
                      onClick={() => setDeleteTarget({ id: v.id, name: v.name })}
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

      {total > 50 && (
        <Pagination page={page} total={total} onPage={setPage} />
      )}
    </div>
  );
}
