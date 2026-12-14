"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { Project, CompanyOption } from "@/lib/types";
import {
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

const STATUSES = ["Quotation", "Approved", "Installation", "Testing", "Commissioning", "Completed", "On Hold", "Cancelled"];
const SUB_STATUSES = ["Not Started", "In Progress", "Completed", "Passed", "Failed", "Deficiencies"];

const emptyForm = {
  companyId: "",
  projectName: "",
  projectLocation: "",
  projectType: "",
  status: "Quotation",
  startDate: "",
  targetCompletion: "",
  installationStatus: "",
  testingStatus: "",
  commissioningStatus: "",
  remarks: "",
};

export default function ProjectsPage() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [companies, setCompanies] = useState<CompanyOption[]>([]);
  const [statuses, setStatuses] = useState<string[]>(STATUSES);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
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

  useEffect(() => {
    fetch("/api/status-definitions")
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d)) {
          const projectStatuses = d
            .filter((s: { type: string }) => s.type === "project")
            .map((s: { name: string }) => s.name);
          if (projectStatuses.length > 0) setStatuses(projectStatuses);
        }
      })
      .catch(() => {});
  }, []);

  const fetchProjects = useCallback(async () => {
    try {
      setError("");
      const params = new URLSearchParams({ page: String(page), limit: "50" });
      if (debouncedSearch) params.set("search", debouncedSearch);
      if (statusFilter) params.set("status", statusFilter);
      const res = await fetch(`/api/projects?${params}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to load projects");
        return;
      }
      setProjects(data.data || []);
      setTotal(data.pagination?.total || 0);
    } catch (err) {
      setError("Failed to load projects");
      console.error("Failed to fetch projects:", err);
    } finally {
      setLoading(false);
    }
  }, [page, debouncedSearch, statusFilter]);

  useEffect(() => {
    fetchProjects();
  }, [fetchProjects]);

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
      const url = editingId ? `/api/projects/${editingId}` : "/api/projects";
      const method = editingId ? "PUT" : "POST";
      const body = {
        ...(editingId ? {} : { companyId: form.companyId }),
        ...(editingId && editingVersion !== undefined ? { version: editingVersion } : {}),
        projectName: form.projectName,
        projectLocation: form.projectLocation,
        projectType: form.projectType,
        status: form.status,
        startDate: form.startDate || null,
        targetCompletion: form.targetCompletion || null,
        installationStatus: form.installationStatus || null,
        testingStatus: form.testingStatus || null,
        commissioningStatus: form.commissioningStatus || null,
        remarks: form.remarks,
      };
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 409 && data.code === "CONFLICT") {
          setFormError(data.error || "This project was modified by another user. Refreshing list...");
          fetchProjects();
        } else {
          const firstField = data.fields ? Object.values(data.fields)[0] : null;
          setFormError(String(firstField || data.error || "Failed to save project"));
        }
        return;
      }
      toast.success(editingId ? "Project updated" : "Project created");
      setShowForm(false);
      setEditingId(null);
      setEditingVersion(undefined);
      setForm(emptyForm);
      fetchProjects();
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = (p: Project) => {
    setFormError("");
    setForm({
      companyId: p.company.id,
      projectName: p.projectName,
      projectLocation: p.projectLocation || "",
      projectType: p.projectType || "",
      status: p.status,
      startDate: p.startDate ? String(p.startDate).slice(0, 10) : "",
      targetCompletion: p.targetCompletion ? String(p.targetCompletion).slice(0, 10) : "",
      installationStatus: p.installationStatus || "",
      testingStatus: p.testingStatus || "",
      commissioningStatus: p.commissioningStatus || "",
      remarks: p.remarks || "",
    });
    setEditingId(p.id);
    setEditingVersion(p.version);
    setShowForm(true);
  };

  const handleStatusChange = async (id: string, status: string) => {
    const current = projects.find((p) => p.id === id);
    const res = await fetch(`/api/projects/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        status,
        ...(current?.version !== undefined ? { version: current.version } : {}),
      }),
    });
    if (res.ok) {
      toast.success(`Project status updated to ${status}`);
      fetchProjects();
    } else {
      const data = await res.json().catch(() => ({}));
      toast.error(data.error || "Failed to update status");
      if (res.status === 409) fetchProjects();
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const res = await fetch(`/api/projects/${deleteTarget.id}`, { method: "DELETE" });
    setDeleteTarget(null);
    if (res.ok) {
      toast.success("Project deleted");
      fetchProjects();
    } else {
      toast.error("Failed to delete project");
    }
  };

  const hasFilters = Boolean(search || debouncedSearch || statusFilter);

  return (
    <div className="page">
      <PageHeader
        title="Projects"
        subtitle={`${total} projects total`}
        actions={
          <Button
            variant="primary"
            onClick={() => {
              setEditingId(null);
              setForm(emptyForm);
              setFormError("");
              setShowForm(true);
            }}
          >
            <Plus size={14} /> New Project
          </Button>
        }
      />

      <ErrorBanner message={error} />

      <Modal open={showForm} title={editingId ? "Edit Project" : "New Project"} onClose={() => { setShowForm(false); setEditingId(null); }}>
        <form onSubmit={handleSubmit}>
          <ErrorBanner message={formError} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="Company" required>
              <select
                required
                disabled={Boolean(editingId)}
                className={`w-full ${editingId ? "bg-shell text-ink-muted" : ""}`}
                value={form.companyId}
                onChange={(e) => setForm({ ...form, companyId: e.target.value })}
              >
                <option value="">Select company</option>
                {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </FormField>
            <FormField label="Project Name" required>
              <input required className="w-full" value={form.projectName} onChange={(e) => setForm({ ...form, projectName: e.target.value })} />
            </FormField>
            <FormField label="Location">
              <input className="w-full" value={form.projectLocation} onChange={(e) => setForm({ ...form, projectLocation: e.target.value })} />
            </FormField>
            <FormField label="Type">
              <input className="w-full" value={form.projectType} onChange={(e) => setForm({ ...form, projectType: e.target.value })} placeholder="HVAC Installation, Testing..." />
            </FormField>
            <FormField label="Status">
              <select className="w-full" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                {statuses.map((s) => <option key={s}>{s}</option>)}
              </select>
            </FormField>
            <FormField label="Start Date">
              <input type="date" className="w-full" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
            </FormField>
            <FormField label="Target Completion">
              <input type="date" className="w-full" value={form.targetCompletion} onChange={(e) => setForm({ ...form, targetCompletion: e.target.value })} />
            </FormField>
            <FormField label="Installation Status">
              <select className="w-full" value={form.installationStatus} onChange={(e) => setForm({ ...form, installationStatus: e.target.value })}>
                <option value="">—</option>
                {SUB_STATUSES.map((s) => <option key={s}>{s}</option>)}
              </select>
            </FormField>
            <FormField label="Testing Status">
              <select className="w-full" value={form.testingStatus} onChange={(e) => setForm({ ...form, testingStatus: e.target.value })}>
                <option value="">—</option>
                {SUB_STATUSES.map((s) => <option key={s}>{s}</option>)}
              </select>
            </FormField>
            <FormField label="Commissioning Status">
              <select className="w-full" value={form.commissioningStatus} onChange={(e) => setForm({ ...form, commissioningStatus: e.target.value })}>
                <option value="">—</option>
                {SUB_STATUSES.map((s) => <option key={s}>{s}</option>)}
              </select>
            </FormField>
            <FormField label="Remarks" span={2}>
              <textarea rows={2} className="w-full" value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} />
            </FormField>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => { setShowForm(false); setEditingId(null); }}>Cancel</Button>
            <Button type="submit" variant="primary" busy={saving}>{editingId ? "Update Project" : "Create Project"}</Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete project"
        message={`Delete "${deleteTarget?.name}"? This cannot be undone.`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <SearchInput placeholder="Search projects..." value={search} onChange={(v) => { setSearch(v); setPage(1); }} />
        <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}>
          <option value="">All Statuses</option>
          {statuses.map((s) => <option key={s}>{s}</option>)}
        </select>
      </div>

      <div className="page-scroll">
        {!loading && projects.length === 0 && !hasFilters && !error ? (
          <EmptyState
            message="No projects yet — create your first project."
            action={
              <Button variant="primary" size="sm" onClick={() => setShowForm(true)}>
                <Plus size={14} /> New Project
              </Button>
            }
          />
        ) : (
          <Table columns={["Company", "Project", "Location", "Status", "Installation", "Testing", "Commissioning", "Actions"]}>
            {projects.map((p) => (
              <tr key={p.id} className="text-[12px]">
                <td className="font-medium text-ink">
                  <Link href={`/companies/${p.company.id}`} className="text-brand hover:underline">
                    {p.company.name}
                  </Link>
                </td>
                <td className="font-medium text-ink">{p.projectName}</td>
                <td className="text-ink-muted">{p.projectLocation || "—"}</td>
                <td>
                  <select
                    aria-label="Project status"
                    value={p.status}
                    onChange={(e) => handleStatusChange(p.id, e.target.value)}
                    className="min-h-0 px-1.5 py-0.5 text-[11px]"
                  >
                    {statuses.map((s) => <option key={s}>{s}</option>)}
                  </select>
                </td>
                <td className="text-ink-muted">{p.installationStatus || "—"}</td>
                <td className="text-ink-muted">{p.testingStatus || "—"}</td>
                <td className="text-ink-muted">{p.commissioningStatus || "—"}</td>
                <td className="whitespace-nowrap">
                  <Button variant="ghost" size="sm" onClick={() => handleEdit(p)}>
                    <Pencil size={12} /> Edit
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-danger"
                    onClick={() => setDeleteTarget({ id: p.id, name: p.projectName })}
                  >
                    <Trash2 size={12} /> Delete
                  </Button>
                </td>
              </tr>
            ))}
            {projects.length === 0 && <EmptyRow colSpan={8} message={loading ? "Loading…" : "No projects found"} />}
          </Table>
        )}
      </div>

      {total > 50 && <Pagination page={page} total={total} onPage={setPage} />}
    </div>
  );
}
