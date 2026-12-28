"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Check, Package, Plus, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { fmtMoney } from "@/lib/format-number";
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

interface PoLineRow {
  id: string;
  description: string;
  unit: string;
  qtyOrdered: number;
  qtyReceived: number;
  unitCost: number;
  lineTotal: number;
}

interface PurchaseOrderRow {
  id: string;
  poNumber: string;
  title: string;
  status: string;
  issueDate: string | null;
  expectedDelivery: string | null;
  subtotalNet: number;
  vatAmount: number;
  totalAmount: number;
  approvalRequired: boolean;
  boqInternalBudget: number | null;
  exceedsBoqBudget: boolean;
  vendor: { id: string; name: string };
  project: { id: string; projectName: string } | null;
  quotation: { id: string; quoteNumber: string; title: string } | null;
  approvedBy: { id: string; name: string } | null;
  lines: PoLineRow[];
}

function poBadge(status: string): "green" | "blue" | "yellow" | "red" | "gray" {
  if (status === "RECEIVED" || status === "APPROVED") return "green";
  if (status === "ISSUED" || status === "PARTIALLY_RECEIVED") return "blue";
  if (status === "PENDING_APPROVAL") return "yellow";
  if (status === "CANCELLED") return "red";
  return "gray";
}

export default function PurchaseOrdersPage() {
  const caps = useCapabilities();
  const canViewCost = caps.has("cost.view");
  const canManageApproval = caps.has("statuses.manage");

  const [pos, setPos] = useState<PurchaseOrderRow[]>([]);
  const [vendors, setVendors] = useState<Array<{ id: string; name: string }>>([]);
  const [projects, setProjects] = useState<Array<{ id: string; projectName: string }>>([]);
  const [quotations, setQuotations] = useState<Array<{ id: string; quoteNumber: string; title: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({
    title: "",
    vendorId: "",
    projectId: "",
    quotationId: "",
    expectedDelivery: "",
    paymentTerms: "30 days",
    vatInclusive: true,
    notes: "",
  });
  const [lines, setLines] = useState([
    { description: "", unit: "unit", qtyOrdered: "1", unitCost: "" },
  ]);

  const [receivePo, setReceivePo] = useState<PurchaseOrderRow | null>(null);
  const [receiveQtys, setReceiveQtys] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [poRes, venRes, projRes, quoteRes] = await Promise.all([
        fetch("/api/purchase-orders"),
        fetch("/api/vendors?limit=200"),
        fetch("/api/projects?limit=200"),
        fetch("/api/quotations?limit=150"),
      ]);
      const pData = await poRes.json().catch(() => ({}));
      if (!poRes.ok) setError(pData.error || "Failed to load purchase orders");
      else setPos(Array.isArray(pData.data) ? pData.data : []);
      if (venRes.ok) {
        const v = await venRes.json();
        setVendors((v.data || []).map((x: { id: string; name: string }) => ({ id: x.id, name: x.name })));
      }
      if (projRes.ok) {
        const pr = await projRes.json();
        setProjects((pr.data || []).map((x: { id: string; projectName: string }) => ({ id: x.id, projectName: x.projectName })));
      }
      if (quoteRes.ok) {
        const q = await quoteRes.json();
        setQuotations(Array.isArray(q.data) ? q.data : []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("new") === "1" && canViewCost) setCreateOpen(true);
    if (canViewCost) void load();
    else setLoading(false);
  }, [canViewCost, load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/purchase-orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: form.title,
          vendorId: form.vendorId,
          projectId: form.projectId || null,
          quotationId: form.quotationId || null,
          expectedDelivery: form.expectedDelivery || null,
          paymentTerms: form.paymentTerms || null,
          vatInclusive: form.vatInclusive,
          notes: form.notes || null,
          lines: lines.filter((l) => l.description.trim()),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || "Failed to create Purchase Order");
        return;
      }
      toast.success(
        data.approvalRequired
          ? `${data.poNumber} created (Pending Approval)`
          : `${data.poNumber} created`
      );
      setCreateOpen(false);
      await load();
    } finally {
      setSaving(false);
    }
  };

  const approvePo = async (po: PurchaseOrderRow) => {
    const res = await fetch(`/api/purchase-orders/${po.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ approveDecision: "APPROVE" }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(data.error || "Failed to approve PO");
      return;
    }
    toast.success(`${po.poNumber} approved`);
    await load();
  };

  const issuePo = async (po: PurchaseOrderRow) => {
    const res = await fetch(`/api/purchase-orders/${po.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "ISSUED" }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(data.error || "Failed to issue PO");
      return;
    }
    toast.success(`${po.poNumber} issued to vendor`);
    await load();
  };

  const submitReceiving = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!receivePo) return;
    setSaving(true);
    try {
      const receiveLines = Object.entries(receiveQtys)
        .filter(([, q]) => Number(q) > 0)
        .map(([lineId, receiveQty]) => ({ lineId, receiveQty }));
      const res = await fetch(`/api/purchase-orders/${receivePo.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ receiveLines }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || "Failed to record receiving");
        return;
      }
      toast.success(`Goods receipt recorded on ${receivePo.poNumber} (${data.status})`);
      setReceivePo(null);
      await load();
    } finally {
      setSaving(false);
    }
  };

  if (!canViewCost) {
    return (
      <div className="page">
        <PageHeader title="Purchase Orders" subtitle="Procurement, BOQ tie-out, and receiving" />
        <ErrorBanner message="Forbidden: cost.view capability is required to manage Purchase Orders." />
      </div>
    );
  }

  return (
    <div className="page">
      <PageHeader
        title="Purchase Orders & Receiving"
        subtitle="Vendor POs with threshold approval gates, L-11 BOQ cost tie-out, and goods receiving"
        actions={
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={load}>
              <RefreshCw size={13} /> Refresh
            </Button>
            <Button variant="primary" size="sm" onClick={() => setCreateOpen(true)}>
              <Plus size={13} /> New Purchase Order
            </Button>
          </div>
        }
      />

      <ErrorBanner message={error} />

      <div className="page-scroll">
        {loading ? (
          <LoadingState message="Loading purchase orders…" />
        ) : pos.length === 0 ? (
          <EmptyState message="No Purchase Orders yet. Create a PO linked to a Vendor and Project/Quotation." />
        ) : (
          <Table
            columns={[
              "PO #",
              "Title & Vendor",
              "Project / Quote (L-11)",
              "Total (Incl. VAT)",
              "Receiving",
              "Status",
              "Actions",
            ]}
          >
            {pos.map((po) => {
              const ordered = po.lines.reduce((a, b) => a + b.qtyOrdered, 0);
              const received = po.lines.reduce((a, b) => a + b.qtyReceived, 0);
              return (
                <tr key={po.id}>
                  <td className="font-mono text-[12px] font-semibold text-ink">{po.poNumber}</td>
                  <td>
                    <div className="font-medium text-ink">{po.title}</div>
                    <Link href={`/vendors/${po.vendor.id}`} className="text-[11px] text-brand hover:underline">
                      {po.vendor.name}
                    </Link>
                  </td>
                  <td className="text-[12px]">
                    {po.project && <div>{po.project.projectName}</div>}
                    {po.quotation && (
                      <div className="flex items-center gap-1.5 text-[11px] text-ink-muted">
                        <Link href={`/quotations/${po.quotation.id}`} className="text-brand hover:underline">
                          {po.quotation.quoteNumber}
                        </Link>
                        {po.exceedsBoqBudget && (
                          <span className="inline-flex items-center gap-0.5 text-amber-700 font-medium">
                            <AlertTriangle size={11} /> Exceeds BOQ cost
                          </span>
                        )}
                      </div>
                    )}
                  </td>
                  <td className="font-semibold text-ink">{fmtMoney(po.totalAmount)}</td>
                  <td className="text-[12px] text-ink-muted">
                    {received}/{ordered} qty
                  </td>
                  <td>
                    <Badge color={poBadge(po.status)}>{po.status}</Badge>
                  </td>
                  <td className="whitespace-nowrap">
                    {po.status === "PENDING_APPROVAL" && canManageApproval && (
                      <Button variant="ghost" size="sm" onClick={() => void approvePo(po)}>
                        <Check size={12} /> Approve
                      </Button>
                    )}
                    {(po.status === "DRAFT" || po.status === "APPROVED") && (
                      <Button variant="ghost" size="sm" onClick={() => void issuePo(po)}>
                        Issue PO
                      </Button>
                    )}
                    {(po.status === "ISSUED" || po.status === "PARTIALLY_RECEIVED") && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setReceivePo(po);
                          const init: Record<string, string> = {};
                          for (const l of po.lines) {
                            init[l.id] = String(Math.max(0, l.qtyOrdered - l.qtyReceived));
                          }
                          setReceiveQtys(init);
                        }}
                      >
                        <Package size={12} /> Receive
                      </Button>
                    )}
                  </td>
                </tr>
              );
            })}
          </Table>
        )}
      </div>

      <Modal open={createOpen} title="Create Purchase Order" width={720} onClose={() => setCreateOpen(false)}>
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="PO Title" required span={2}>
              <input
                required
                className="w-full"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="e.g. Daikin Condensing Units Batch 1"
              />
            </FormField>
            <FormField label="Vendor" required>
              <select
                required
                className="w-full"
                value={form.vendorId}
                onChange={(e) => setForm({ ...form, vendorId: e.target.value })}
              >
                <option value="">Select vendor…</option>
                {vendors.map((v) => (
                  <option key={v.id} value={v.id}>{v.name}</option>
                ))}
              </select>
            </FormField>
            <FormField label="Project">
              <select
                className="w-full"
                value={form.projectId}
                onChange={(e) => setForm({ ...form, projectId: e.target.value })}
              >
                <option value="">Optional project</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>{p.projectName}</option>
                ))}
              </select>
            </FormField>
            <FormField label="Linked Quotation (for L-11 Tie-Out)">
              <select
                className="w-full"
                value={form.quotationId}
                onChange={(e) => setForm({ ...form, quotationId: e.target.value })}
              >
                <option value="">None</option>
                {quotations.map((q) => (
                  <option key={q.id} value={q.id}>{q.quoteNumber} · {q.title}</option>
                ))}
              </select>
            </FormField>
            <FormField label="Expected Delivery">
              <input
                type="date"
                className="w-full"
                value={form.expectedDelivery}
                onChange={(e) => setForm({ ...form, expectedDelivery: e.target.value })}
              />
            </FormField>
          </div>

          <div className="rounded border border-line bg-[#fafaf9] p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[12px] font-semibold text-ink">Order Lines</span>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() =>
                  setLines((prev) => [...prev, { description: "", unit: "unit", qtyOrdered: "1", unitCost: "" }])
                }
              >
                <Plus size={12} /> Add Line
              </Button>
            </div>
            <div className="space-y-2">
              {lines.map((l, idx) => (
                <div key={idx} className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                  <input
                    required
                    className="sm:col-span-6 text-[12px]"
                    placeholder="Item description"
                    value={l.description}
                    onChange={(e) => {
                      const next = [...lines];
                      next[idx] = { ...next[idx], description: e.target.value };
                      setLines(next);
                    }}
                  />
                  <input
                    className="sm:col-span-2 text-[12px]"
                    placeholder="Unit"
                    value={l.unit}
                    onChange={(e) => {
                      const next = [...lines];
                      next[idx] = { ...next[idx], unit: e.target.value };
                      setLines(next);
                    }}
                  />
                  <input
                    required
                    className="sm:col-span-2 text-[12px] text-right"
                    placeholder="Qty"
                    value={l.qtyOrdered}
                    onChange={(e) => {
                      const next = [...lines];
                      next[idx] = { ...next[idx], qtyOrdered: e.target.value };
                      setLines(next);
                    }}
                  />
                  <MoneyInput
                    prefix={null}
                    required
                    className="sm:col-span-2 text-[12px] text-right"
                    placeholder="Unit Cost"
                    value={l.unitCost}
                    onChange={(v) => {
                      const next = [...lines];
                      next[idx] = { ...next[idx], unitCost: v };
                      setLines(next);
                    }}
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary" busy={saving}>Create Purchase Order</Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={receivePo !== null}
        title={receivePo ? `Receive Goods — ${receivePo.poNumber}` : "Receive Goods"}
        onClose={() => setReceivePo(null)}
      >
        <form onSubmit={submitReceiving} className="space-y-3">
          {receivePo?.lines.map((l) => (
            <div key={l.id} className="flex items-center justify-between gap-3 rounded border border-line p-2 text-[12px]">
              <div>
                <div className="font-medium text-ink">{l.description}</div>
                <div className="text-ink-muted">
                  Ordered: {l.qtyOrdered} {l.unit} · Received: {l.qtyReceived}
                </div>
              </div>
              <input
                className="w-24 text-right"
                value={receiveQtys[l.id] || "0"}
                onChange={(e) =>
                  setReceiveQtys((prev) => ({ ...prev, [l.id]: e.target.value }))
                }
              />
            </div>
          ))}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setReceivePo(null)}>Cancel</Button>
            <Button type="submit" variant="primary" busy={saving}>Confirm Receipt</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
