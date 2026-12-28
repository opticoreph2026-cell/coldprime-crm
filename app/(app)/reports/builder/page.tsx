"use client";

import { useCallback, useEffect, useState } from "react";
import { Plus, RefreshCw, Trash2, TrendingUp } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { toast } from "sonner";
import { fmtMoney } from "@/lib/format-number";
import {
  Badge,
  Button,
  EmptyState,
  ErrorBanner,
  FormField,
  LoadingState,
  PageHeader,
  Table,
} from "@/components/ui";

interface SavedReport {
  id: string;
  name: string;
  entity: string;
  groupBy: string | null;
  metric: string;
  createdBy: { id: string; name: string };
}

interface PreviewBucket {
  label: string;
  count: number;
  totalValue: number;
}

export default function ReportBuilderPage() {
  const [reports, setReports] = useState<SavedReport[]>([]);
  const [previewRows, setPreviewRows] = useState<PreviewBucket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState("Pipeline Breakdown by Stage");
  const [entity, setEntity] = useState("opportunity");
  const [groupBy, setGroupBy] = useState("status");
  const [metric, setMetric] = useState("sum_value");

  const runPreview = useCallback(async (ent: string, grp: string, met: string) => {
    const res = await fetch(
      `/api/reports/custom?previewEntity=${encodeURIComponent(ent)}&groupBy=${encodeURIComponent(grp)}&metric=${encodeURIComponent(met)}`
    );
    if (res.ok) {
      const d = await res.json();
      setPreviewRows(Array.isArray(d.rows) ? d.rows : []);
    }
  }, []);

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/reports/custom");
      const d = await res.json().catch(() => ({}));
      if (!res.ok) setError(d.error || "Failed to load saved reports");
      else setReports(Array.isArray(d.data) ? d.data : []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadReports();
    void runPreview(entity, groupBy, metric);
  }, [loadReports, runPreview, entity, groupBy, metric]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/reports/custom", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, entity, groupBy, metric, isShared: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || "Failed to save report");
        return;
      }
      toast.success("Custom report saved");
      await loadReports();
    } finally {
      setSaving(false);
    }
  };

  const deleteReport = async (id: string) => {
    const res = await fetch(`/api/reports/custom?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (res.ok) {
      toast.success("Report deleted");
      await loadReports();
    }
  };

  return (
    <div className="page">
      <PageHeader
        title="Interactive Report & Analytics Builder"
        subtitle="Slice live Opportunities, Quotations, Projects, and Billing collections into chartable views"
        actions={
          <Button variant="secondary" size="sm" onClick={() => void runPreview(entity, groupBy, metric)}>
            <RefreshCw size={13} /> Refresh Preview
          </Button>
        }
      />

      <ErrorBanner message={error} />

      <div className="page-scroll space-y-5">
        <form onSubmit={handleSave} className="rounded-lg border border-line bg-white p-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <FormField label="Report Name" required span={2}>
              <input required className="w-full" value={name} onChange={(e) => setName(e.target.value)} />
            </FormField>
            <FormField label="Dataset">
              <select className="w-full" value={entity} onChange={(e) => setEntity(e.target.value)}>
                <option value="opportunity">Opportunities</option>
                <option value="quotation">Quotations</option>
                <option value="invoice">Invoices (Billing)</option>
                <option value="project">Projects</option>
                <option value="company">Companies</option>
                <option value="service_ticket">Service Tickets</option>
              </select>
            </FormField>
            <FormField label="Group By">
              <select className="w-full" value={groupBy} onChange={(e) => setGroupBy(e.target.value)}>
                <option value="status">Status / Stage</option>
                <option value="type">Type</option>
                <option value="priority">Priority</option>
              </select>
            </FormField>
            <FormField label="Metric">
              <select className="w-full" value={metric} onChange={(e) => setMetric(e.target.value)}>
                <option value="sum_value">Total PHP Value</option>
                <option value="count">Record Count</option>
              </select>
            </FormField>
          </div>
          <div className="mt-3 flex justify-end">
            <Button type="submit" variant="primary" size="sm" busy={saving}>
              <Plus size={13} /> Save Report Definition
            </Button>
          </div>
        </form>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <section className="rounded-lg border border-line bg-white p-4">
            <h2 className="mb-3 flex items-center gap-1.5 text-[13px] font-semibold text-ink">
              <TrendingUp size={14} className="text-brand" /> Live Chart Preview
            </h2>
            {previewRows.length === 0 ? (
              <EmptyState message="No records available for this dataset yet." />
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={previewRows}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar
                      dataKey={metric === "sum_value" ? "totalValue" : "count"}
                      fill="#0176d3"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>

          <section className="rounded-lg border border-line bg-white p-4">
            <h2 className="mb-3 text-[13px] font-semibold text-ink">Summary Table</h2>
            {previewRows.length === 0 ? (
              <EmptyState message="No grouped buckets yet." />
            ) : (
              <Table columns={["Group", "Records", "Total Value"]}>
                {previewRows.map((row) => (
                  <tr key={row.label}>
                    <td className="font-medium text-ink">{row.label}</td>
                    <td>{row.count}</td>
                    <td className="font-semibold text-ink">{fmtMoney(row.totalValue)}</td>
                  </tr>
                ))}
              </Table>
            )}
          </section>
        </div>

        <section className="rounded-lg border border-line bg-white p-4">
          <h2 className="mb-3 text-[13px] font-semibold text-ink">Saved Report Library ({reports.length})</h2>
          {loading ? (
            <LoadingState message="Loading saved reports…" />
          ) : reports.length === 0 ? (
            <EmptyState message="No saved reports yet." />
          ) : (
            <Table columns={["Report Name", "Dataset", "Group By", "Created By", "Actions"]}>
              {reports.map((r) => (
                <tr key={r.id}>
                  <td className="font-medium text-ink">{r.name}</td>
                  <td><Badge color="blue">{r.entity}</Badge></td>
                  <td className="text-[12px] text-ink-muted">{r.groupBy || "—"}</td>
                  <td className="text-[12px] text-ink-muted">{r.createdBy.name}</td>
                  <td className="whitespace-nowrap">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setEntity(r.entity);
                        setGroupBy(r.groupBy || "status");
                        setMetric(r.metric);
                      }}
                    >
                      Run
                    </Button>
                    <Button variant="ghost" size="sm" className="text-danger" onClick={() => void deleteReport(r.id)}>
                      <Trash2 size={12} />
                    </Button>
                  </td>
                </tr>
              ))}
            </Table>
          )}
        </section>
      </div>
    </div>
  );
}
