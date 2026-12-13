"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import {
  Building2,
  ClipboardList,
  FileText,
  Mail,
  MessageSquare,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import type { Activity, CompanyOption, ProjectOption } from "@/lib/types";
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

const TYPES = [
  "Phone Call",
  "Email",
  "SMS",
  "Meeting",
  "Site Visit",
  "Site Inspection",
  "Follow-Up",
  "Quotation Sent",
  "Quotation Follow-Up",
  "Accreditation Follow-Up",
  "Data Gathering",
  "Other",
];

const TYPE_BADGE: Record<string, string> = {
  "Phone Call": "blue",
  Email: "blue",
  SMS: "purple",
  Meeting: "green",
  "Site Visit": "blue",
  "Site Inspection": "blue",
  "Follow-Up": "yellow",
  "Quotation Sent": "purple",
  "Quotation Follow-Up": "purple",
  "Accreditation Follow-Up": "purple",
  "Data Gathering": "gray",
  Other: "gray",
};

const TYPE_ICON: Record<string, React.ComponentType<{ size?: number; className?: string }>> = {
  "Phone Call": Phone,
  Email: Mail,
  SMS: MessageSquare,
  Meeting: Users,
  "Site Visit": Building2,
  "Site Inspection": Search,
  "Follow-Up": RefreshCw,
  "Quotation Sent": FileText,
};

const emptyForm = () => ({
  companyId: "",
  projectId: "",
  type: "Phone Call",
  date: new Date().toISOString().split("T")[0],
  time: "",
  performedBy: "",
  contactPerson: "",
  description: "",
  result: "",
  nextAction: "",
  nextFollowUp: "",
  notes: "",
});

