"use client";

import { useEffect, useState, useCallback } from "react";
import type { Activity, CompanyOption, ProjectOption } from "@/lib/types";
import { PageHeader, EmptyRow, EmptyState, Pagination, SearchInput, Modal, ConfirmDialog, Badge, Button } from "@/components/ui";

const TYPES = ["Phone Call", "Email", "SMS", "Meeting", "Site Visit", "Site Inspection", "Follow-Up", "Quotation Sent", "Quotation Follow-Up", "Accreditation Follow-Up", "Data Gathering", "Other"];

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
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const [error, setError] = useState("");
  const [projects, setProjects] = useState<ProjectOption[]>([]);
  const [form, setForm] = useState({ companyId: "", projectId: "", type: "Phone Call", date: new Date().toISOString().split("T")[0], time: "", performedBy: "", contactPerson: "", description: "", result: "", nextAction: "", nextFollowUp: "", notes: "" });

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
      setActivities(data.data || []);
      setTotal(data.pagination?.total || 0);
    } catch (error) {
      setError("Failed to load activities");
      console.error("Failed to fetch activities:", error);
    } finally {
      setLoading(false);
    }
  }, [page, debouncedSearch, typeFilter]);

  useEffect(() => {
    fetchActivities();
    fetch("/api/companies?limit=999")
      .then((r) => r.json())
      .then((d) => setCompanies((d.data || []).map((c: CompanyOption) => ({ id: c.id, name: c.name }))))
      .catch(console.error);
  }, [fetchActivities]);

  const handleCompanyChange = async (companyId: string) => {
    setForm({ ...form, companyId, projectId: "" });
    if (companyId) {
      try {
        const res = await fetch(`/api/projects?companyId=${companyId}&limit=999`);
        const data = await res.json();
        setProjects((data.data || []).map((p: ProjectOption) => ({ id: p.id, projectName: p.projectName })));
      } catch (error) {
        console.error("Failed to fetch projects:", error);
      }
    } else {
      setProjects([]);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = { ...form, nextFollowUp: form.nextFollowUp || null };
    const res = await fetch("/api/activities", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (!res.ok) { setError("Failed to save - please try again"); return; }
    setShowForm(false);
    fetchActivities();
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    await fetch(`/api/activities/${deleteTarget.id}`, { method: "DELETE" });
    setDeleteTarget(null);
    fetchActivities();
  };

  const getTypeIcon = (type: string) => {
    const icons: Record<string, string> = { "Phone Call": "📞", "Email": "📧", "SMS": "💬", "Meeting": "🤝", "Site Visit": "🏢", "Site Inspection": "🔍", "Follow-Up": "🔄", "Quotation Sent": "📄", "Quotation Follow-Up": "📋", "Accreditation Follow-Up": "📋", "Data Gathering": "📋", "Other": "📋" };
    return icons[type] || "📋";
  };

  return (
    <div className="page">
      <PageHeader
        title="Activities"
        subtitle={`${total} activities total`}
        actions={
          <Button variant="primary" onClick={() => setShowForm(true)}>
            + Log Activity
          </Button>
        }
      />

      {error && <div className="mb-3 bg-[#fdecec] border border-[#fdecec] text-[#970312] px-3 py-2 text-[12px] rounded">{error}</div>}

      <Modal open={showForm} title="Log Activity" onClose={() => setShowForm(false)}>
        <form onSubmit={handleCreate}>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="text-[11px] font-bold block mb-1 text-ink-muted">Type *</label><select required className="w-full border border-line rounded bg-white" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>{TYPES.map((t) => <option key={t}>{t}</option>)}</select></div>
            <div><label className="text-[11px] font-bold block mb-1 text-ink-muted">Company</label><select className="w-full border border-line rounded bg-white" value={form.companyId} onChange={(e) => handleCompanyChange(e.target.value)}><option value="">Select company</option>{companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
            <div><label className="text-[11px] font-bold block mb-1 text-ink-muted">Project</label><select className="w-full border border-line rounded bg-white" value={form.projectId} onChange={(e) => setForm({ ...form, projectId: e.target.value })}><option value="">Select project</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.projectName}</option>)}</select></div>
            <div><label className="text-[11px] font-bold block mb-1 text-ink-muted">Contact Person</label><input className="w-full border border-line rounded bg-white" value={form.contactPerson} onChange={(e) => setForm({ ...form, contactPerson: e.target.value })} /></div>
            <div><label className="text-[11px] font-bold block mb-1 text-ink-muted">Date *</label><input type="date" required className="w-full border border-line rounded bg-white" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></div>
            <div><label className="text-[11px] font-bold block mb-1 text-ink-muted">Time</label><input type="time" className="w-full border border-line rounded bg-white" value={form.time} onChange={(e) => setForm({ ...form, time: e.target.value })} /></div>
            <div className="col-span-2"><label className="text-[11px] font-bold block mb-1 text-ink-muted">Description</label><textarea rows={2} className="w-full border border-line rounded bg-white" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
            <div><label className="text-[11px] font-bold block mb-1 text-ink-muted">Result</label><input className="w-full border border-line rounded bg-white" value={form.result} onChange={(e) => setForm({ ...form, result: e.target.value })} placeholder="Completed, No Answer, Scheduled..." /></div>
            <div><label className="text-[11px] font-bold block mb-1 text-ink-muted">Next Action</label><input className="w-full border border-line rounded bg-white" value={form.nextAction} onChange={(e) => setForm({ ...form, nextAction: e.target.value })} /></div>
            <div><label className="text-[11px] font-bold block mb-1 text-ink-muted">Next Follow-Up</label><input type="date" className="w-full border border-line rounded bg-white" value={form.nextFollowUp} onChange={(e) => setForm({ ...form, nextFollowUp: e.target.value })} /></div>
            <div><label className="text-[11px] font-bold block mb-1 text-ink-muted">Performed By</label><input className="w-full border border-line rounded bg-white" value={form.performedBy} onChange={(e) => setForm({ ...form, performedBy: e.target.value })} /></div>
            <div className="col-span-2"><label className="text-[11px] font-bold block mb-1 text-ink-muted">Notes</label><textarea rows={2} className="w-full border border-line rounded bg-white" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
          </div>
          <div className="mt-3 flex gap-2">
            <Button type="submit" variant="primary">Log Activity</Button>
            <Button variant="secondary" onClick={() => setShowForm(false)}>Cancel</Button>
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

      <div className="mb-3 flex flex-wrap gap-2">
        <SearchInput placeholder="Search activities..." value={search} onChange={setSearch} />
        <select className="border border-line rounded bg-white text-[12px]" value={typeFilter} onChange={(e) => { setTypeFilter(e.target.value); setPage(1); }}>
          <option value="">All Types</option>
          {TYPES.map((t) => <option key={t}>{t}</option>)}
        </select>
      </div>

      <div className="page-scroll">
        {!loading && activities.length === 0 && !search && !debouncedSearch && !typeFilter && !error ? (
          <EmptyState message="No activities yet — use + Log Activity to record the first one." />
        ) : (
          <div className="bg-white border border-line overflow-hidden rounded">
            <table className="text-[12px]">
              <thead>
                <tr>
                  <th className="text-ink-muted font-bold text-left pb-2 px-2">Date</th>
                  <th className="text-ink-muted font-bold text-left pb-2 px-2">Type</th>
                  <th className="text-ink-muted font-bold text-left pb-2 px-2">Company</th>
                  <th className="text-ink-muted font-bold text-left pb-2 px-2">Contact</th>
                  <th className="text-ink-muted font-bold text-left pb-2 px-2">Description</th>
                  <th className="text-ink-muted font-bold text-left pb-2 px-2">Result</th>
                  <th className="text-ink-muted font-bold text-left pb-2 px-2">Next Follow-Up</th>
                  <th className="text-ink-muted font-bold text-left pb-2 px-2">Actions</th>
                </tr>
              </thead>
              <tbody>
                {activities.map((a) => (
                  <tr key={a.id} className="border-b border-[#ecebea]">
                    <td className="py-2 whitespace-nowrap text-ink-muted">{new Date(a.date).toLocaleDateString("en-PH")}</td>
                    <td className="py-2"><Badge color={TYPE_BADGE[a.type] || "gray"}>{getTypeIcon(a.type)} {a.type}</Badge></td>
                    <td className="py-2 font-medium text-ink">{a.company?.name || "—"}</td>
                    <td className="py-2 text-ink-muted">{a.contactPerson || "—"}</td>
                    <td className="py-2 text-ink">{a.description || "—"}</td>
                    <td className="py-2 text-ink-muted">{a.result || "—"}</td>
                    <td className="py-2 whitespace-nowrap text-ink-muted">{a.nextFollowUp ? new Date(a.nextFollowUp).toLocaleDateString("en-PH") : "—"}</td>
                    <td className="py-2">
                      <Button variant="ghost" size="sm" onClick={() => setDeleteTarget({ id: a.id, name: a.description || a.type })}>Delete</Button>
                    </td>
                  </tr>
                ))}
                {activities.length === 0 && <EmptyRow colSpan={8} message={loading ? "Loading…" : "No activities found"} />}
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
