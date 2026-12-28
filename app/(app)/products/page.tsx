"use client";

import { useEffect, useState, useCallback, useRef, useMemo } from "react";
import Link from "next/link";
import { ArrowRight, Pencil, Plus, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import type { Product } from "@/lib/types";
import { priceValidity } from "@/lib/dates";
import { exportRowsToCsv, type SavedListView } from "@/lib/list-view";
import { ListView } from "@/components/crm/list-view";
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

const PRODUCT_BUILT_IN_VIEWS: SavedListView[] = [
  { id: "all", name: "All Products", filters: {} },
  { id: "hvac", name: "HVAC Equipment", filters: { category: "HVAC Equipment" } },
  { id: "iaq", name: "IAQ Equipment", filters: { category: "IAQ Equipment" } },
  { id: "services", name: "Services", filters: { category: "Services" } },
];

const emptyForm = {
  name: "",
  category: "",
  brand: "",
  model: "",
  unit: "",
  sellPrice: "",
  currency: "PHP",
  priceValidUntil: "",
  leadTimeDays: "",
  isActive: true,
  notes: "",
};

interface PreviewState {
  fileName: string;
  rows: Record<string, unknown>[];
  duplicateRows: number[];
  errors: { row: number; reason: string }[];
  total: number;
}

function ValidityBadge({ value }: { value?: string | null }) {
  const state = priceValidity(value);
  if (state === "none") return <span className="text-ink-muted">—</span>;
  if (state === "expired") return <Badge color="red">Expired</Badge>;
  if (state === "expiring") return <Badge color="yellow">Expiring</Badge>;
  return <span className="whitespace-nowrap">{String(value).slice(0, 10)}</span>;
}

export default function ProductsPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [category, setCategory] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [busy, setBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);

  const [importOpen, setImportOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const [preview, setPreview] = useState<PreviewState | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const fetchProducts = useCallback(async () => {
    try {
      setError("");
      const params = new URLSearchParams({ page: String(page), limit: "50" });
      if (debouncedSearch) params.set("search", debouncedSearch);
      if (category) params.set("category", category);
      const res = await fetch(`/api/products?${params}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to load products");
        return;
      }
      setProducts(data.data || []);
      setTotal(data.pagination?.total || 0);
    } catch {
      setError("Failed to load products");
    } finally {
      setLoading(false);
    }
  }, [page, debouncedSearch, category]);

  useEffect(() => {
    fetchProducts();
  }, [fetchProducts]);

  const openForm = (p?: Product) => {
    setForm(
      p
        ? {
            name: p.name,
            category: p.category || "",
            brand: p.brand || "",
            model: p.model || "",
            unit: p.unit || "",
            sellPrice: p.sellPrice !== null && p.sellPrice !== undefined ? String(p.sellPrice) : "",
            currency: p.currency || "PHP",
            priceValidUntil: p.priceValidUntil ? String(p.priceValidUntil).slice(0, 10) : "",
            leadTimeDays: p.leadTimeDays !== null && p.leadTimeDays !== undefined ? String(p.leadTimeDays) : "",
            isActive: p.isActive ?? true,
            notes: p.notes || "",
          }
        : emptyForm
    );
    setEditingId(p?.id || null);
    setFormError("");
    setFormOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFormError("");
    try {
      const res = await fetch(editingId ? `/api/products/${editingId}` : "/api/products", {
        method: editingId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        toast.success(editingId ? "Product updated" : "Product created");
        setFormOpen(false);
        setEditingId(null);
        setForm(emptyForm);
        fetchProducts();
      } else {
        const firstField = data.fields ? Object.values(data.fields)[0] : null;
        setFormError(String(firstField || data.error || "Failed to save"));
      }
    } catch {
      setFormError("Network error");
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      const res = await fetch(`/api/products/${deleteTarget.id}`, { method: "DELETE" });
      setDeleteTarget(null);
      if (res.ok) {
        toast.success("Product deleted");
        fetchProducts();
      } else {
        const data = await res.json().catch(() => ({}));
        toast.error(data.error || "Failed to delete product");
      }
    } catch {
      toast.error("Failed to delete product");
    }
  };

  const runImport = async (action: "preview" | "import") => {
    const file = fileRef.current?.files?.[0];
    if (!file) {
      toast.error("Choose a CSV or Excel file first");
      return;
    }
    setImporting(true);
    try {
      const fd = new FormData();
      fd.set("file", file);
      fd.set("action", action);
      const res = await fetch("/api/products/import", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Import failed (${res.status})`);
      if (action === "preview") {
        setPreview({
          fileName: file.name,
          rows: data.rows || [],
          duplicateRows: data.duplicateRows || [],
          errors: data.errors || [],
          total: data.total || 0,
        });
      } else {
        toast.success(`Imported ${data.imported} products (${data.skipped} skipped as duplicates)`);
        setPreview(null);
        setImportOpen(false);
        if (fileRef.current) fileRef.current.value = "";
        fetchProducts();
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Import failed");
    } finally {
      setImporting(false);
    }
  };

  const hasFilters = Boolean(search || debouncedSearch || category);

  const productBulkActions = useMemo(
    () => [
      {
        id: "export-csv",
        label: "Export Selected CSV",
        variant: "secondary" as const,
        onClick: (selected: Product[]) => {
          exportRowsToCsv(
            "products-selected",
            ["Name", "Category", "Brand", "Model", "Unit", "Sell Price", "Currency", "Lead Time Days", "Valid Until", "Status"],
            selected.map((p) => [
              p.name,
              p.category || "",
              p.brand || "",
              p.model || "",
              p.unit || "",
              p.sellPrice ?? "",
              p.currency,
              p.leadTimeDays ?? "",
              p.priceValidUntil ? new Date(p.priceValidUntil).toISOString().slice(0, 10) : "",
              p.isActive ? "Active" : "Inactive",
            ])
          );
          toast.success(`Exported ${selected.length} selected products`);
        },
      },
    ],
    []
  );

  return (
    <div className="page">
      <PageHeader
        title="Products"
        subtitle="Sell price book — what Coldprime charges clients"
        actions={
          <>
            <Button variant="secondary" onClick={() => { setPreview(null); setImportOpen(true); }}>
              <Upload size={14} /> Import CSV / Excel
            </Button>
            <Button variant="primary" onClick={() => openForm()}>
              <Plus size={14} /> Add Product
            </Button>
          </>
        }
      />

      <ErrorBanner message={error} />

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-amber-900">
        <span>
          <strong>Legacy Product List:</strong> New BOQ quotations and vendor price books use{" "}
          <Link href="/item-master" className="font-semibold underline">
            Item Master
          </Link>
          . Use &ldquo;To Item Master&rdquo; on any item below to copy it into the active catalog.
        </span>
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <SearchInput placeholder="Search products..." value={search} onChange={(v) => { setSearch(v); setPage(1); }} />
        <select value={category} onChange={(e) => { setCategory(e.target.value); setPage(1); }}>
          <option value="">All Categories</option>
          <option value="HVAC Equipment">HVAC Equipment</option>
          <option value="IAQ Equipment">IAQ Equipment</option>
          <option value="Sensors">Sensors</option>
          <option value="Spare Parts">Spare Parts</option>
          <option value="Services">Services</option>
          <option value="Consumables">Consumables</option>
        </select>
      </div>

      <div className="page-scroll">
        <ListView<Product>
          listKey="products"
          rows={products}
          getRowId={(p) => p.id}
          loading={loading}
          hasActiveFilters={Boolean(hasFilters || error)}
          emptyMessage="No products yet — create the first item or import a price list."
          emptyFilteredMessage="No products found"
          emptyAction={
            <Button variant="primary" size="sm" onClick={() => openForm()}>
              <Plus size={14} /> Add Product
            </Button>
          }
          builtInViews={PRODUCT_BUILT_IN_VIEWS}
          activeFilters={{ search, category }}
          onApplyView={(view) => {
            const f = view.filters || {};
            setSearch(f.search || "");
            setCategory(f.category || "");
            setPage(1);
          }}
          bulkActions={productBulkActions}
          columns={[
            {
              key: "name",
              label: "Product",
              locked: true,
              sortable: true,
              sortValue: (p) => p.name,
              cellClassName: "font-semibold text-ink",
              render: (p) => p.name,
            },
            {
              key: "category",
              label: "Category",
              sortable: true,
              sortValue: (p) => p.category || "",
              cellClassName: "text-ink-muted",
              render: (p) => p.category || "—",
            },
            {
              key: "brandModel",
              label: "Brand / Model",
              sortable: true,
              sortValue: (p) => [p.brand, p.model].filter(Boolean).join(" / "),
              cellClassName: "whitespace-nowrap text-ink-muted",
              render: (p) => [p.brand, p.model].filter(Boolean).join(" / ") || "—",
            },
            {
              key: "unit",
              label: "Unit",
              cellClassName: "text-ink-muted",
              render: (p) => p.unit || "—",
            },
            {
              key: "sellPrice",
              label: "Sell Price",
              sortable: true,
              sortValue: (p) => (p.sellPrice !== null && p.sellPrice !== undefined ? Number(p.sellPrice) : null),
              cellClassName: "whitespace-nowrap font-medium text-ink",
              render: (p) => (p.sellPrice !== null && p.sellPrice !== undefined ? `${p.sellPrice} ${p.currency}` : "—"),
            },
            {
              key: "leadTimeDays",
              label: "Lead Time",
              sortable: true,
              sortValue: (p) => p.leadTimeDays ?? null,
              cellClassName: "whitespace-nowrap text-ink-muted",
              render: (p) => (p.leadTimeDays !== null && p.leadTimeDays !== undefined ? `${p.leadTimeDays} days` : "—"),
            },
            {
              key: "priceValidUntil",
              label: "Valid Until",
              sortable: true,
              sortValue: (p) => (p.priceValidUntil ? new Date(p.priceValidUntil) : null),
              render: (p) => <ValidityBadge value={p.priceValidUntil} />,
            },
            {
              key: "isActive",
              label: "Status",
              sortable: true,
              sortValue: (p) => (p.isActive ? "Active" : "Inactive"),
              render: (p) => <Badge color={p.isActive ? "green" : "gray"}>{p.isActive ? "Active" : "Inactive"}</Badge>,
            },
            {
              key: "actions",
              label: "Actions",
              locked: true,
              cellClassName: "whitespace-nowrap",
              render: (p) => (
                <>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={async () => {
                      const res = await fetch("/api/item-master", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          name: p.name,
                          category: p.category || null,
                          brand: p.brand || null,
                          model: p.model || null,
                          unit: p.unit || null,
                          defaultLeadTimeDays: p.leadTimeDays ?? null,
                          isActive: p.isActive,
                          notes: p.notes || null,
                        }),
                      });
                      const data = await res.json().catch(() => ({}));
                      if (res.ok) {
                        toast.success(`Copied "${p.name}" to Item Master`);
                      } else {
                        toast.error(data.error || "Could not copy to Item Master");
                      }
                    }}
                    title="Copy into Item Master catalog"
                  >
                    <ArrowRight size={12} /> To Item Master
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => openForm(p)}>
                    <Pencil size={12} /> Edit
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-danger"
                    onClick={() => setDeleteTarget({ id: p.id, name: p.name })}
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

      <Modal open={formOpen} title={editingId ? "Edit Product" : "New Product"} onClose={() => { setFormOpen(false); setEditingId(null); }} width={640}>
        <form onSubmit={handleSubmit}>
          <ErrorBanner message={formError} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="Name" required span={2}>
              <input required className="w-full" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </FormField>
            <FormField label="Category">
              <input className="w-full" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} />
            </FormField>
            <FormField label="Unit">
              <input className="w-full" value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} placeholder="pcs, set, hr..." />
            </FormField>
            <FormField label="Brand">
              <input className="w-full" value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} />
            </FormField>
            <FormField label="Model">
              <input className="w-full" value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} />
            </FormField>
            <FormField label="Sell Price">
              <MoneyInput prefix={null} value={form.sellPrice} onChange={(value) => setForm({ ...form, sellPrice: value })} />
            </FormField>
            <FormField label="Currency">
              <select className="w-full" value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>
                <option value="PHP">PHP</option>
                <option value="USD">USD</option>
              </select>
            </FormField>
            <FormField label="Price Valid Until">
              <input type="date" className="w-full" value={form.priceValidUntil} onChange={(e) => setForm({ ...form, priceValidUntil: e.target.value })} />
            </FormField>
            <FormField label="Lead Time (days)">
              <IntegerInput min={0} value={form.leadTimeDays} onChange={(value) => setForm({ ...form, leadTimeDays: value })} />
            </FormField>
            <FormField label="Status">
              <select className="w-full" value={form.isActive ? "active" : "inactive"} onChange={(e) => setForm({ ...form, isActive: e.target.value === "active" })}>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </FormField>
            <FormField label="Notes">
              <input className="w-full" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            </FormField>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => { setFormOpen(false); setEditingId(null); }} disabled={busy}>Cancel</Button>
            <Button type="submit" variant="primary" busy={busy}>{editingId ? "Update" : "Create"}</Button>
          </div>
        </form>
      </Modal>

      <Modal open={importOpen} title="Import price list" onClose={() => { setImportOpen(false); setPreview(null); }} width={720}>
        <div className="grid gap-3">
          <div className="text-[13px] text-ink-muted">
            Upload a CSV or Excel file. Columns are matched by header (Name / Item, Category, Brand, Model, Unit,
            Price, Currency, Valid Until, Lead Time, Notes). Duplicates on (name, brand, model) are skipped.
          </div>
          <input ref={fileRef} type="file" accept=".csv,.txt,.xlsx" onChange={() => setPreview(null)} />
          {!preview ? (
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setImportOpen(false)} disabled={importing}>Cancel</Button>
              <Button variant="primary" onClick={() => runImport("preview")} busy={importing}>Preview</Button>
            </div>
          ) : (
            <>
              <div className="text-[13px] font-semibold text-ink">
                {preview.fileName}: {preview.total} rows — {preview.duplicateRows.length} duplicate
                {preview.duplicateRows.length === 1 ? "" : "s"} in file, {preview.errors.length} invalid
              </div>
              <div className="max-h-[260px] overflow-y-auto rounded-md border border-line">
                <table className="border-0 text-xs">
                  <tbody>
                    {preview.rows.slice(0, 100).map((r, i) => (
                      <tr key={i} className={preview.duplicateRows.includes(i) ? "bg-[#fdecec]" : ""}>
                        <td className="w-9 text-ink-muted">{i + 1}</td>
                        <td className="font-semibold">{String(r.itemName || "")}</td>
                        <td>{String(r.brand || "")} {String(r.model || "")}</td>
                        <td className="text-right">{r.price !== undefined && r.price !== null ? String(r.price) : ""}</td>
                        <td>{preview.duplicateRows.includes(i) ? <Badge color="red">dup</Badge> : null}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {preview.errors.length > 0 && (
                <div className="text-xs text-danger">
                  {preview.errors.slice(0, 5).map((e, i) => <div key={i}>Row {e.row}: {e.reason}</div>)}
                </div>
              )}
              <div className="flex justify-end gap-2">
                <Button variant="secondary" onClick={() => setPreview(null)} disabled={importing}>Back</Button>
                <Button variant="primary" onClick={() => runImport("import")} busy={importing} disabled={preview.rows.length === 0}>
                  Import {preview.rows.length - preview.duplicateRows.length} products
                </Button>
              </div>
            </>
          )}
        </div>
      </Modal>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete product"
        message={`Delete "${deleteTarget?.name}"? This cannot be undone.`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />
    </div>
  );
}
