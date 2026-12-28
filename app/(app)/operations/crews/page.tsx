"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Plus, RefreshCw, Users } from "lucide-react";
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
  Table,
} from "@/components/ui";

interface CrewRow {
  id: string;
  crewName: string;
  leadTechnician: string;
  membersCount: number;
  taskSummary: string;
  startDate: string;
  endDate: string | null;
  status: string;
  project: { id: string; projectName: string } | null;
}

const fmtDate = (v?: string | null) =>
  v ? new Date(v).toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" }) : "—";

export default function CrewsPage() {
  const caps = useCapabilities();
  const canWrite = caps.has("crm.write");

  const [rows, setRows] = useState<CrewRow[]>([]);
  const [projects, setProjects] = useState<Array<{ id: string; projectName: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    projectId: "",
    crewName: "",
    leadTechnician: "",
    membersCount: "2",
    taskSummary: "",
    startDate: new Date().toISOString().slice(0, 10),
    endDate: "",
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [cRes, pRes] = await Promise.all([
        fetch("/api/operations/crews"),
        fetch("/api/projects?limit=200"),
      ]);
      const cd = await cRes.json().catch(() => ({}));
      if (!cRes.ok) setError(cd.error || "Failed to load crew schedules");
      else setRows(Array.isArray(cd.data) ? cd.data : []);
      if (pRes.ok) {
        const pd = await pRes.json();
        setProjects(Array.isArray(pd.data) ? pd.data : []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/operations/crews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          projectId: form.projectId || null,
          membersCount: Number(form.membersCount) || 2,
          endDate: form.endDate || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || "Failed to schedule crew");
        return;
      }
      toast.success("Installation crew scheduled");
      setOpen(false);
      await load();
    } finally {
      setSaving(false);
    }
  };

  const changeStatus = async (id: string, status: string) => {
    const res = await fetch("/api/operations/crews", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status }),
    });
    if (res.ok) {
      toast.success(`Crew marked ${status}`);
      await load();
    }
  };

  return (
    <div className="page">
      <PageHeader
        title="Crews & Technician Dispatch"
        subtitle="Schedule installation teams, ducting crews, and commissioning engineers across sites"
        actions={
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={load}>
              <RefreshCw size={13} /> Refresh
            </Button>
            {canWrite && (
              <Button variant="primary" size="sm" onClick={() => setOpen(true)}>
                <Plus size={13} /> Schedule Crew
              </Button>
            )}
          </div>
        }
      />

      <ErrorBanner message={error} />

      <div className="page-scroll">
        {loading ? (
          <LoadingState message="Loading crew dispatch…" />
        ) : rows.length === 0 ? (
          <EmptyState message="No crew assignments scheduled yet." />
        ) : (
          <Table columns={["Crew", "Lead & Headcount", "Project & Task", "Schedule Window", "Status"]}>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="font-medium text-ink">
                  <span className="inline-flex items-center gap-1.5">
                    <Users size={13} className="text-brand" /> {r.crewName}
                  </span>
                </td>
                <td className="text-[12px]">
                  <div>{r.leadTechnician}</div>
                  <div className="text-ink-muted">{r.membersCount} technician(s)</div>
                </td>
                <td className="text-[12px]">
                  {r.project && (
                    <Link href={`/projects/${r.project.id}`} className="font-medium text-brand hover:underline">
                      {r.project.projectName}
                    </Link>
                  )}
                  <div className="text-ink-muted">{r.taskSummary}</div>
                </td>
                <td className="whitespace-nowrap text-[12px] text-ink-muted">
                  {fmtDate(r.startDate)} → {fmtDate(r.endDate)}
                </td>
                <td>
                  {canWrite ? (
                    <select className="text-[12px]" value={r.status} onChange={(e) => void changeStatus(r.id, e.target.value)}>
                      <option value="SCHEDULED">SCHEDULED</option>
                      <option value="ON_SITE">ON_SITE</option>
                      <option value="COMPLETED">COMPLETED</option>
                      <option value="CANCELLED">CANCELLED</option>
                    </select>
                  ) : (
                    <Badge color={r.status === "COMPLETED" ? "green" : "blue"}>{r.status}</Badge>
                  )}
                </td>
              </tr>
            ))}
          </Table>
        )}
      </div>

      <Modal open={open} title="Schedule Installation Crew" onClose={() => setOpen(false)}>
        <form onSubmit={handleCreate} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="Crew Name" required>
              <input required className="w-full" placeholder="e.g. VRF Team Alpha" value={form.crewName} onChange={(e) => setForm({ ...form, crewName: e.target.value })} />
            </FormField>
            <FormField label="Lead Technician" required>
              <input required className="w-full" value={form.leadTechnician} onChange={(e) => setForm({ ...form, leadTechnician: e.target.value })} />
            </FormField>
            <FormField label="Project">
              <select className="w-full" value={form.projectId} onChange={(e) => setForm({ ...form, projectId: e.target.value })}>
                <option value="">General / Standby</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>{p.projectName}</option>
                ))}
              </select>
            </FormField>
            <FormField label="Team Headcount">
              <IntegerInput className="w-full" value={form.membersCount} min={1} max={50} onChange={(v) => setForm({ ...form, membersCount: v })} />
            </FormField>
            <FormField label="Start Date" required>
              <input required type="date" className="w-full" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
            </FormField>
            <FormField label="End Date">
              <input type="date" className="w-full" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} />
            </FormField>
            <FormField label="Work Scope / Task Summary" required span={2}>
              <input required className="w-full" placeholder="e.g. Refrigerant piping pressure test Level 3" value={form.taskSummary} onChange={(e) => setForm({ ...form, taskSummary: e.target.value })} />
            </FormField>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary" busy={saving}>Schedule Crew</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
