"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CalendarClock, Plus, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useCapabilities } from "@/components/shell/capabilities-context";
import {
  Badge,
  Button,
  EmptyState,
  ErrorBanner,
  FormField,
  IntegerInput,
  LoadingState,
  Modal,
  PageHeader,
} from "@/components/ui";

interface TaskRow {
  id: string;
  phase: string;
  title: string;
  startDate: string | null;
  dueDate: string | null;
  progressPct: number;
  status: string;
  project: { id: string; projectName: string; status: string };
  assignee: { id: string; name: string } | null;
}

const PHASES = [
  "Mobilization",
  "Procurement",
  "Ducting & Piping",
  "Equipment Setting",
  "Electrical & Controls",
  "Testing & Commissioning",
  "Turnover",
];

const fmtDate = (v?: string | null) =>
  v ? new Date(v).toLocaleDateString("en-PH", { month: "short", day: "numeric" }) : "—";

export default function ProjectSchedulePage() {
  const caps = useCapabilities();
  const canWrite = caps.has("crm.write");

  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [projects, setProjects] = useState<Array<{ id: string; projectName: string }>>([]);
  const [users, setUsers] = useState<Array<{ id: string; name: string }>>([]);
  const [projectFilter, setProjectFilter] = useState("");
  const [queryReady, setQueryReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    projectId: "",
    phase: "Mobilization",
    title: "",
    startDate: "",
    dueDate: "",
    progressPct: "0",
    assigneeId: "",
  });

  const load = useCallback(async () => {
    if (!queryReady) return;
    setLoading(true);
    setError("");
    try {
      const qs = projectFilter ? `?projectId=${encodeURIComponent(projectFilter)}` : "";
      const [tRes, pRes, uRes] = await Promise.all([
        fetch(`/api/projects/tasks${qs}`),
        fetch("/api/projects?limit=200"),
        fetch("/api/users/assignable"),
      ]);
      const td = await tRes.json().catch(() => ({}));
      if (!tRes.ok) setError(td.error || "Failed to load delivery schedule");
      else setTasks(Array.isArray(td.data) ? td.data : []);
      if (pRes.ok) {
        const pd = await pRes.json();
        setProjects(Array.isArray(pd.data) ? pd.data : []);
      }
      if (uRes.ok) {
        const ud = await uRes.json();
        setUsers(Array.isArray(ud.data) ? ud.data : []);
      }
    } finally {
      setLoading(false);
    }
  }, [queryReady, projectFilter]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const pid = params.get("projectId") || "";
    const isNew = params.get("new") === "1";
    if (pid) {
      setProjectFilter(pid);
      setForm((prev) => ({ ...prev, projectId: pid }));
    }
    if (isNew) {
      setOpen(true);
      params.delete("new");
      const qs = params.toString();
      window.history.replaceState({}, "", `${window.location.pathname}${qs ? `?${qs}` : ""}`);
    }
    setQueryReady(true);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/projects/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: form.projectId,
          phase: form.phase,
          title: form.title,
          startDate: form.startDate || null,
          dueDate: form.dueDate || null,
          progressPct: Number(form.progressPct) || 0,
          assigneeId: form.assigneeId || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || "Failed to add schedule milestone");
        return;
      }
      toast.success("Delivery milestone added");
      setOpen(false);
      await load();
    } finally {
      setSaving(false);
    }
  };

  const updateProgress = async (t: TaskRow, status: string, progressPct: number) => {
    const res = await fetch("/api/projects/tasks", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: t.id, status, progressPct }),
    });
    if (res.ok) {
      toast.success("Milestone updated");
      await load();
    }
  };

  const removeTask = async (id: string) => {
    const res = await fetch(`/api/projects/tasks?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (res.ok) {
      toast.success("Milestone removed");
      await load();
    }
  };

  return (
    <div className="page">
      <PageHeader
        title="Project Delivery Schedule & WBS"
        subtitle="Track HVAC installation phases, progress percentages, and turnover readiness"
        actions={
          <div className="flex items-center gap-2">
            <select className="text-[12px]" value={projectFilter} onChange={(e) => setProjectFilter(e.target.value)}>
              <option value="">All Projects</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>{p.projectName}</option>
              ))}
            </select>
            <Button variant="secondary" size="sm" onClick={load}>
              <RefreshCw size={13} /> Refresh
            </Button>
            {canWrite && projects.length > 0 && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  setForm({ ...form, projectId: projectFilter || projects[0].id });
                  setOpen(true);
                }}
              >
                <Plus size={13} /> Add Milestone Task
              </Button>
            )}
          </div>
        }
      />

      <ErrorBanner message={error} />

      <div className="page-scroll">
        {loading ? (
          <LoadingState message="Loading project schedules…" />
        ) : tasks.length === 0 ? (
          <EmptyState message="No delivery schedule tasks created yet." />
        ) : (
          <div className="space-y-2.5">
            {tasks.map((t) => (
              <div key={t.id} className="rounded-lg border border-line bg-white p-3.5 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <Badge color="blue">{t.phase}</Badge>
                      <span className="font-semibold text-ink">{t.title}</span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-3 text-[12px] text-ink-muted">
                      <Link href={`/projects/${t.project.id}`} className="font-medium text-brand hover:underline">
                        {t.project.projectName}
                      </Link>
                      <span className="inline-flex items-center gap-1">
                        <CalendarClock size={12} /> {fmtDate(t.startDate)} → {fmtDate(t.dueDate)}
                      </span>
                      {t.assignee && <span>Owner: {t.assignee.name}</span>}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="w-32">
                      <div className="mb-1 flex justify-between text-[11px] font-medium">
                        <span>Progress</span>
                        <span>{t.progressPct}%</span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-shell">
                        <div
                          className="h-full bg-brand transition-all"
                          style={{ width: `${Math.min(100, Math.max(0, t.progressPct))}%` }}
                        />
                      </div>
                    </div>
                    {canWrite && (
                      <>
                        <select
                          className="text-[12px]"
                          value={t.status}
                          onChange={(e) => {
                            const st = e.target.value;
                            void updateProgress(t, st, st === "COMPLETED" ? 100 : st === "IN_PROGRESS" ? Math.max(25, t.progressPct) : t.progressPct);
                          }}
                        >
                          <option value="NOT_STARTED">NOT_STARTED</option>
                          <option value="IN_PROGRESS">IN_PROGRESS</option>
                          <option value="BLOCKED">BLOCKED</option>
                          <option value="COMPLETED">COMPLETED</option>
                        </select>
                        <Button variant="ghost" size="sm" className="text-danger" onClick={() => void removeTask(t.id)}>
                          <Trash2 size={12} />
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <Modal open={open} title="Add Project WBS / Schedule Task" onClose={() => setOpen(false)}>
        <form onSubmit={handleCreate} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="Project" required span={2}>
              <select required className="w-full" value={form.projectId} onChange={(e) => setForm({ ...form, projectId: e.target.value })}>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>{p.projectName}</option>
                ))}
              </select>
            </FormField>
            <FormField label="Delivery Phase">
              <select className="w-full" value={form.phase} onChange={(e) => setForm({ ...form, phase: e.target.value })}>
                {PHASES.map((ph) => <option key={ph} value={ph}>{ph}</option>)}
              </select>
            </FormField>
            <FormField label="Owner">
              <select className="w-full" value={form.assigneeId} onChange={(e) => setForm({ ...form, assigneeId: e.target.value })}>
                <option value="">Unassigned</option>
                {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              </select>
            </FormField>
            <FormField label="Task / Deliverable" required span={2}>
              <input required className="w-full" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Complete Chiller Rigging & Anchoring" />
            </FormField>
            <FormField label="Start Date">
              <input type="date" className="w-full" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
            </FormField>
            <FormField label="Target Completion">
              <input type="date" className="w-full" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} />
            </FormField>
            <FormField label="Initial Progress (%)">
              <IntegerInput className="w-full" value={form.progressPct} min={0} max={100} onChange={(v) => setForm({ ...form, progressPct: v })} />
            </FormField>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary" busy={saving}>Add Task</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
