"use client";

import { useCallback, useEffect, useState } from "react";
import { Plus, RefreshCw, Trash2 } from "lucide-react";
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

interface RuleRow {
  id: string;
  name: string;
  entity: string;
  triggerEvent: string;
  actionType: string;
  isActive: boolean;
  lastTriggeredAt: string | null;
}

export default function AutomationsPage() {
  const caps = useCapabilities();
  const canManage = caps.has("statuses.manage");

  const [rows, setRows] = useState<RuleRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: "",
    entity: "opportunity",
    triggerEvent: "STATUS_CHANGE",
    actionType: "NOTIFY_MANAGERS",
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/workflows");
      const d = await res.json().catch(() => ({}));
      if (!res.ok) setError(d.error || "Failed to load workflow rules");
      else setRows(Array.isArray(d.data) ? d.data : []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (canManage) void load();
    else setLoading(false);
  }, [canManage, load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/workflows", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || "Failed to create rule");
        return;
      }
      toast.success("Workflow rule added");
      setOpen(false);
      setForm({ name: "", entity: "opportunity", triggerEvent: "STATUS_CHANGE", actionType: "NOTIFY_MANAGERS" });
      await load();
    } finally {
      setSaving(false);
    }
  };

  const toggleRule = async (r: RuleRow) => {
    const res = await fetch("/api/workflows", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: r.id, isActive: !r.isActive }),
    });
    if (res.ok) {
      toast.success(r.isActive ? "Rule paused" : "Rule activated");
      await load();
    }
  };

  const deleteRule = async (id: string) => {
    const res = await fetch(`/api/workflows?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (res.ok) {
      toast.success("Rule deleted");
      await load();
    }
  };

  if (!canManage) {
    return (
      <div className="page">
        <PageHeader title="Workflow Automations" subtitle="Event-driven notification and task rules" />
        <ErrorBanner message="Only Branch or Head Administrators can configure workflow rules." />
      </div>
    );
  }

  return (
    <div className="page">
      <PageHeader
        title="Workflow Automations"
        subtitle="Configure automated event triggers, escalation alerts, and follow-up actions across CRM objects"
        actions={
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={load}>
              <RefreshCw size={13} /> Refresh
            </Button>
            <Button variant="primary" size="sm" onClick={() => setOpen(true)}>
              <Plus size={13} /> New Rule
            </Button>
          </div>
        }
      />

      <ErrorBanner message={error} />

      <div className="page-scroll">
        {loading ? (
          <LoadingState message="Loading workflow rules…" />
        ) : rows.length === 0 ? (
          <EmptyState message="No custom workflow rules yet. Built-in lifecycle automations (Won/Lost/Accreditation) remain active." />
        ) : (
          <Table columns={["Rule Name", "Object", "Trigger", "Action", "State", "Actions"]}>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="font-medium text-ink">{r.name}</td>
                <td className="uppercase text-[11.5px] font-semibold text-ink-muted">{r.entity}</td>
                <td className="text-[12px]">{r.triggerEvent.replace(/_/g, " ")}</td>
                <td className="text-[12px]">{r.actionType.replace(/_/g, " ")}</td>
                <td>
                  <Badge color={r.isActive ? "green" : "gray"}>{r.isActive ? "Active" : "Paused"}</Badge>
                </td>
                <td className="whitespace-nowrap">
                  <Button variant="ghost" size="sm" onClick={() => void toggleRule(r)}>
                    {r.isActive ? "Pause" : "Activate"}
                  </Button>
                  <Button variant="ghost" size="sm" className="text-danger" onClick={() => void deleteRule(r.id)}>
                    <Trash2 size={12} />
                  </Button>
                </td>
              </tr>
            ))}
          </Table>
        )}
      </div>

      <Modal open={open} title="New Workflow Automation Rule" onClose={() => setOpen(false)}>
        <form onSubmit={handleCreate} className="space-y-3">
          <FormField label="Rule Name" required>
            <input required className="w-full" placeholder="e.g. Notify Branch Admin on Overdue Invoice" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </FormField>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <FormField label="Object">
              <select className="w-full" value={form.entity} onChange={(e) => setForm({ ...form, entity: e.target.value })}>
                <option value="opportunity">Opportunity</option>
                <option value="lead">Lead</option>
                <option value="quotation">Quotation</option>
                <option value="project">Project</option>
                <option value="invoice">Invoice</option>
                <option value="service_ticket">Service Ticket</option>
              </select>
            </FormField>
            <FormField label="Trigger">
              <select className="w-full" value={form.triggerEvent} onChange={(e) => setForm({ ...form, triggerEvent: e.target.value })}>
                <option value="STATUS_CHANGE">Status Changed</option>
                <option value="CREATED">Record Created</option>
                <option value="OVERDUE">Deadline Overdue</option>
              </select>
            </FormField>
            <FormField label="Action">
              <select className="w-full" value={form.actionType} onChange={(e) => setForm({ ...form, actionType: e.target.value })}>
                <option value="NOTIFY_MANAGERS">Notify Managers</option>
                <option value="CREATE_TASK">Create Follow-Up Task</option>
                <option value="PROMOTE_COMPANY">Promote Company Status</option>
                <option value="WEBHOOK_OUTBOX">Dispatch EventOutbox</option>
              </select>
            </FormField>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary" busy={saving}>Save Rule</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