export default function ActivitiesPage() {
  const [activities, setActivities] = useState<Activity[]>([]);
  const [loading, setLoading] = useState(true);
  const [companies, setCompanies] = useState<CompanyOption[]>([]);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [projects, setProjects] = useState<ProjectOption[]>([]);
  const [form, setForm] = useState(emptyForm);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("new") === "1") {
      setShowForm(true);
      setEditingId(null);
      setForm(emptyForm());
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const fetchActivities = useCallback(async () => {
    try {
      setError("");
      const params = new URLSearchParams({ page: String(page), limit: "50" });
      if (debouncedSearch) params.set("search", debouncedSearch);
      if (typeFilter) params.set("type", typeFilter);
      const res = await fetch(`/api/activities?${params}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to load activities");
        return;
      }
      setActivities(data.data || []);
      setTotal(data.pagination?.total || 0);
    } catch (err) {
      setError("Failed to load activities");
      console.error("Failed to fetch activities:", err);
    } finally {
      setLoading(false);
    }
  }, [page, debouncedSearch, typeFilter]);

  useEffect(() => {
    fetchActivities();
  }, [fetchActivities]);

  useEffect(() => {
    fetch("/api/companies?limit=999")
      .then((r) => r.json())
      .then((d) => setCompanies((d.data || []).map((c: CompanyOption) => ({ id: c.id, name: c.name }))))
      .catch(console.error);
  }, []);

  const handleCompanyChange = async (companyId: string) => {
    setForm((prev) => ({ ...prev, companyId, projectId: "" }));
    if (companyId) {
      try {
        const res = await fetch(`/api/projects?companyId=${companyId}&limit=999`);
        const data = await res.json();
        setProjects((data.data || []).map((p: ProjectOption) => ({ id: p.id, projectName: p.projectName })));
      } catch (err) {
        console.error("Failed to fetch projects:", err);
      }
    } else {
      setProjects([]);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");
    setSaving(true);
    try {
      const url = editingId ? `/api/activities/${editingId}` : "/api/activities";
      const method = editingId ? "PUT" : "POST";
      const body = editingId
        ? {
            type: form.type,
            date: form.date,
            time: form.time || null,
            performedBy: form.performedBy,
            contactPerson: form.contactPerson,
            description: form.description,
            result: form.result,
            nextAction: form.nextAction,
            nextFollowUp: form.nextFollowUp || null,
            notes: form.notes,
          }
        : {
            ...form,
            companyId: form.companyId || null,
            projectId: form.projectId || null,
            nextFollowUp: form.nextFollowUp || null,
          };

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const firstField = data.fields ? Object.values(data.fields)[0] : null;
        setFormError(String(firstField || data.error || "Failed to save activity"));
        return;
      }
      toast.success(editingId ? "Activity updated" : "Activity logged");
      setShowForm(false);
      setEditingId(null);
      setForm(emptyForm());
      fetchActivities();
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = (a: Activity) => {
    setFormError("");
    setForm({
      companyId: a.company?.id || "",
      projectId: a.project?.id || "",
      type: a.type,
      date: a.date ? String(a.date).slice(0, 10) : new Date().toISOString().split("T")[0],
      time: a.time || "",
      performedBy: a.performedBy || "",
      contactPerson: a.contactPerson || "",
      description: a.description || "",
      result: a.result || "",
      nextAction: a.nextAction || "",
      nextFollowUp: a.nextFollowUp ? String(a.nextFollowUp).slice(0, 10) : "",
      notes: "",
    });
    setEditingId(a.id);
    setShowForm(true);
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const res = await fetch(`/api/activities/${deleteTarget.id}`, { method: "DELETE" });
    setDeleteTarget(null);
    if (res.ok) {
      toast.success("Activity deleted");
      fetchActivities();
    } else {
      toast.error("Failed to delete activity");
    }
  };

  const hasFilters = Boolean(search || debouncedSearch || typeFilter);

  return (
    <div className="page">
      <PageHeader
        title="Activities"
        subtitle={`${total} activities total`}
        actions={
          <Button
            variant="primary"
            onClick={() => {
              setEditingId(null);
              setForm(emptyForm());
              setFormError("");
              setShowForm(true);
            }}
          >
            <Plus size={14} /> Log Activity
          </Button>
        }
      />

      <ErrorBanner message={error} />

      <Modal open={showForm} title={editingId ? "Edit Activity" : "Log Activity"} onClose={() => { setShowForm(false); setEditingId(null); }}>
        <form onSubmit={handleSubmit}>
          <ErrorBanner message={formError} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="Type" required>
              <select required className="w-full" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
                {TYPES.map((t) => <option key={t}>{t}</option>)}
              </select>
            </FormField>
            {!editingId && (
              <>
                <FormField label="Company">
                  <select className="w-full" value={form.companyId} onChange={(e) => handleCompanyChange(e.target.value)}>
                    <option value="">Select company</option>
                    {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </FormField>
                <FormField label="Project">
                  <select className="w-full" value={form.projectId} onChange={(e) => setForm({ ...form, projectId: e.target.value })}>
                    <option value="">Select project</option>
                    {projects.map((p) => <option key={p.id} value={p.id}>{p.projectName}</option>)}
                  </select>
                </FormField>
              </>
            )}
            <FormField label="Contact Person">
              <input className="w-full" value={form.contactPerson} onChange={(e) => setForm({ ...form, contactPerson: e.target.value })} />
            </FormField>
            <FormField label="Date" required>
              <input type="date" required className="w-full" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
            </FormField>
            <FormField label="Time">
              <input type="time" className="w-full" value={form.time} onChange={(e) => setForm({ ...form, time: e.target.value })} />
            </FormField>
            <FormField label="Description" span={2}>
              <textarea rows={2} className="w-full" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </FormField>
            <FormField label="Result">
              <input className="w-full" value={form.result} onChange={(e) => setForm({ ...form, result: e.target.value })} placeholder="Completed, No Answer, Scheduled..." />
            </FormField>
            <FormField label="Next Action">
              <input className="w-full" value={form.nextAction} onChange={(e) => setForm({ ...form, nextAction: e.target.value })} />
            </FormField>
            <FormField label="Next Follow-Up">
              <input type="date" className="w-full" value={form.nextFollowUp} onChange={(e) => setForm({ ...form, nextFollowUp: e.target.value })} />
            </FormField>
            <FormField label="Performed By">
              <input className="w-full" value={form.performedBy} onChange={(e) => setForm({ ...form, performedBy: e.target.value })} />
            </FormField>
            <FormField label="Notes" span={2}>
              <textarea rows={2} className="w-full" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            </FormField>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => { setShowForm(false); setEditingId(null); }}>Cancel</Button>
            <Button type="submit" variant="primary" busy={saving}>{editingId ? "Update Activity" : "Log Activity"}</Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete activity"
        message={`Delete activity "${deleteTarget?.name}"? This cannot be undone.`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <SearchInput placeholder="Search activities..." value={search} onChange={(v) => { setSearch(v); setPage(1); }} />
        <select value={typeFilter} onChange={(e) => { setTypeFilter(e.target.value); setPage(1); }}>
          <option value="">All Types</option>
          {TYPES.map((t) => <option key={t}>{t}</option>)}
        </select>
      </div>

      <div className="page-scroll">
        {!loading && activities.length === 0 && !hasFilters && !error ? (
          <EmptyState
            message="No activities yet — log your first call, email, or visit."
            action={
              <Button variant="primary" size="sm" onClick={() => setShowForm(true)}>
                <Plus size={14} /> Log Activity
              </Button>
            }
          />
        ) : (
          <Table columns={["Date", "Type", "Company", "Contact", "Description", "Result", "Next Follow-Up", "Actions"]}>
            {activities.map((a) => {
              const Icon = TYPE_ICON[a.type] || ClipboardList;
              const overdue = a.nextFollowUp && new Date(a.nextFollowUp) < new Date();
              return (
                <tr key={a.id} className="text-[12px]">
                  <td className="whitespace-nowrap text-ink-muted">{new Date(a.date).toLocaleDateString("en-PH")}</td>
                  <td>
                    <Badge color={TYPE_BADGE[a.type] || "gray"}>
                      <span className="inline-flex items-center gap-1">
                        <Icon size={11} /> {a.type}
                      </span>
                    </Badge>
                  </td>
                  <td className="font-medium text-ink">
                    {a.company ? (
                      <Link href={`/companies/${a.company.id}`} className="text-brand hover:underline">
                        {a.company.name}
                      </Link>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="text-ink-muted">{a.contactPerson || "—"}</td>
                  <td className="max-w-[260px] truncate text-ink" title={a.description || undefined}>
                    {a.description || "—"}
                  </td>
                  <td className="text-ink-muted">{a.result || "—"}</td>
                  <td className={`whitespace-nowrap ${overdue ? "font-semibold text-danger" : "text-ink-muted"}`}>
                    {a.nextFollowUp ? new Date(a.nextFollowUp).toLocaleDateString("en-PH") : "—"}
                  </td>
                  <td className="whitespace-nowrap">
                    <Button variant="ghost" size="sm" onClick={() => handleEdit(a)}>
                      <Pencil size={12} /> Edit
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-danger"
                      onClick={() => setDeleteTarget({ id: a.id, name: a.description || a.type })}
                    >
                      <Trash2 size={12} /> Delete
                    </Button>
                  </td>
                </tr>
              );
            })}
            {activities.length === 0 && <EmptyRow colSpan={8} message={loading ? "Loading…" : "No activities found"} />}
          </Table>
        )}
      </div>

      {total > 50 && <Pagination page={page} total={total} onPage={setPage} />}
    </div>
  );
}
