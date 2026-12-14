"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { Contact, CompanyOption } from "@/lib/types";
import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyRow,
  EmptyState,
  ErrorBanner,
  FormField,
  Modal,
  PageHeader,
  Pagination,
  SearchInput,
  Table,
} from "@/components/ui";

const emptyForm = {
  companyId: "",
  firstName: "",
  lastName: "",
  position: "",
  email: "",
  mobile: "",
  landline: "",
  notes: "",
};

export default function ContactsPage() {
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [loading, setLoading] = useState(true);
  const [companies, setCompanies] = useState<CompanyOption[]>([]);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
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
    if (params.get("new") === "1") {
      setShowForm(true);
      setEditingId(null);
      setForm(emptyForm);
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
  }, [page, debouncedSearch]);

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

  const handleOptOut = async (c: Contact) => {
    if (!c.email) return;
    setError("");
    try {
      const res = await fetch("/api/emails/opt-out", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: c.email, undo: c.emailOptOut || undefined }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to update opt-out");
        return;
      }
      toast.success(c.emailOptOut ? "Opt-out removed" : "Marked as opted out");
      fetchContacts();
    } catch {
      toast.error("Failed to update opt-out");
    }
  };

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
              setForm(emptyForm);
            }}
          >
            <Plus size={14} /> Add Contact
          </Button>
        }
      />

      <ErrorBanner message={error} />

      <Modal open={showForm} title={editingId ? "Edit Contact" : "New Contact"} onClose={() => { setShowForm(false); setEditingId(null); }}>
        <form onSubmit={handleSubmit}>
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
            <FormField label="Landline">
              <input className="w-full" value={form.landline} onChange={(e) => setForm({ ...form, landline: e.target.value })} placeholder="(032) 123-4567" />
            </FormField>
            <FormField label="Notes" span={2}>
              <textarea rows={2} className="w-full" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            </FormField>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => { setShowForm(false); setEditingId(null); }}>Cancel</Button>
            <Button type="submit" variant="primary" busy={saving}>{editingId ? "Update Contact" : "Create Contact"}</Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete contact"
        message={`Delete "${deleteTarget?.name}"? This cannot be undone.`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <SearchInput placeholder="Search contacts..." width={360} value={search} onChange={(v) => { setSearch(v); setPage(1); }} />
      </div>

      <div className="page-scroll">
        {!loading && contacts.length === 0 && !search && !debouncedSearch && !error ? (
          <EmptyState
            message="No contacts yet — add your first contact."
            action={
              <Button variant="primary" size="sm" onClick={() => setShowForm(true)}>
                <Plus size={14} /> Add Contact
              </Button>
            }
          />
        ) : (
          <Table columns={["Name", "Company", "Position", "Email", "Mobile", "Landline", "Actions"]}>
            {contacts.map((c) => (
              <tr key={c.id} className="text-[12px]">
                <td className="font-medium text-ink">
                  {c.firstName} {c.lastName || ""}
                </td>
                <td>
                  <Link href={`/companies/${c.company.id}`} className="text-brand hover:underline">
                    {c.company.name}
                  </Link>
                </td>
                <td className="text-ink-muted">{c.position || "—"}</td>
                <td>
                  <span className="inline-flex items-center gap-1.5">
                    <span>{c.email || "—"}</span>
                    {c.emailOptOut && (
                      <Badge
                        color="red"
                        title={`Opted out ${c.emailOptOutAt ? new Date(c.emailOptOutAt).toLocaleString() : ""}`}
                      >
                        OPTED OUT
                      </Badge>
                    )}
                  </span>
                </td>
                <td className="whitespace-nowrap text-ink-muted">{c.mobile || "—"}</td>
                <td className="whitespace-nowrap text-ink-muted">{c.landline || "—"}</td>
                <td className="whitespace-nowrap">
                  <Button variant="ghost" size="sm" onClick={() => handleEdit(c)}>
                    <Pencil size={12} /> Edit
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleOptOut(c)}
                    disabled={!c.email}
                    title={c.email ? (c.emailOptOut ? "Undo opt-out (admins only)" : `Mark ${c.email} as opted out`) : "No email address"}
                  >
                    {c.emailOptOut ? "Undo opt-out" : "Opt out"}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-danger"
                    onClick={() => setDeleteTarget({ id: c.id, name: `${c.firstName} ${c.lastName || ""}`.trim() })}
                  >
                    <Trash2 size={12} /> Delete
                  </Button>
                </td>
              </tr>
            ))}
            {contacts.length === 0 && <EmptyRow colSpan={7} message={loading ? "Loading…" : "No contacts found"} />}
          </Table>
        )}
      </div>

      {total > 50 && <Pagination page={page} total={total} onPage={setPage} />}
    </div>
  );
}
