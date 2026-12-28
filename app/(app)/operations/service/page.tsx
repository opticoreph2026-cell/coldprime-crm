"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Plus, RefreshCw, Wrench } from "lucide-react";
import { toast } from "sonner";
import { useCapabilities } from "@/components/shell/capabilities-context";
import {
  Badge,
  Button,
  EmptyState,
  ErrorBanner,
  FormField,
  LoadingState,
  Modal,
  PageHeader,
  Table,
} from "@/components/ui";

interface TicketRow {
  id: string;
  ticketNumber: string;
  title: string;
  category: string;
  priority: string;
  status: string;
  assignedTo: string | null;
  reportedAt: string;
  resolvedAt: string | null;
  company: { id: string; name: string };
  project: { id: string; projectName: string } | null;
}

export default function ServiceTicketsPage() {
  const caps = useCapabilities();
  const canWrite = caps.has("crm.write");

  const [rows, setRows] = useState<TicketRow[]>([]);
  const [companies, setCompanies] = useState<Array<{ id: string; name: string }>>([]);
  const [projects, setProjects] = useState<Array<{ id: string; projectName: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    companyId: "",
    projectId: "",
    title: "",
    category: "PMS",
    priority: "Normal",
    assignedTo: "",
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [tRes, cRes, pRes] = await Promise.all([
        fetch("/api/operations/service-tickets"),
        fetch("/api/companies?limit=200"),
        fetch("/api/projects?limit=200"),
      ]);
      const td = await tRes.json().catch(() => ({}));
      if (!tRes.ok) setError(td.error || "Failed to load service tickets");
      else setRows(Array.isArray(td.data) ? td.data : []);
      if (cRes.ok) {
        const cd = await cRes.json();
        setCompanies((cd.data || []).map((x: { id: string; name: string }) => ({ id: x.id, name: x.name })));
      }
      if (pRes.ok) {
        const pd = await pRes.json();
        setProjects(Array.isArray(pd.data) ? pd.data : []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("new") === "1") setOpen(true);
    void load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/operations/service-tickets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, projectId: form.projectId || null }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || "Failed to log service ticket");
        return;
      }
      toast.success(`Ticket ${data.ticketNumber} created`);
      setOpen(false);
      await load();
    } finally {
      setSaving(false);
    }
  };

  const changeStatus = async (id: string, status: string) => {
    const res = await fetch("/api/operations/service-tickets", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status }),
    });
    if (res.ok) {
      toast.success(`Ticket status updated to ${status}`);
      await load();
    }
  };

  return (
    <div className="page">
      <PageHeader
        title="Service & Warranty Tickets"
        subtitle="Track Preventive Maintenance (PMS), warranty callbacks, and emergency field repairs"
        actions={
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={load}>
              <RefreshCw size={13} /> Refresh
            </Button>
            {canWrite && (
              <Button variant="primary" size="sm" onClick={() => setOpen(true)}>
                <Plus size={13} /> Log Service Ticket
              </Button>
            )}
          </div>
        }
      />

      <ErrorBanner message={error} />

      <div className="page-scroll">
        {loading ? (
          <LoadingState message="Loading service tickets…" />
        ) : rows.length === 0 ? (
          <EmptyState message="No service or warranty tickets logged yet." />
        ) : (
          <Table columns={["Ticket #", "Issue & Account", "Category", "Priority", "Technician", "Status"]}>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="font-mono text-[12px] font-semibold text-ink">{r.ticketNumber}</td>
                <td>
                  <div className="font-medium text-ink">
                    <Wrench size={12} className="mr-1 inline text-brand" /> {r.title}
                  </div>
                  <Link href={`/companies/${r.company.id}`} className="text-[11px] text-brand hover:underline">
                    {r.company.name}
                  </Link>
                  {r.project && <span className="text-[11px] text-ink-muted"> · {r.project.projectName}</span>}
                </td>
                <td className="text-[12px]">{r.category}</td>
                <td>
                  <Badge color={r.priority === "Urgent" || r.priority === "High" ? "red" : "blue"}>
                    {r.priority}
                  </Badge>
                </td>
                <td className="text-[12px] text-ink-muted">{r.assignedTo || "Unassigned"}</td>
                <td>
                  {canWrite ? (
                    <select className="text-[12px]" value={r.status} onChange={(e) => void changeStatus(r.id, e.target.value)}>
                      <option value="OPEN">OPEN</option>
                      <option value="DISPATCHED">DISPATCHED</option>
                      <option value="IN_PROGRESS">IN_PROGRESS</option>
                      <option value="RESOLVED">RESOLVED</option>
                      <option value="CLOSED">CLOSED</option>
                    </select>
                  ) : (
                    <Badge color={r.status === "RESOLVED" || r.status === "CLOSED" ? "green" : "yellow"}>{r.status}</Badge>
                  )}
                </td>
              </tr>
            ))}
          </Table>
        )}
      </div>

      <Modal open={open} title="Log After-Sales / Warranty Ticket" onClose={() => setOpen(false)}>
        <form onSubmit={handleCreate} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="Client Account" required span={2}>
              <select required className="w-full" value={form.companyId} onChange={(e) => setForm({ ...form, companyId: e.target.value })}>
                <option value="">Select account…</option>
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </FormField>
            <FormField label="Related Project">
              <select className="w-full" value={form.projectId} onChange={(e) => setForm({ ...form, projectId: e.target.value })}>
                <option value="">None</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>{p.projectName}</option>
                ))}
              </select>
            </FormField>
            <FormField label="Category">
              <select className="w-full" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                <option value="PMS">Preventive Maintenance (PMS)</option>
                <option value="WARRANTY">Warranty Claim</option>
                <option value="EMERGENCY_REPAIR">Emergency Repair</option>
                <option value="COMMISSIONING_CALLBACK">Commissioning Callback</option>
              </select>
            </FormField>
            <FormField label="Issue Summary" required span={2}>
              <input required className="w-full" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Chiller #2 low refrigerant alarm" />
            </FormField>
            <FormField label="Priority">
              <select className="w-full" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
                <option value="Low">Low</option>
                <option value="Normal">Normal</option>
                <option value="High">High</option>
                <option value="Urgent">Urgent</option>
              </select>
            </FormField>
            <FormField label="Assigned Technician / Team">
              <input className="w-full" value={form.assignedTo} onChange={(e) => setForm({ ...form, assignedTo: e.target.value })} />
            </FormField>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary" busy={saving}>Create Ticket</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
