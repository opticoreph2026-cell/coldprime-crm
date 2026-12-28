"use client";

import { useCallback, useEffect, useState } from "react";
import { Plus, RefreshCw, Target, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { fmtMoney } from "@/lib/format-number";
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
  MoneyInput,
  PageHeader,
  Table,
} from "@/components/ui";

interface TargetRow {
  id: string;
  periodType: string;
  periodKey: string;
  revenueTarget: number;
  collectedTarget: number;
  wonCountTarget: number;
  actualWonRevenue: number;
  actualWonCount: number;
  attainmentPct: number;
  user: { id: string; name: string } | null;
  branch: { id: string; name: string };
}

export default function SalesTargetsPage() {
  const caps = useCapabilities();
  const canManage = caps.has("users.manage");

  const [rows, setRows] = useState<TargetRow[]>([]);
  const [users, setUsers] = useState<Array<{ id: string; name: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    userId: "",
    periodType: "MONTHLY",
    periodKey: new Date().toISOString().slice(0, 7),
    revenueTarget: "2000000",
    collectedTarget: "1000000",
    wonCountTarget: "3",
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [tRes, uRes] = await Promise.all([
        fetch("/api/targets"),
        fetch("/api/users/assignable"),
      ]);
      const td = await tRes.json().catch(() => ({}));
      if (!tRes.ok) setError(td.error || "Failed to load targets");
      else setRows(Array.isArray(td.data) ? td.data : []);
      if (uRes.ok) {
        const ud = await uRes.json();
        setUsers(Array.isArray(ud.data) ? ud.data : []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/targets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: form.userId || null,
          periodType: form.periodType,
          periodKey: form.periodKey,
          revenueTarget: form.revenueTarget,
          collectedTarget: form.collectedTarget || 0,
          wonCountTarget: Number(form.wonCountTarget) || 0,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || "Failed to save target");
        return;
      }
      toast.success("Sales quota saved");
      setOpen(false);
      await load();
    } finally {
      setSaving(false);
    }
  };

  const removeTarget = async (id: string) => {
    const res = await fetch(`/api/targets?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (res.ok) {
      toast.success("Target deleted");
      await load();
    }
  };

  return (
    <div className="page">
      <PageHeader
        title="Sales Targets & Quotas"
        subtitle="Track branch and sales rep revenue attainment against Won Opportunities"
        actions={
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={load}>
              <RefreshCw size={13} /> Refresh
            </Button>
            {canManage && (
              <Button variant="primary" size="sm" onClick={() => setOpen(true)}>
                <Plus size={13} /> Set Quota
              </Button>
            )}
          </div>
        }
      />

      <ErrorBanner message={error} />

      <div className="page-scroll">
        {loading ? (
          <LoadingState message="Computing quota attainment…" />
        ) : rows.length === 0 ? (
          <EmptyState message="No sales targets configured yet." />
        ) : (
          <Table columns={["Period", "Assignee / Scope", "Won Target", "Actual Won", "Attainment", "Actions"]}>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>
                  <Badge color="blue">{r.periodType}</Badge>{" "}
                  <span className="ml-1 font-mono text-[12px] font-semibold text-ink">{r.periodKey}</span>
                </td>
                <td className="font-medium text-ink">
                  <span className="inline-flex items-center gap-1.5">
                    <Target size={13} className="text-brand" />
                    {r.user ? r.user.name : `Entire ${r.branch.name} Branch`}
                  </span>
                </td>
                <td className="font-medium">{fmtMoney(r.revenueTarget)}</td>
                <td className="font-semibold text-[#2e844a]">
                  {fmtMoney(r.actualWonRevenue)} ({r.actualWonCount} deals)
                </td>
                <td>
                  <div className="flex items-center gap-2">
                    <div className="h-2 w-24 overflow-hidden rounded-full bg-shell">
                      <div
                        className="h-full bg-[#2e844a]"
                        style={{ width: `${Math.min(100, r.attainmentPct)}%` }}
                      />
                    </div>
                    <span className="text-[12px] font-semibold">{r.attainmentPct}%</span>
                  </div>
                </td>
                <td>
                  {canManage && (
                    <Button variant="ghost" size="sm" className="text-danger" onClick={() => void removeTarget(r.id)}>
                      <Trash2 size={12} />
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </Table>
        )}
      </div>

      <Modal open={open} title="Set Sales Quota / Target" onClose={() => setOpen(false)}>
        <form onSubmit={handleSave} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="Sales Rep (blank = Branch Total)" span={2}>
              <select className="w-full" value={form.userId} onChange={(e) => setForm({ ...form, userId: e.target.value })}>
                <option value="">Branch-wide Target</option>
                {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              </select>
            </FormField>
            <FormField label="Period Type">
              <select className="w-full" value={form.periodType} onChange={(e) => setForm({ ...form, periodType: e.target.value })}>
                <option value="MONTHLY">Monthly</option>
                <option value="QUARTERLY">Quarterly</option>
                <option value="ANNUAL">Annual</option>
              </select>
            </FormField>
            <FormField label="Period Key (e.g. 2026-12 or 2026-Q4)" required>
              <input required className="w-full font-mono" value={form.periodKey} onChange={(e) => setForm({ ...form, periodKey: e.target.value })} />
            </FormField>
            <FormField label="Won Revenue Target (PHP)" required>
              <MoneyInput prefix={null} required value={form.revenueTarget} onChange={(v) => setForm({ ...form, revenueTarget: v })} />
            </FormField>
            <FormField label="Won Deals Count Target">
              <IntegerInput className="w-full" value={form.wonCountTarget} min={0} max={500} onChange={(v) => setForm({ ...form, wonCountTarget: v })} />
            </FormField>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary" busy={saving}>Save Quota</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
