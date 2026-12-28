"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileText, PencilRuler, Plus, RefreshCw, Trash2 } from "lucide-react";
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
  MoneyInput,
  PageHeader,
  Table,
} from "@/components/ui";

interface ScheduleItem {
  id?: string;
  tagCode: string;
  equipmentType: string;
  area: string;
  description: string;
  quantity: string;
  unit: string;
  coolingCapacityTr: string;
  estimatedUnitCost: string;
}

interface DesignRequestRow {
  id: string;
  requestNumber: string;
  title: string;
  status: string;
  priority: string;
  systemType: string | null;
  coolingCapacityTr: number | null;
  drawingRef: string | null;
  dueDate: string | null;
  valueEngineeringNotes: string | null;
  company: { id: string; name: string } | null;
  opportunity: { id: string; status: string } | null;
  assignee: { id: string; name: string } | null;
  scheduleItems: Array<{
    id: string;
    tagCode: string;
    equipmentType: string | null;
    area: string | null;
    description: string;
    quantity: number;
    unit: string;
    coolingCapacityTr: number | null;
    estimatedUnitCost?: number | null;
  }>;
  version: number;
}

function badgeColor(status: string): "green" | "blue" | "yellow" | "gray" {
  if (status === "APPROVED") return "green";
  if (status === "FOR_REVIEW") return "yellow";
  if (status === "IN_PROGRESS") return "blue";
  return "gray";
}

