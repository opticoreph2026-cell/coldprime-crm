"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { RefreshCw } from "lucide-react";
import { fmtMoney } from "@/lib/format-number";
import { useCapabilities } from "@/components/shell/capabilities-context";
import { Badge, Button, EmptyState, ErrorBanner, LoadingState, PageHeader, Table } from "@/components/ui";

interface CostingDesignRow {
  id: string;
  requestNumber: string;
  title: string;
  status: string;
  systemType: string | null;
  valueEngineeringNotes: string | null;
  company: { id: string; name: string } | null;
  scheduleItems: Array<{
    id: string;
    tagCode: string;
    equipmentType: string | null;
    description: string;
    quantity: number;
    unit: string;
    coolingCapacityTr: number | null;
    estimatedUnitCost?: number | null;
  }>;
}

export default function DesignCostingPage() {
  const caps = useCapabilities();
  const canViewCost = caps.has("cost.view");

  const [rows, setRows] = useState<CostingDesignRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/design-requests");
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setError(data.error || "Failed to load costing schedules");
      else setRows(Array.isArray(data.data) ? data.data : []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (canViewCost) void load();
    else setLoading(false);
  }, [canViewCost, load]);

  const summary = useMemo(() => {
    let totalTr = 0;
    let totalCost = 0;
    for (const r of rows) {
      for (const it of r.scheduleItems) {
        totalTr += (it.coolingCapacityTr ?? 0) * it.quantity;
        totalCost += (it.estimatedUnitCost ?? 0) * it.quantity;
      }
    }
    return { totalTr, totalCost };
  }, [rows]);

  if (!canViewCost) {
    return (
      <div className="page">
        <PageHeader title="Take-Off Costing & Value Engineering" subtitle="Internal engineering cost rollups" />
        <ErrorBanner message="Forbidden: cost.view capability is required to access engineering costing rollups." />
      </div>
    );
  }

  return (
    <div className="page">
      <PageHeader
        title="Take-Off Costing & Value Engineering"
        subtitle="Compare HVAC schedule tonnage and internal estimated material budgets before pricing Quotations"
        actions={
          <div className="flex items-center gap-2">
            <Link href="/design/drawings" className="btn btn-secondary btn-sm">
              Drawings & Schedules
            </Link>
            <Button variant="secondary" size="sm" onClick={load}>
              <RefreshCw size={13} /> Refresh
            </Button>
          </div>
        }
      />

      <ErrorBanner message={error} />

      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-lg border border-line bg-white p-3.5 shadow-[0_1px_2px_rgba(17,24,39,0.03)]">
          <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">Active Design Schedules</div>
          <div className="mt-1 text-[18px] font-bold text-ink tabular-nums">{rows.length}</div>
        </div>
        <div className="rounded-lg border border-line bg-white p-3.5 shadow-[0_1px_2px_rgba(17,24,39,0.03)]">
          <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">Scheduled Cooling Load</div>
          <div className="mt-1 text-[18px] font-bold text-[#1e3a8a] tabular-nums">{summary.totalTr.toFixed(1)} TR</div>
        </div>
        <div className="rounded-lg border border-line bg-white p-3.5 shadow-[0_1px_2px_rgba(17,24,39,0.03)]">
          <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">Estimated Take-Off Cost</div>
          <div className="mt-1 text-[18px] font-bold text-success tabular-nums">{fmtMoney(summary.totalCost)}</div>
        </div>
      </div>

      <div className="page-scroll">
        {loading ? (
          <LoadingState message="Calculating schedule rollups…" />
        ) : rows.length === 0 ? (
          <EmptyState message="No design schedules yet." />
        ) : (
          <Table columns={["Req #", "Title", "System", "Units", "Total TR", "Internal Take-Off Cost", "Cost / TR", "Status"]}>
            {rows.map((r) => {
              const unitCount = r.scheduleItems.reduce((a, b) => a + b.quantity, 0);
              const tr = r.scheduleItems.reduce((a, b) => a + (b.coolingCapacityTr ?? 0) * b.quantity, 0);
              const cost = r.scheduleItems.reduce((a, b) => a + (b.estimatedUnitCost ?? 0) * b.quantity, 0);
              const costPerTr = tr > 0 ? cost / tr : 0;
              return (
                <tr key={r.id}>
                  <td className="font-mono text-[12px] font-semibold">{r.requestNumber}</td>
                  <td>
                    <div className="font-medium text-ink">{r.title}</div>
                    {r.valueEngineeringNotes && (
                      <div className="text-[11px] text-ink-muted">VE: {r.valueEngineeringNotes}</div>
                    )}
                  </td>
                  <td className="text-[12px]">{r.systemType || "HVAC"}</td>
                  <td>{unitCount}</td>
                  <td>{tr.toFixed(1)} TR</td>
                  <td className="font-semibold text-ink">{fmtMoney(cost)}</td>
                  <td className="text-ink-muted">{tr > 0 ? `${fmtMoney(costPerTr)}/TR` : "—"}</td>
                  <td>
                    <Badge color={r.status === "APPROVED" ? "green" : "blue"}>{r.status}</Badge>
                  </td>
                </tr>
              );
            })}
          </Table>
        )}
      </div>
    </div>
  );
}
