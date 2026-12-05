"use client";

import { useEffect, useState, useCallback } from "react";
import type { Project, CompanyOption } from "@/lib/types";
import {
  PageHeader,
  ErrorBanner,
  EmptyRow,
  EmptyState,
  Pagination,
  SearchInput,
  Modal,
  ConfirmDialog,
  Badge,
  Button,
} from "@/components/ui";

const STATUSES = ["Quotation", "Approved", "Installation", "Testing", "Commissioning", "Completed", "On Hold", "Cancelled"];
const SUB_STATUSES = ["Not Started", "In Progress", "Completed", "Passed", "Failed", "Deficiencies"];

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
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const [error, setError] = useState("");
  const [form, setForm] = useState({ companyId: "", projectName: "", projectLocation: "", projectType: "", status: "Quotation", startDate: "", targetCompletion: "", installationStatus: "", testingStatus: "", commissioningStatus: "", remarks: "" });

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
      setProjects(data.data || []);
      setTotal(data.pagination?.total || 0);
    } catch (error) {
      setError("Failed to load projects");
      console.error("Failed to fetch projects:", error);
    } finally {
      setLoading(false);
    }
  }, [page, debouncedSearch, statusFilter]);

  useEffect(() => {
    fetchProjects();
    fetch("/api/companies?limit=999")
      .then((r) => r.json())
      .then((d) => setCompanies((d.data || []).map((c: CompanyOption) => ({ id: c.id, name: c.name }))))
      .catch(console.error);
  }, [fetchProjects]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = { ...form, startDate: form.startDate || null, targetCompletion: form.targetCompletion || null };
    const res = await fetch("/api/projects", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (!res.ok) { setError("Failed to save - please try again"); return; }
    setShowForm(false);
    fetchProjects();
  };

  const handleStatusChange = async (id: string, status: string) => {
    const res = await fetch(`/api/projects/${id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status }) });
    if (res.ok) fetchProjects();
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    await fetch(`/api/projects/${deleteTarget.id}`, { method: "DELETE" });
    setDeleteTarget(null);
    fetchProjects();
  };

  return (
    <div className="page">
      <PageHeader
        title="Projects"
        subtitle={`${total} projects total`}
        actions={
          <Button variant="primary" onClick={() => setShowForm(true)}>
            + New Project
          </Button>
        }
      />

      {error && <ErrorBanner message={error} />}

      <Modal open={showForm} title="New Project" onClose={() => setShowForm(false)}>
        <form onSubmit={handleCreate}>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="text-[11px] font-bold block mb-1 text-ink-muted">Company *</label><select required className="w-full border border-line rounded bg-white" value={form.companyId} onChange={(e) => setForm({ ...form, companyId: e.target.value })}>
              <option value="">Select company</option>
              {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select></div>
            <div><label className="text-[11px] font-bold block mb-1 text-ink-muted">Project Name *</label><input required className="w-full border border-line rounded bg-white" value={form.projectName} onChange={(e) => setForm({ ...form, projectName: e.target.value })} /></div>
            <div><label className="text-[11px] font-bold block mb-1 text-ink-muted">Location</label><input className="w-full border border-line rounded bg-white" value={form.projectLocation} onChange={(e) => setForm({ ...form, projectLocation: e.target.value })} /></div>
            <div><label className="text-[11px] font-bold block mb-1 text-ink-muted">Type</label><input className="w-full border border-line rounded bg-white" value={form.projectType} onChange={(e) => setForm({ ...form, projectType: e.target.value })} placeholder="HVAC Installation, Testing..." /></div>
            <div><label className="text-[11px] font-bold block mb-1 text-ink-muted">Status</label><select className="w-full border border-line rounded bg-white" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
              {statuses.map((s) => <option key={s}>{s}</option>)}
            </select></div>
            <div><label className="text-[11px] font-bold block mb-1 text-ink-muted">Start Date</label><input type="date" className="w-full border border-line rounded bg-white" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} /></div>
            <div><label className="text-[11px] font-bold block mb-1 text-ink-muted">Target Completion</label><input type="date" className="w-full border border-line rounded bg-white" value={form.targetCompletion} onChange={(e) => setForm({ ...form, targetCompletion: e.target.value })} /></div>
            <div><label className="text-[11px] font-bold block mb-1 text-ink-muted">Installation Status</label><select className="w-full border border-line rounded bg-white" value={form.installationStatus} onChange={(e) => setForm({ ...form, installationStatus: e.target.value })}>
              <option value="">--</option>
              {SUB_STATUSES.map((s) => <option key={s}>{s}</option>)}
            </select></div>
            <div><label className="text-[11px] font-bold block mb-1 text-ink-muted">Testing Status</label><select className="w-full border border-line rounded bg-white" value={form.testingStatus} onChange={(e) => setForm({ ...form, testingStatus: e.target.value })}>
              <option value="">--</option>
              {SUB_STATUSES.map((s) => <option key={s}>{s}</option>)}
            </select></div>
            <div><label className="text-[11px] font-bold block mb-1 text-ink-muted">Commissioning Status</label><select className="w-full border border-line rounded bg-white" value={form.commissioningStatus} onChange={(e) => setForm({ ...form, commissioningStatus: e.target.value })}>
              <option value="">--</option>
              {SUB_STATUSES.map((s) => <option key={s}>{s}</option>)}
            </select></div>
            <div className="col-span-2"><label className="text-[11px] font-bold block mb-1 text-ink-muted">Remarks</label><textarea rows={2} className="w-full border border-line rounded bg-white" value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} /></div>
          </div>
          <div className="mt-3 flex gap-2">
            <Button type="submit" variant="primary">Create Project</Button>
            <Button variant="secondary" onClick={() => setShowForm(false)}>Cancel</Button>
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

      <div className="mb-3 flex flex-wrap gap-2">
        <SearchInput placeholder="Search projects..." value={search} onChange={(v) => { setSearch(v); setPage(1); }} />
        <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} className="border border-line rounded bg-white text-[12px]">
          <option value="">All Statuses</option>
          {statuses.map((s) => <option key={s}>{s}</option>)}
        </select>
      </div>

      <div className="page-scroll">
        {!loading && projects.length === 0 && !search && !debouncedSearch && !statusFilter && !error ? (
          <EmptyState message="No projects yet — use + New Project to create the first one." />
        ) : (
          <div className="bg-white border border-line overflow-hidden rounded">
            <table className="text-[12px]">
              <thead>
                <tr>
                  <th className="text-ink-muted font-bold text-left pb-2">Company</th>
                  <th className="text-ink-muted font-bold text-left pb-2">Project</th>
                  <th className="text-ink-muted font-bold text-left pb-2">Location</th>
                  <th className="text-ink-muted font-bold text-left pb-2">Status</th>
                  <th className="text-ink-muted font-bold text-left pb-2">Installation</th>
                  <th className="text-ink-muted font-bold text-left pb-2">Testing</th>
                  <th className="text-ink-muted font-bold text-left pb-2">Commissioning</th>
                  <th className="text-ink-muted font-bold text-left pb-2">Actions</th>
                </tr>
              </thead>
              <tbody>
                {projects.map((p) => (
                  <tr key={p.id} className="border-b border-[#ecebea]">
                    <td className="py-2 font-medium text-ink">{p.company.name}</td>
                    <td className="py-2">{p.projectName}</td>
                    <td className="py-2 text-ink-muted">{p.projectLocation || "—"}</td>
                    <td className="py-2">
                      <select value={p.status} onChange={(e) => handleStatusChange(p.id, e.target.value)} className="border border-line rounded bg-white text-[11px] px-1.5 py-0.5">
                        {statuses.map((s) => <option key={s}>{s}</option>)}
                      </select>
                    </td>
                    <td className="py-2 text-ink-muted">{p.installationStatus || "—"}</td>
                    <td className="py-2 text-ink-muted">{p.testingStatus || "—"}</td>
                    <td className="py-2 text-ink-muted">{p.commissioningStatus || "—"}</td>
                    <td className="py-2">
                      <Button variant="ghost" size="sm" onClick={() => setDeleteTarget({ id: p.id, name: p.projectName })}>Delete</Button>
                    </td>
                  </tr>
                ))}
                {projects.length === 0 && <EmptyRow colSpan={8} message={loading ? "Loading…" : "No projects found"} />}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {total > 50 && (
        <Pagination page={page} total={total} onPage={setPage} />
      )}
    </div>
  );
}
