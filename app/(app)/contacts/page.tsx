"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import Link from "next/link";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { Contact, CompanyOption } from "@/lib/types";
import { exportRowsToCsv, type SavedListView } from "@/lib/list-view";
import { ListView } from "@/components/crm/list-view";
import { Badge, Button, CollapsibleSection, ConfirmDialog, Drawer, ErrorBanner, FormField, PageHeader, Pagination, SearchInput } from "@/components/ui";
import { CONTACT_STATUSES } from "@/lib/enums";

const CONTACT_BUILT_IN_VIEWS: SavedListView[] = [
  { id: "all", name: "All Contacts", filters: {} },
];

const emptyForm = {
  companyId: "",
  firstName: "",
  lastName: "",
  position: "",
  email: "",
  mobile: "",
  landline: "",
  status: "Active",
  notes: "",
};

export default function ContactsPage() {
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [loading, setLoading] = useState(true);
  const [companies, setCompanies] = useState<CompanyOption[]>([]);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [companyFilter, setCompanyFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingVersion, setEditingVersion] = useState<number | undefined>(undefined);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(emptyForm);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const companyId = params.get("companyId") || "";
    if (companyId) setCompanyFilter(companyId);
    if (params.get("new") === "1") {
      setShowForm(true);
      setEditingId(null);
      setForm({ ...emptyForm, companyId });
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const fetchContacts = useCallback(async () => {
    try {
      setError("");
      const params = new URLSearchParams({ page: String(page), limit: "50" });
      if (debouncedSearch) params.set("search", debouncedSearch);
      if (companyFilter) params.set("companyId", companyFilter);
      if (statusFilter) params.set("status", statusFilter);
      const res = await fetch(`/api/contacts?${params}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to load contacts");
        return;
      }
      setContacts(data.data || []);
      setTotal(data.pagination?.total || 0);
    } catch (err) {
      setError("Failed to load contacts");
      console.error("Failed to fetch contacts:", err);
    } finally {
      setLoading(false);
    }
  }, [page, debouncedSearch, companyFilter, statusFilter]);

  useEffect(() => {
    fetchContacts();
  }, [fetchContacts]);

  useEffect(() => {
    fetch("/api/companies?limit=999")
      .then((r) => r.json())
      .then((d) => setCompanies((d.data || []).map((c: CompanyOption) => ({ id: c.id, name: c.name }))))
      .catch(console.error);
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");
    setSaving(true);
    try {
      const url = editingId ? `/api/contacts/${editingId}` : "/api/contacts";
      const method = editingId ? "PUT" : "POST";
      const payload = editingId && editingVersion !== undefined ? { ...form, version: editingVersion } : form;
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 409 && data.code === "CONFLICT") {
          setFormError(data.error || "This contact was modified by another user. Refreshing list...");
          fetchContacts();
        } else {
          const firstField = data.fields ? Object.values(data.fields)[0] : null;
          setFormError(String(firstField || data.error || "Failed to save contact"));
        }
        return;
      }
      toast.success(editingId ? "Contact updated" : "Contact created");
      setShowForm(false);
      setEditingId(null);
      setEditingVersion(undefined);
      setForm(emptyForm);
      fetchContacts();
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = (c: Contact) => {
    setFormError("");
    setForm({
      companyId: c.company.id,
      firstName: c.firstName,
      lastName: c.lastName || "",
      position: c.position || "",
      email: c.email || "",
      mobile: c.mobile || "",
      landline: c.landline || "",
      status: c.status || "Active",
      notes: c.notes || "",
    });
    setEditingId(c.id);
    setEditingVersion(c.version);
    setShowForm(true);
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const res = await fetch(`/api/contacts/${deleteTarget.id}`, { method: "DELETE" });
    setDeleteTarget(null);
    if (res.ok) {
      toast.success("Contact deleted");
      fetchContacts();
    } else {
      toast.error("Failed to delete contact");
    }
  };

  const contactBulkActions = useMemo(
    () => [
      {
        id: "export-csv",
        label: "Export Selected CSV",
        variant: "secondary" as const,
        onClick: (selected: Contact[]) => {
          exportRowsToCsv(
            "contacts-selected",
            ["Name", "Company", "Position", "Email", "Mobile", "Landline"],
            selected.map((c) => [
              `${c.firstName} ${c.lastName || ""}`.trim(),
              c.company.name,
              c.position || "",
              c.email || "",
              c.mobile || "",
              c.landline || "",
            ])
          );
          toast.success(`Exported ${selected.length} selected contacts`);
        },
      },
    ],
    []
  );

  return (
    <div className="page">
      <PageHeader
        title="Contacts"
        subtitle={`${total} contacts total`}
        actions={
          <Button
            variant="primary"
            onClick={() => {
              setShowForm(true);
              setEditingId(null);
              setFormError("");
              setForm({ ...emptyForm, companyId: companyFilter });
            }}
          >
            <Plus size={14} /> Add Contact
          </Button>
        }
      />

      <ErrorBanner message={error} />

      <Drawer
        open={showForm}
        title={editingId ? "Edit Contact" : "New Contact"}
        onClose={() => { setShowForm(false); setEditingId(null); }}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => { setShowForm(false); setEditingId(null); }}>Cancel</Button>
            <Button type="submit" form="contact-drawer-form" variant="primary" busy={saving}>
              {editingId ? "Update Contact" : "Create Contact"}
            </Button>
          </div>
        }
      >
        <form id="contact-drawer-form" onSubmit={handleSubmit}>
          <ErrorBanner message={formError} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="Company" required span={2}>
              <select required className="w-full" value={form.companyId} onChange={(e) => setForm({ ...form, companyId: e.target.value })}>
                <option value="">Select company</option>
                {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </FormField>
            <FormField label="First Name" required>
              <input required className="w-full" value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} />
            </FormField>
            <FormField label="Last Name">
              <input className="w-full" value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} />
            </FormField>
            <FormField label="Position">
              <input className="w-full" value={form.position} onChange={(e) => setForm({ ...form, position: e.target.value })} />
            </FormField>
            <FormField label="Email">
              <input type="email" className="w-full" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </FormField>
            <FormField label="Mobile">
              <input className="w-full" value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} placeholder="0917-123-4567" />
            </FormField>
            <FormField label="Status">
              <select className="w-full" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                {CONTACT_STATUSES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </FormField>
            <CollapsibleSection
              title="More details (landline, notes)"
              defaultOpen={Boolean(editingId || form.landline || form.notes)}
              className="sm:col-span-2"
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <FormField label="Landline" span={2}>
                  <input className="w-full" value={form.landline} onChange={(e) => setForm({ ...form, landline: e.target.value })} placeholder="(032) 123-4567" />
                </FormField>
                <FormField label="Notes" span={2}>
                  <textarea rows={2} className="w-full" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
                </FormField>
              </div>
            </CollapsibleSection>
          </div>
        </form>
      </Drawer>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete contact"
        message={`Delete "${deleteTarget?.name}"? This cannot be undone.`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <SearchInput placeholder="Search contacts..." width={360} value={search} onChange={(v) => { setSearch(v); setPage(1); }} />
        <select
          value={companyFilter}
          onChange={(e) => {
            setCompanyFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All Companies</option>
          {companies.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All Statuses</option>
          {CONTACT_STATUSES.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
      </div>

      <div className="page-scroll">
        <ListView<Contact>
          listKey="contacts"
          rows={contacts}
          getRowId={(c) => c.id}
          loading={loading}
          hasActiveFilters={Boolean(search || debouncedSearch || companyFilter || statusFilter || error)}
          emptyMessage="No contacts yet — add your first contact."
          emptyFilteredMessage="No contacts found"
          emptyAction={
            <Button variant="primary" size="sm" onClick={() => setShowForm(true)}>
              <Plus size={14} /> Add Contact
            </Button>
          }
          builtInViews={CONTACT_BUILT_IN_VIEWS}
          activeFilters={{ search, companyFilter }}
          onApplyView={(view) => {
            setSearch(view.filters?.search || "");
            setPage(1);
          }}
          bulkActions={contactBulkActions}
          columns={[
            {
              key: "name",
              label: "Name",
              locked: true,
              sortable: true,
              sortValue: (c) => `${c.firstName} ${c.lastName || ""}`.trim(),
              cellClassName: "font-medium text-ink",
              render: (c) => (
                <Link href={`/contacts/${c.id}`} className="text-brand hover:underline">
                  {c.firstName} {c.lastName || ""}
                </Link>
              ),
            },
            {
              key: "company",
              label: "Company",
              sortable: true,
              sortValue: (c) => c.company.name,
              render: (c) => (
                <Link href={`/companies/${c.company.id}`} className="text-brand hover:underline">
                  {c.company.name}
                </Link>
              ),
            },
            {
              key: "position",
              label: "Position",
              sortable: true,
              sortValue: (c) => c.position || "",
              cellClassName: "text-ink-muted",
              render: (c) => c.position || "—",
            },
            {
              key: "email",
              label: "Email",
              sortable: true,
              sortValue: (c) => c.email || "",
              render: (c) => c.email || "—",
            },
            {
              key: "mobile",
              label: "Mobile",
              cellClassName: "whitespace-nowrap text-ink-muted",
              render: (c) => c.mobile || "—",
            },
            {
              key: "landline",
              label: "Landline",
              cellClassName: "whitespace-nowrap text-ink-muted",
              render: (c) => c.landline || "—",
            },
            {
              key: "status",
              label: "Status",
              sortable: true,
              sortValue: (c) => c.status || "Active",
              render: (c) => (
                <Badge color={c.status === "Inactive" ? "gray" : "green"}>
                  {c.status || "Active"}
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
                  <Button variant="ghost" size="sm" onClick={() => handleEdit(c)}>
                    <Pencil size={12} /> Edit
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-danger"
                    onClick={() => setDeleteTarget({ id: c.id, name: `${c.firstName} ${c.lastName || ""}`.trim() })}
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
    </div>
  );
}
