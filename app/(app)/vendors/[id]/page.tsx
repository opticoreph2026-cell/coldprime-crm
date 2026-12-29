"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { ExternalLink, Pencil, Plus, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import type { Vendor, VendorContact, VendorMaterial, Document } from "@/lib/types";
import { DOCUMENT_CATEGORIES } from "@/lib/enums";
import { priceValidity } from "@/lib/dates";
import { useCapabilities } from "@/components/shell/capabilities-context";
import { HighlightsPanel } from "@/components/crm/highlights-panel";
import { RecordHeader } from "@/components/crm/record-header";
import { RecordTabs } from "@/components/crm/record-tabs";
import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  FormField,
  IntegerInput,
  LoadingState,
  Modal,
  MoneyInput,
  Table,
} from "@/components/ui";

type Tab = "contacts" | "materials" | "documents";
type DeleteTarget = { kind: "contact" | "material" | "document"; id: string; name: string };

const emptyContact = { firstName: "", lastName: "", position: "", email: "", mobile: "" };
const emptyMaterial = { itemName: "", category: "", brand: "", model: "", unit: "", unitPrice: "", priceValidUntil: "", leadTimeDays: "" };
const emptyDoc = { category: "Product Data Sheet", fileName: "", fileUrl: "" };

interface ImportPreview {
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

export default function VendorDetailPage() {
  const { id } = useParams();
  const caps = useCapabilities();
  const canSeeCost = caps.has("cost.view");
  const [vendor, setVendor] = useState<Vendor | null>(null);
  const [contacts, setContacts] = useState<VendorContact[]>([]);
  const [materials, setMaterials] = useState<VendorMaterial[]>([]);
  const [docs, setDocs] = useState<Document[]>([]);
  const [activeTab, setActiveTab] = useState<Tab>("contacts");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const [contactModal, setContactModal] = useState<{ open: boolean; id: string | null }>({ open: false, id: null });
  const [contactForm, setContactForm] = useState(emptyContact);
  const [materialModal, setMaterialModal] = useState<{ open: boolean; id: string | null }>({ open: false, id: null });
  const [materialForm, setMaterialForm] = useState(emptyMaterial);
  const [docModal, setDocModal] = useState(false);
  const [docForm, setDocForm] = useState(emptyDoc);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/vendors/${id}`);
      if (!res.ok) {
        setError("Vendor not found");
        return;
      }
      const data = await res.json();
      setVendor(data);
      setContacts(data.contacts || []);
      setMaterials(data.materials || []);
      const docsRes = await fetch(`/api/documents?vendorId=${id}`);
      const docsData = await docsRes.json();
      setDocs(Array.isArray(docsData) ? docsData : docsData.data || []);
    } catch {
      setError("Failed to load vendor");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const openContact = (c?: VendorContact) => {
    setContactForm(
      c
        ? { firstName: c.firstName, lastName: c.lastName || "", position: c.position || "", email: c.email || "", mobile: c.mobile || "" }
        : emptyContact
    );
    setContactModal({ open: true, id: c?.id || null });
    setError("");
  };

  const saveContact = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await fetch(
        contactModal.id ? `/api/vendors/contacts/${contactModal.id}` : `/api/vendors/${id}/contacts`,
        {
          method: contactModal.id ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(contactForm),
        }
      );
      if (!res.ok) {
        const d = await res.json();
        setError(d.error || "Failed to save contact");
      } else {
        toast.success(contactModal.id ? "Contact updated" : "Contact added");
        setContactModal({ open: false, id: null });
        load();
      }
    } finally {
      setBusy(false);
    }
  };

  const openMaterial = (m?: VendorMaterial) => {
    setMaterialForm(
      m
        ? {
            itemName: m.itemName,
            category: m.category || "",
            brand: m.brand || "",
            model: m.model || "",
            unit: m.unit || "",
            unitPrice: m.unitPrice !== undefined && m.unitPrice !== null ? String(m.unitPrice) : "",
            priceValidUntil: m.priceValidUntil ? String(m.priceValidUntil).slice(0, 10) : "",
            leadTimeDays: m.leadTimeDays !== undefined && m.leadTimeDays !== null ? String(m.leadTimeDays) : "",
          }
        : emptyMaterial
    );
    setMaterialModal({ open: true, id: m?.id || null });
    setError("");
  };

  const saveMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await fetch(
        materialModal.id ? `/api/vendors/materials/${materialModal.id}` : `/api/vendors/${id}/materials`,
        {
          method: materialModal.id ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(materialForm),
        }
      );
      if (!res.ok) {
        const d = await res.json();
        setError(d.error || "Failed to save material");
      } else {
        toast.success(materialModal.id ? "Material updated" : "Material added");
        setMaterialModal({ open: false, id: null });
        load();
      }
    } finally {
      setBusy(false);
    }
  };

  const saveDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/documents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...docForm, vendorId: id }),
      });
      if (!res.ok) {
        const d = await res.json();
        setError(d.error || "Failed to add document");
      } else {
        toast.success("Document added");
        setDocModal(false);
        setDocForm(emptyDoc);
        load();
      }
    } finally {
      setBusy(false);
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
      fd.set("vendorId", String(id));
      const res = await fetch("/api/vendors/import", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Import failed (${res.status})`);
      if (action === "preview") {
        setPreview({
          rows: data.rows || [],
          duplicateRows: data.duplicateRows || [],
          errors: data.errors || [],
          total: data.total || 0,
        });
      } else {
        toast.success(`Imported ${data.imported} items (${data.skipped} skipped as duplicates)`);
        setPreview(null);
        setImportOpen(false);
        if (fileRef.current) fileRef.current.value = "";
        load();
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Import failed");
    } finally {
      setImporting(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      const url =
        deleteTarget.kind === "contact"
          ? `/api/vendors/contacts/${deleteTarget.id}`
          : deleteTarget.kind === "material"
            ? `/api/vendors/materials/${deleteTarget.id}`
            : `/api/documents/${deleteTarget.id}`;
      const res = await fetch(url, { method: "DELETE" });
      setDeleteTarget(null);
      if (res.ok) {
        toast.success("Deleted");
        load();
      } else {
        toast.error("Failed to delete item");
      }
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="page page-center">
        <LoadingState message="Loading vendor…" />
      </div>
    );
  }
  if (!vendor) {
    return (
      <div className="page page-center">
        <ErrorBanner message={error || "Vendor not found"}>
          <Link href="/vendors" className="btn btn-secondary btn-sm">Back to Vendors</Link>
        </ErrorBanner>
      </div>
    );
  }

