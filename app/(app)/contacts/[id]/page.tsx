"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Building2,
  Mail,
  Pencil,
  Phone,
  PhoneCall,
  Trash2,
  User,
} from "lucide-react";
import { toast } from "sonner";
import type { Contact, Opportunity } from "@/lib/types";
import { useCapabilities } from "@/components/shell/capabilities-context";
import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  FormField,
  LoadingState,
  Modal,
  PageHeader,
  Table,
} from "@/components/ui";

type ContactDetail = Contact & {
  emailOptOut?: boolean;
  emailOptOutAt?: string | null;
  company: { id: string; name: string; type?: string; status?: string };
};

type OpportunityRow = Opportunity;

const fmtDate = (value?: string | null) =>
  value ? new Date(value).toLocaleDateString("en-PH", { year: "numeric", month: "short", day: "numeric" }) : "—";

const fmtMoney = (value?: number | null) =>
  value === null || value === undefined
    ? "—"
    : new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP", maximumFractionDigits: 0 }).format(value);

export default function ContactDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const caps = useCapabilities();
  const canManageEmails = caps.has("emails.manage");
  const [contact, setContact] = useState<ContactDetail | null>(null);
  const [opportunities, setOpportunities] = useState<OpportunityRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [form, setForm] = useState({
    firstName: "",
    lastName: "",
    position: "",
    email: "",
    mobile: "",
    landline: "",
    notes: "",
  });

  const load = useCallback(async () => {
    try {
      setError("");
      const res = await fetch(`/api/contacts/${id}`);
      if (!res.ok) {
        setError("Contact not found");
        return;
      }
      setContact((await res.json()) as ContactDetail);
    } catch {
      setError("Failed to load contact");
    } finally {
      setLoading(false);
    }
  }, [id]);

  const loadOpportunities = useCallback(async () => {
    try {
      const res = await fetch(`/api/opportunities?contactId=${encodeURIComponent(id)}&limit=50`);
      if (!res.ok) return;
      const data = await res.json();
      setOpportunities(Array.isArray(data.data) ? data.data : []);
    } catch {
      setOpportunities([]);
    }
  }, [id]);

  useEffect(() => {
    load();
    loadOpportunities();
  }, [load, loadOpportunities]);

  const openEdit = () => {
    if (!contact) return;
    setFormError("");
    setForm({
      firstName: contact.firstName,
      lastName: contact.lastName || "",
      position: contact.position || "",
      email: contact.email || "",
      mobile: contact.mobile || "",
      landline: contact.landline || "",
      notes: contact.notes || "",
    });
    setEditOpen(true);
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!contact) return;
    setSaving(true);
    setFormError("");
    try {
      const res = await fetch(`/api/contacts/${contact.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          ...(contact.version !== undefined ? { version: contact.version } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const firstField = data.fields ? Object.values(data.fields)[0] : null;
        setFormError(String(firstField || data.error || "Failed to save contact"));
        if (res.status === 409) await load();
        return;
      }
      toast.success("Contact updated");
      setEditOpen(false);
      await load();
    } finally {
      setSaving(false);
    }
  };

  const toggleOptOut = async () => {
    if (!contact?.email) return;
    const res = await fetch("/api/emails/opt-out", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: contact.email, undo: contact.emailOptOut || undefined }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(data.error || "Failed to update opt-out");
      return;
    }
    toast.success(contact.emailOptOut ? "Opt-out removed" : "Marked as opted out");
    await load();
  };

  const remove = async () => {
    if (!contact) return;
    setDeleteOpen(false);
    const res = await fetch(`/api/contacts/${contact.id}`, { method: "DELETE" });
    if (!res.ok) {
      toast.error("Failed to delete contact");
      return;
    }
    toast.success("Contact deleted");
    router.push("/contacts");
  };

  if (loading) {
    return (
      <div className="page page-center">
        <LoadingState message="Loading contact…" />
      </div>
    );
  }

  if (!contact) {
    return (
      <div className="page page-center">
        <ErrorBanner message={error || "Contact not found"} />
        <Link href="/contacts" className="btn btn-secondary">
          <ArrowLeft size={14} /> Back to Contacts
        </Link>
      </div>
    );
  }

  const fullName = `${contact.firstName} ${contact.lastName || ""}`.trim();

  return (
    <div className="page">
      <div className="mb-2">
        <Link href="/contacts" className="inline-flex items-center gap-1 text-[12px] text-brand hover:underline">
          <ArrowLeft size={13} /> Contacts
        </Link>
      </div>

      <PageHeader
        title={fullName}
        subtitle={contact.position || "Contact"}
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={openEdit}>
              <Pencil size={13} /> Edit
            </Button>
            <Button variant="ghost" size="sm" className="text-danger" onClick={() => setDeleteOpen(true)}>
              <Trash2 size={13} /> Delete
            </Button>
          </>
        }
      />

      <ErrorBanner message={error} />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <section className="rounded-md border border-line bg-white p-4 lg:col-span-2">
          <h2 className="mb-3 text-[13px] font-semibold text-ink">Contact details</h2>
          <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
            <div>
              <dt className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">Email</dt>
              <dd className="mt-0.5 flex flex-wrap items-center gap-2 text-[13px] text-ink">
                <Mail size={14} className="text-ink-muted" />
                <span>{contact.email || "—"}</span>
                {contact.emailOptOut && <Badge color="red">OPTED OUT</Badge>}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">Mobile</dt>
              <dd className="mt-0.5 flex items-center gap-2 text-[13px] text-ink">
                <Phone size={14} className="text-ink-muted" />
                <span>{contact.mobile || "—"}</span>
              </dd>
            </div>
            <div>
              <dt className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">Landline</dt>
              <dd className="mt-0.5 flex items-center gap-2 text-[13px] text-ink">
                <PhoneCall size={14} className="text-ink-muted" />
                <span>{contact.landline || "—"}</span>
              </dd>
            </div>
            <div>
              <dt className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">Position</dt>
              <dd className="mt-0.5 flex items-center gap-2 text-[13px] text-ink">
                <User size={14} className="text-ink-muted" />
                <span>{contact.position || "—"}</span>
              </dd>
            </div>
          </dl>
          <div className="mt-4 border-t border-line pt-3">
            <p className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">Notes</p>
            <p className="mt-1 whitespace-pre-wrap text-[13px] leading-relaxed text-ink">
              {contact.notes || "No notes yet."}
            </p>
          </div>
        </section>

        <aside className="space-y-4">
          <section className="rounded-md border border-line bg-white p-4">
            <h2 className="mb-3 text-[13px] font-semibold text-ink">Company</h2>
            <div className="flex items-start gap-2 text-[13px]">
              <Building2 size={15} className="mt-0.5 shrink-0 text-ink-muted" />
              <Link href={`/companies/${contact.company.id}`} className="text-brand hover:underline">
                {contact.company.name}
              </Link>
            </div>
          </section>

          <section className="rounded-md border border-line bg-white p-4">
            <h2 className="mb-3 text-[13px] font-semibold text-ink">Email consent</h2>
            {contact.email ? (
              <>
                <p className="mb-2 text-[12px] text-ink-muted">
                  {contact.emailOptOut
                    ? `Opted out${contact.emailOptOutAt ? ` on ${fmtDate(contact.emailOptOutAt)}` : ""}. Bulk sends skip this address.`
                    : "Not opted out. This address can receive bulk outreach."}
                </p>
                {(!contact.emailOptOut || canManageEmails) && (
                  <Button variant="secondary" size="sm" onClick={toggleOptOut}>
                    {contact.emailOptOut ? "Undo opt-out" : "Mark as opted out"}
                  </Button>
                )}
              </>
            ) : (
              <p className="text-[12px] text-ink-muted">Add an email address to manage consent.</p>
            )}
          </section>
        </aside>
      </div>

      <section className="mt-4 rounded-md border border-line bg-white p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-[13px] font-semibold text-ink">Opportunities</h2>
          <Link href={`/opportunities?new=1`} className="text-[12px] text-brand hover:underline">
            New Opportunity
          </Link>
        </div>
        {opportunities.length === 0 ? (
          <EmptyState message="No opportunities linked to this contact yet." />
        ) : (
          <Table columns={["Company", "Type", "Status", "Priority", "Est. Value", "Next Follow-Up"]}>
            {opportunities.map((row) => (
              <tr key={row.id}>
                <td className="font-medium">
                  <Link href={`/opportunities/${row.id}`} className="text-brand hover:underline">
                    {row.company?.name || "Walk-in"}
                  </Link>
                </td>
                <td className="whitespace-nowrap">{(row.type || "").replace(/_/g, " ")}</td>
                <td className="whitespace-nowrap">{row.status}</td>
                <td className="whitespace-nowrap">
                  <Badge color={row.priority === "High" ? "red" : row.priority === "Low" ? "gray" : "blue"}>
                    {row.priority}
                  </Badge>
                </td>
                <td className="whitespace-nowrap">{fmtMoney(row.estimatedValue)}</td>
                <td className="whitespace-nowrap">{fmtDate(row.nextFollowUp)}</td>
              </tr>
            ))}
          </Table>
        )}
      </section>

      <Modal open={editOpen} title="Edit Contact" onClose={() => setEditOpen(false)}>
        <form onSubmit={save}>
          <ErrorBanner message={formError} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="First Name" required>
              <input
                required
                className="w-full"
                value={form.firstName}
                onChange={(event) => setForm({ ...form, firstName: event.target.value })}
              />
            </FormField>
            <FormField label="Last Name">
              <input
                className="w-full"
                value={form.lastName}
                onChange={(event) => setForm({ ...form, lastName: event.target.value })}
              />
            </FormField>
            <FormField label="Position">
              <input
                className="w-full"
                value={form.position}
                onChange={(event) => setForm({ ...form, position: event.target.value })}
              />
            </FormField>
            <FormField label="Email">
              <input
                type="email"
                className="w-full"
                value={form.email}
                onChange={(event) => setForm({ ...form, email: event.target.value })}
              />
            </FormField>
            <FormField label="Mobile">
              <input
                className="w-full"
                value={form.mobile}
                onChange={(event) => setForm({ ...form, mobile: event.target.value })}
              />
            </FormField>
            <FormField label="Landline">
              <input
                className="w-full"
                value={form.landline}
                onChange={(event) => setForm({ ...form, landline: event.target.value })}
              />
            </FormField>
            <FormField label="Notes" span={2}>
              <textarea
                rows={3}
                className="w-full"
                value={form.notes}
                onChange={(event) => setForm({ ...form, notes: event.target.value })}
              />
            </FormField>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setEditOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" busy={saving}>
              Save changes
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={deleteOpen}
        title="Delete contact"
        message={`Delete "${fullName}"? This cannot be undone.`}
        onCancel={() => setDeleteOpen(false)}
        onConfirm={remove}
      />
    </div>
  );
}