export default function DesignDrawingsPage() {
  const router = useRouter();
  const caps = useCapabilities();
  const canWrite = caps.has("crm.write");
  const canViewCost = caps.has("cost.view");

  const [rows, setRows] = useState<DesignRequestRow[]>([]);
  const [companies, setCompanies] = useState<Array<{ id: string; name: string }>>([]);
  const [opportunities, setOpportunities] = useState<Array<{ id: string; label: string }>>([]);
  const [users, setUsers] = useState<Array<{ id: string; name: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    title: "",
    companyId: "",
    opportunityId: "",
    assigneeId: "",
    systemType: "VRF/VRV",
    coolingCapacityTr: "",
    drawingRef: "",
    dueDate: "",
    priority: "Normal",
    valueEngineeringNotes: "",
  });
  const [items, setItems] = useState<ScheduleItem[]>([
    {
      tagCode: "FCU-01",
      equipmentType: "VRV",
      area: "Ground Floor",
      description: "VRF Wall-Mounted Indoor Unit 2.0HP",
      quantity: "1",
      unit: "unit",
      coolingCapacityTr: "1.6",
      estimatedUnitCost: "",
    },
  ]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [drRes, compRes, oppRes, usrRes] = await Promise.all([
        fetch("/api/design-requests"),
        fetch("/api/companies?limit=200"),
        fetch("/api/opportunities?limit=150"),
        fetch("/api/users/assignable"),
      ]);
      const dData = await drRes.json().catch(() => ({}));
      if (!drRes.ok) {
        setError(dData.error || "Failed to load design requests");
      } else {
        setRows(Array.isArray(dData.data) ? dData.data : []);
      }
      if (compRes.ok) {
        const c = await compRes.json();
        setCompanies((c.data || []).map((x: { id: string; name: string }) => ({ id: x.id, name: x.name })));
      }
      if (oppRes.ok) {
        const o = await oppRes.json();
        setOpportunities(
          (o.data || []).map((x: { id: string; status: string; company?: { name: string } | null }) => ({
            id: x.id,
            label: `${x.company?.name || "Opportunity"} (${x.status})`,
          }))
        );
      }
      if (usrRes.ok) {
        const u = await usrRes.json();
        setUsers(Array.isArray(u.data) ? u.data : []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("new") === "1") setModalOpen(true);
    void load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/design-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: form.title,
          companyId: form.companyId || null,
          opportunityId: form.opportunityId || null,
          assigneeId: form.assigneeId || null,
          systemType: form.systemType || null,
          coolingCapacityTr: form.coolingCapacityTr || null,
          drawingRef: form.drawingRef || null,
          dueDate: form.dueDate || null,
          priority: form.priority,
          valueEngineeringNotes: form.valueEngineeringNotes || null,
          scheduleItems: items.filter((it) => it.tagCode.trim() && it.description.trim()),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || "Failed to create design request");
        return;
      }
      toast.success(`Design request ${data.requestNumber} created`);
      setModalOpen(false);
      await load();
    } finally {
      setSaving(false);
    }
  };

  const updateStatus = async (row: DesignRequestRow, status: string) => {
    const res = await fetch(`/api/design-requests/${row.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status, version: row.version }),
    });
    if (!res.ok) {
      toast.error("Failed to update status");
      return;
    }
    toast.success(`${row.requestNumber} marked ${status}`);
    await load();
  };

  const convertToQuotation = async (row: DesignRequestRow) => {
    const res = await fetch(`/api/design-requests/${row.id}/to-quotation`, {
      method: "POST",
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(data.error || "Failed to generate quotation");
      return;
    }
    toast.success(`Generated Quotation ${data.quoteNumber} from ${row.requestNumber}`);
    router.push(`/quotations/${data.id}`);
  };

  return (
    <div className="page">
      <PageHeader
        title="Drawings & Equipment Take-Off"
        subtitle="Manage engineering requests, CAD references, HVAC equipment schedules, and generate Quotation BOQs"
        actions={
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={load}>
              <RefreshCw size={13} /> Refresh
            </Button>
            {canWrite && (
              <Button variant="primary" size="sm" onClick={() => setModalOpen(true)}>
                <Plus size={13} /> New Design Request
              </Button>
            )}
          </div>
        }
      />

      <ErrorBanner message={error} />

      <div className="page-scroll">
        {loading ? (
          <LoadingState message="Loading design schedules…" />
        ) : rows.length === 0 ? (
          <EmptyState message="No design requests yet. Start an engineering schedule to feed the Quotation Builder." />
        ) : (
          <Table
            columns={[
              "Req #",
              "Title / Account",
              "System & Capacity",
              "Drawing Ref",
              "Assignee",
              "Schedule Lines",
              "Status",
              "Actions",
            ]}
          >
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="font-mono text-[12px] font-semibold text-ink">{r.requestNumber}</td>
                <td>
                  <div className="font-medium text-ink">{r.title}</div>
                  {r.company && (
                    <Link href={`/companies/${r.company.id}`} className="text-[11px] text-brand hover:underline">
                      {r.company.name}
                    </Link>
                  )}
                </td>
                <td className="text-[12px] text-ink-muted">
                  {r.systemType || "HVAC"}
                  {r.coolingCapacityTr ? ` · ${r.coolingCapacityTr} TR` : ""}
                </td>
                <td className="text-[12px] font-mono text-ink-muted">{r.drawingRef || "—"}</td>
                <td className="text-[12px]">{r.assignee?.name || "Unassigned"}</td>
                <td className="text-[12px] font-medium">{r.scheduleItems.length} item(s)</td>
                <td>
                  {canWrite ? (
                    <select
                      className="text-[12px]"
                      value={r.status}
                      onChange={(e) => void updateStatus(r, e.target.value)}
                    >
                      <option value="REQUESTED">REQUESTED</option>
                      <option value="IN_PROGRESS">IN_PROGRESS</option>
                      <option value="FOR_REVIEW">FOR_REVIEW</option>
                      <option value="APPROVED">APPROVED</option>
                      <option value="REVISED">REVISED</option>
                    </select>
                  ) : (
                    <Badge color={badgeColor(r.status)}>{r.status}</Badge>
                  )}
                </td>
                <td className="whitespace-nowrap">
                  {canWrite && r.scheduleItems.length > 0 && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => void convertToQuotation(r)}
                    >
                      <FileText size={12} /> To Quotation
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </Table>
        )}
      </div>

      <Modal
        open={modalOpen}
        title="New Design & Equipment Schedule Request"
        width={760}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="Project / Design Title" required span={2}>
              <input
                required
                className="w-full"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="e.g. Tower B VRV Heat Load & Duct Take-Off"
              />
            </FormField>
            <FormField label="Client Account">
              <select
                className="w-full"
                value={form.companyId}
                onChange={(e) => setForm({ ...form, companyId: e.target.value })}
              >
                <option value="">None</option>
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Opportunity">
              <select
                className="w-full"
                value={form.opportunityId}
                onChange={(e) => setForm({ ...form, opportunityId: e.target.value })}
              >
                <option value="">None</option>
                {opportunities.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.label}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="HVAC System Type">
              <select
                className="w-full"
                value={form.systemType}
                onChange={(e) => setForm({ ...form, systemType: e.target.value })}
              >
                <option value="VRF/VRV">VRF / VRV</option>
                <option value="Chilled Water">Chilled Water</option>
                <option value="DX Split">DX Split</option>
                <option value="Ventilation / Exhaust">Ventilation / Exhaust</option>
                <option value="Cleanroom">Cleanroom</option>
              </select>
            </FormField>
            <FormField label="Design Engineer Assignee">
              <select
                className="w-full"
                value={form.assigneeId}
                onChange={(e) => setForm({ ...form, assigneeId: e.target.value })}
              >
                <option value="">Unassigned</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="CAD / Plan Reference">
              <input
                className="w-full font-mono"
                value={form.drawingRef}
                onChange={(e) => setForm({ ...form, drawingRef: e.target.value })}
                placeholder="e.g. HVAC-M101-Rev2"
              />
            </FormField>
            <FormField label="Target Cooling Load (TR)">
              <MoneyInput
                prefix={null}
                value={form.coolingCapacityTr}
                onChange={(v) => setForm({ ...form, coolingCapacityTr: v })}
              />
            </FormField>
          </div>

          <div className="rounded border border-line bg-[#fafaf9] p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-[12px] font-semibold text-ink">
                <PencilRuler size={13} className="text-brand" /> Equipment Schedule Lines
              </span>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() =>
                  setItems((prev) => [
                    ...prev,
                    {
                      tagCode: `EQ-${String(prev.length + 1).padStart(2, "0")}`,
                      equipmentType: "VRV",
                      area: "Ground Floor",
                      description: "",
                      quantity: "1",
                      unit: "unit",
                      coolingCapacityTr: "",
                      estimatedUnitCost: "",
                    },
                  ])
                }
              >
                <Plus size={12} /> Add Unit
              </Button>
            </div>
            <div className="space-y-2">
              {items.map((it, idx) => (
                <div key={idx} className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                  <input
                    className="sm:col-span-2 text-[12px] font-mono"
                    placeholder="Tag"
                    value={it.tagCode}
                    onChange={(e) => {
                      const next = [...items];
                      next[idx] = { ...next[idx], tagCode: e.target.value };
                      setItems(next);
                    }}
                  />
                  <input
                    className="sm:col-span-4 text-[12px]"
                    placeholder="Equipment description"
                    value={it.description}
                    onChange={(e) => {
                      const next = [...items];
                      next[idx] = { ...next[idx], description: e.target.value };
                      setItems(next);
                    }}
                  />
                  <input
                    className="sm:col-span-2 text-[12px]"
                    placeholder="Area"
                    value={it.area}
                    onChange={(e) => {
                      const next = [...items];
                      next[idx] = { ...next[idx], area: e.target.value };
                      setItems(next);
                    }}
                  />
                  <input
                    className="sm:col-span-1 text-[12px] text-right"
                    placeholder="Qty"
                    value={it.quantity}
                    onChange={(e) => {
                      const next = [...items];
                      next[idx] = { ...next[idx], quantity: e.target.value };
                      setItems(next);
                    }}
                  />
                  {canViewCost ? (
                    <MoneyInput
                      prefix={null}
                      className="sm:col-span-2 text-[12px] text-right"
                      placeholder="Est Cost"
                      value={it.estimatedUnitCost}
                      onChange={(v) => {
                        const next = [...items];
                        next[idx] = { ...next[idx], estimatedUnitCost: v };
                        setItems(next);
                      }}
                    />
                  ) : (
                    <span className="sm:col-span-2 self-center text-[11px] text-ink-muted">
                      {it.unit}
                    </span>
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="sm:col-span-1 text-danger"
                    onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                  >
                    <Trash2 size={12} />
                  </Button>
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary" busy={saving}>Create Design Request</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