  const tabs = [
    { id: "contacts", label: "Contacts", count: contacts.length },
    { id: "materials", label: "Price List", count: materials.length },
    { id: "documents", label: "Documents", count: docs.length },
  ];

  return (
    <div className="page !pt-0">
      <RecordHeader
        backHref="/vendors"
        backLabel="Vendors"
        title={vendor.name}
        subtitle={`${vendor.category || "Vendor"} · ${vendor.branch.name}`}
        statusBadge={
          <Badge color={vendor.status === "Active" ? "green" : "gray"}>{vendor.status}</Badge>
        }
        primaryAction={
          activeTab === "contacts" ? (
            <Button variant="primary" size="sm" onClick={() => openContact()}>
              <Plus size={14} /> Add Contact
            </Button>
          ) : activeTab === "materials" ? (
            <Button variant="primary" size="sm" onClick={() => openMaterial()}>
              <Plus size={14} /> Add Material
            </Button>
          ) : (
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                setDocForm(emptyDoc);
                setError("");
                setDocModal(true);
              }}
            >
              <Plus size={14} /> Add Document
            </Button>
          )
        }
      />

      <div className="page-scroll pt-4">
        <ErrorBanner message={error} />

        <div className="mb-4">
          <HighlightsPanel
            items={[
              { label: "Category", value: vendor.category || "Vendor" },
              { label: "Branch", value: vendor.branch.name },
              { label: "Contacts", value: String(contacts.length) },
              { label: "Price Book Items", value: String(materials.length) },
              { label: "Documents", value: String(docs.length) },
            ]}
          />
        </div>

        <div className="overflow-hidden rounded-lg border border-line bg-white shadow-[0_1px_2px_rgba(17,24,39,0.03)]">
          <RecordTabs
            tabs={tabs}
            activeTab={activeTab}
            onChange={(id) => setActiveTab(id as Tab)}
          />

          <div className="p-4">
            {activeTab === "contacts" && (
              <div>
                {contacts.length === 0 ? (
                  <EmptyState message="No contacts yet — add the first vendor contact." />
                ) : (
                  <div className="rounded-lg border border-line bg-white">
                    {contacts.map((c, i) => (
                      <div
                        key={c.id}
                        className={`flex items-center gap-3 px-4 py-2.5 ${i === 0 ? "" : "border-t border-line"}`}
                      >
                        <div className="min-w-0 flex-1">
                          <span className="font-semibold text-ink">
                            {c.firstName} {c.lastName || ""}
                          </span>
                          {c.position && <span className="ml-2 text-[12px] text-ink-muted">{c.position}</span>}
                          <div className="text-[12px] text-ink-muted tabular-nums">
                            {[c.email, c.mobile].filter(Boolean).join(" · ") || "—"}
                          </div>
                        </div>
                        <Button variant="ghost" size="sm" onClick={() => openContact(c)}>
                          <Pencil size={12} /> Edit
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-danger"
                          onClick={() =>
                            setDeleteTarget({
                              kind: "contact",
                              id: c.id,
                              name: `${c.firstName} ${c.lastName || ""}`.trim(),
                            })
                          }
                        >
                          <Trash2 size={12} /> Delete
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeTab === "materials" && (
              <div>
                <div className="mb-3 flex flex-wrap gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setPreview(null);
                      setImportOpen(true);
                    }}
                  >
                    <Upload size={14} /> Import Price List
                  </Button>
                </div>
                {materials.length === 0 ? (
                  <EmptyState message="No materials listed — add an item or import a price list." />
                ) : (
                  <Table
                    columns={[
                      "Item",
                      "Category",
                      "Brand",
                      "Model",
                      "Unit",
                      ...(canSeeCost ? ["Unit Price"] : []),
                      "Lead Time",
                      "Valid Until",
                      "Actions",
                    ]}
                  >
                    {materials.map((m) => (
                      <tr key={m.id} className="text-[12.5px]">
                        <td className="font-semibold text-ink">{m.itemName}</td>
                        <td>{m.category || "—"}</td>
                        <td>{m.brand || "—"}</td>
                        <td>{m.model || "—"}</td>
                        <td>{m.unit || "—"}</td>
                        {canSeeCost && (
                          <td className="whitespace-nowrap tabular-nums">
                            {m.unitPrice ?? "—"} {m.currency}
                          </td>
                        )}
                        <td className="whitespace-nowrap tabular-nums">
                          {m.leadTimeDays !== null && m.leadTimeDays !== undefined ? `${m.leadTimeDays} days` : "—"}
                        </td>
                        <td>
                          <ValidityBadge value={m.priceValidUntil} />
                        </td>
                        <td className="whitespace-nowrap">
                          <Button variant="ghost" size="sm" onClick={() => openMaterial(m)}>
                            <Pencil size={12} /> Edit
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="text-danger"
                            onClick={() => setDeleteTarget({ kind: "material", id: m.id, name: m.itemName })}
                          >
                            <Trash2 size={12} /> Delete
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </Table>
                )}
              </div>
            )}

            {activeTab === "documents" && (
              <div>
                {docs.length === 0 ? (
                  <EmptyState message="No documents attached to this vendor." />
                ) : (
                  <div className="rounded-lg border border-line bg-white">
                    {docs.map((d, i) => (
                      <div
                        key={d.id}
                        className={`flex items-center gap-3 px-4 py-2.5 ${i === 0 ? "" : "border-t border-line"}`}
                      >
                        <Badge color="blue">{d.category}</Badge>
                        <a
                          href={d.fileUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="flex flex-1 items-center gap-1 truncate text-[13px] text-brand hover:underline"
                        >
                          <span className="truncate">{d.fileName}</span>
                          <ExternalLink size={12} className="shrink-0" />
                        </a>
                        <span className="text-[11px] text-ink-muted tabular-nums">{new Date(d.createdAt).toLocaleDateString()}</span>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-danger"
                          onClick={() => setDeleteTarget({ kind: "document", id: d.id, name: d.fileName })}
                        >
                          <Trash2 size={12} /> Delete
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      <Modal open={contactModal.open} title={contactModal.id ? "Edit Contact" : "Add Contact"} onClose={() => setContactModal({ open: false, id: null })} width={520}>
        <form onSubmit={saveContact} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <FormField label="First Name" required>
            <input required className="w-full" value={contactForm.firstName} onChange={(e) => setContactForm({ ...contactForm, firstName: e.target.value })} />
          </FormField>
          <FormField label="Last Name">
            <input className="w-full" value={contactForm.lastName} onChange={(e) => setContactForm({ ...contactForm, lastName: e.target.value })} />
          </FormField>
          <FormField label="Position">
            <input className="w-full" value={contactForm.position} onChange={(e) => setContactForm({ ...contactForm, position: e.target.value })} />
          </FormField>
          <FormField label="Mobile">
            <input className="w-full" value={contactForm.mobile} onChange={(e) => setContactForm({ ...contactForm, mobile: e.target.value })} />
          </FormField>
          <FormField label="Email" span={2}>
            <input type="email" className="w-full" value={contactForm.email} onChange={(e) => setContactForm({ ...contactForm, email: e.target.value })} />
          </FormField>
          <div className="flex justify-end gap-2 pt-1 sm:col-span-2">
            <Button variant="secondary" onClick={() => setContactModal({ open: false, id: null })} disabled={busy}>Cancel</Button>
            <Button type="submit" variant="primary" busy={busy}>{contactModal.id ? "Update" : "Add"}</Button>
          </div>
        </form>
      </Modal>

      <Modal open={materialModal.open} title={materialModal.id ? "Edit Material" : "Add Material"} onClose={() => setMaterialModal({ open: false, id: null })} width={560}>
        <form onSubmit={saveMaterial} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <FormField label="Item Name" required span={2}>
            <input required className="w-full" value={materialForm.itemName} onChange={(e) => setMaterialForm({ ...materialForm, itemName: e.target.value })} />
          </FormField>
          <FormField label="Category">
            <input className="w-full" value={materialForm.category} onChange={(e) => setMaterialForm({ ...materialForm, category: e.target.value })} />
          </FormField>
          <FormField label="Brand">
            <input className="w-full" value={materialForm.brand} onChange={(e) => setMaterialForm({ ...materialForm, brand: e.target.value })} />
          </FormField>
          <FormField label="Model">
            <input className="w-full" value={materialForm.model} onChange={(e) => setMaterialForm({ ...materialForm, model: e.target.value })} />
          </FormField>
          <FormField label="Unit">
            <input className="w-full" value={materialForm.unit} onChange={(e) => setMaterialForm({ ...materialForm, unit: e.target.value })} placeholder="pcs, box, roll..." />
          </FormField>
          {canSeeCost && (
            <FormField label="Unit Price (cost)">
              <MoneyInput prefix={null} value={materialForm.unitPrice} onChange={(value) => setMaterialForm({ ...materialForm, unitPrice: value })} />
            </FormField>
          )}
          <FormField label="Lead Time (days)">
            <IntegerInput min={0} value={materialForm.leadTimeDays} onChange={(value) => setMaterialForm({ ...materialForm, leadTimeDays: value })} />
          </FormField>
          <FormField label="Price Valid Until">
            <input type="date" className="w-full" value={materialForm.priceValidUntil} onChange={(e) => setMaterialForm({ ...materialForm, priceValidUntil: e.target.value })} />
          </FormField>
          <div className="flex justify-end gap-2 pt-1 sm:col-span-2">
            <Button variant="secondary" onClick={() => setMaterialModal({ open: false, id: null })} disabled={busy}>Cancel</Button>
            <Button type="submit" variant="primary" busy={busy}>{materialModal.id ? "Update" : "Add"}</Button>
          </div>
        </form>
      </Modal>

      <Modal open={docModal} title="Add Document" onClose={() => setDocModal(false)} width={520}>
        <form onSubmit={saveDoc} className="grid gap-3">
          <FormField label="Category" required>
            <select className="w-full" value={docForm.category} onChange={(e) => setDocForm({ ...docForm, category: e.target.value })}>
              {DOCUMENT_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </FormField>
          <FormField label="File Name" required>
            <input required className="w-full" value={docForm.fileName} onChange={(e) => setDocForm({ ...docForm, fileName: e.target.value })} />
          </FormField>
          <FormField label="File URL" required>
            <input required type="url" className="w-full" value={docForm.fileUrl} onChange={(e) => setDocForm({ ...docForm, fileUrl: e.target.value })} placeholder="https://..." />
          </FormField>
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="secondary" onClick={() => setDocModal(false)} disabled={busy}>Cancel</Button>
            <Button type="submit" variant="primary" busy={busy}>Add Document</Button>
          </div>
        </form>
      </Modal>

      <Modal open={importOpen} title="Import price list" onClose={() => { setImportOpen(false); setPreview(null); }} width={720}>
        <div className="grid gap-3">
          <div className="text-[13px] text-ink-muted">
            Upload a CSV or Excel file with columns like Item Name, Category, Brand, Model, Unit, Unit Price,
            Valid Until, Lead Time. Duplicates on (vendor, brand, model) are skipped.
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
                {preview.total} rows — {preview.duplicateRows.length} duplicate{preview.duplicateRows.length === 1 ? "" : "s"}, {preview.errors.length} invalid
              </div>
              <div className="max-h-[260px] overflow-y-auto rounded-md border border-line">
                <table className="border-0 text-xs">
                  <tbody>
                    {preview.rows.slice(0, 100).map((r, i) => (
                      <tr key={i} className={preview.duplicateRows.includes(i) ? "bg-[#fdecec]" : ""}>
                        <td className="w-9 text-ink-muted">{i + 1}</td>
                        <td className="font-semibold">{String(r.itemName || "")}</td>
                        <td>{String(r.brand || "")} {String(r.model || "")}</td>
                        {canSeeCost && (
                          <td className="text-right">{r.price !== undefined && r.price !== null ? String(r.price) : ""}</td>
                        )}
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
                  Import {preview.rows.length - preview.duplicateRows.length} items
                </Button>
              </div>
            </>
          )}
        </div>
      </Modal>

      <ConfirmDialog
        open={deleteTarget !== null}
        title={`Delete ${deleteTarget?.kind || "item"}`}
        message={`Delete "${deleteTarget?.name}"? This cannot be undone.`}
        busy={busy}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />
    </div>
  );
}
