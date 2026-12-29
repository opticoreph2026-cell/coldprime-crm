"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Check, Download, FileText, Plus, RefreshCw } from "lucide-react";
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

interface ProjectOption {
  id: string;
  projectName: string;
  company?: { id: string; name: string };
}

interface MilestoneRow {
  id: string;
  name: string;
  percentage: number | null;
  amount: number;
  dueDate: string | null;
  status: string;
  project: { id: string; projectName: string; company?: { id: string; name: string } };
  invoices: { id: string; invoiceNumber: string; status: string }[];
}

interface InvoiceRow {
  id: string;
  invoiceNumber: string;
  invoiceType: string;
  status: string;
  issueDate: string;
  dueDate: string | null;
  subtotalNet: number;
  vatAmount: number;
  grossAmount: number;
  cwtExpected: number;
  amountCollected: number;
  cwtCollected: number;
  eInvoiceStatus: string;
  eInvoiceRef: string | null;
  project: { id: string; projectName: string };
  company: { id: string; name: string; tin?: string | null };
  milestone?: { id: string; name: string } | null;
  version: number;
}

interface CollectionRow {
  id: string;
  receiptNumber: string;
  paymentMethod: string;
  referenceNo: string | null;
  amountPaid: number;
  collectedDate: string;
  invoice: { id: string; invoiceNumber: string };
  project: { id: string; projectName: string };
  company: { id: string; name: string };
  recordedBy?: { id: string; name: string } | null;
}

interface CwtRow {
  id: string;
  certificateNumber: string | null;
  atcCode: string;
  rateBps: number;
  taxBase: number;
  taxWithheld: number;
  receivedDate: string | null;
  status: string;
  invoice: { id: string; invoiceNumber: string };
  company: { id: string; name: string };
}

type TabKey = "invoices" | "milestones" | "collections" | "cwt";

const fmtDate = (v?: string | null) =>
  v ? new Date(v).toLocaleDateString("en-PH", { year: "numeric", month: "short", day: "numeric" }) : "—";

function invoiceBadge(status: string): "green" | "blue" | "yellow" | "red" | "gray" {
  if (status === "PAID") return "green";
  if (status === "PARTIALLY_PAID") return "yellow";
  if (status === "ISSUED") return "blue";
  if (status === "VOID") return "red";
  return "gray";
}

export default function ProjectBillingPage() {
  const caps = useCapabilities();
  const canWrite = caps.has("crm.write");
  const canExport = caps.has("export.run");

  const [tab, setTab] = useState<TabKey>("invoices");
  const [projects, setProjects] = useState<ProjectOption[]>([]);
  const [projectFilter, setProjectFilter] = useState("");
  const [queryReady, setQueryReady] = useState(false);
  const [eInvoicingEnabled, setEInvoicingEnabled] = useState(false);

  const [milestones, setMilestones] = useState<MilestoneRow[]>([]);
  const [invoices, setInvoices] = useState<InvoiceRow[]>([]);
  const [collections, setCollections] = useState<CollectionRow[]>([]);
  const [cwtRows, setCwtRows] = useState<CwtRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const [msOpen, setMsOpen] = useState(false);
  const [msForm, setMsForm] = useState({
    projectId: "",
    name: "",
    percentage: "",
    amount: "",
    dueDate: "",
    notes: "",
  });

  const [invOpen, setInvOpen] = useState(false);
  const [invForm, setInvForm] = useState({
    projectId: "",
    milestoneId: "",
    invoiceNumber: "",
    invoiceType: "SALES_INVOICE",
    grossAmount: "",
    vatInclusive: true,
    issueDate: "",
    dueDate: "",
    cwtExpected: "",
    notes: "",
  });

  const [payTarget, setPayTarget] = useState<InvoiceRow | null>(null);
  const [payForm, setPayForm] = useState({
    receiptNumber: "",
    paymentMethod: "BANK_TRANSFER",
    referenceNo: "",
    amountPaid: "",
    collectedDate: "",
    notes: "",
  });

  const [cwtTarget, setCwtTarget] = useState<InvoiceRow | null>(null);
  const [cwtForm, setCwtForm] = useState({
    certificateNumber: "",
    atcCode: "WC120",
    ratePct: "2.00",
    taxWithheld: "",
    receivedDate: "",
    notes: "",
  });

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const pid = params.get("projectId") || "";
    const isNew = params.get("new") === "1";
    if (pid) {
      setProjectFilter(pid);
      setMsForm((prev) => ({ ...prev, projectId: pid }));
      setInvForm((prev) => ({ ...prev, projectId: pid }));
    }
    if (isNew) {
      setInvOpen(true);
      params.delete("new");
      const qs = params.toString();
      window.history.replaceState({}, "", `${window.location.pathname}${qs ? `?${qs}` : ""}`);
    }
    setQueryReady(true);
  }, []);

  const loadAll = useCallback(async () => {
    if (!queryReady) return;
    setLoading(true);
    setError("");
    try {
      const qs = projectFilter ? `?projectId=${encodeURIComponent(projectFilter)}` : "";
      const [projRes, profRes, msRes, invRes, colRes, cwtRes] = await Promise.all([
        fetch("/api/projects?limit=200"),
        fetch("/api/admin/branch-profile"),
        fetch(`/api/billing/milestones${qs}`),
        fetch(`/api/billing/invoices${qs}`),
        fetch(`/api/billing/collections${qs}`),
        fetch(`/api/billing/withholding${qs}`),
      ]);

      if (projRes.ok) {
        const pd = await projRes.json();
        setProjects(Array.isArray(pd.data) ? pd.data : []);
      }
      if (profRes.ok) {
        const pr = await profRes.json();
        setEInvoicingEnabled(Boolean(pr.eInvoicingEnabled));
      }
      if (msRes.ok) {
        const m = await msRes.json();
        setMilestones(Array.isArray(m.data) ? m.data : []);
      }
      if (invRes.ok) {
        const i = await invRes.json();
        setInvoices(Array.isArray(i.data) ? i.data : []);
      }
      if (colRes.ok) {
        const c = await colRes.json();
        setCollections(Array.isArray(c.data) ? c.data : []);
      }
      if (cwtRes.ok) {
        const w = await cwtRes.json();
        setCwtRows(Array.isArray(w.data) ? w.data : []);
      }
    } catch {
      setError("Failed to load project billing data");
    } finally {
      setLoading(false);
    }
  }, [queryReady, projectFilter]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const totals = useMemo(() => {
    let billed = 0;
    let collected = 0;
    let cwt = 0;
    for (const inv of invoices) {
      if (inv.status === "VOID") continue;
      billed += inv.grossAmount;
      collected += inv.amountCollected;
      cwt += inv.cwtCollected;
    }
    return {
      billed,
      collected,
      cwt,
      receivable: Math.max(0, billed - collected - cwt),
    };
  }, [invoices]);

  const handleCreateMilestone = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/billing/milestones", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: msForm.projectId,
          name: msForm.name,
          percentage: msForm.percentage || null,
          amount: msForm.amount,
          dueDate: msForm.dueDate || null,
          notes: msForm.notes || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || "Failed to add milestone");
        return;
      }
      toast.success("Billing milestone added");
      setMsOpen(false);
      await loadAll();
    } finally {
      setSaving(false);
    }
  };

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/billing/invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: invForm.projectId,
          milestoneId: invForm.milestoneId || null,
          invoiceNumber: invForm.invoiceNumber || null,
          invoiceType: invForm.invoiceType,
          grossAmount: invForm.grossAmount,
          vatInclusive: invForm.vatInclusive,
          issueDate: invForm.issueDate || null,
          dueDate: invForm.dueDate || null,
          cwtExpected: invForm.cwtExpected || null,
          notes: invForm.notes || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || "Failed to issue invoice");
        return;
      }
      toast.success(`Invoice ${data.invoiceNumber} issued`);
      setInvOpen(false);
      await loadAll();
    } finally {
      setSaving(false);
    }
  };

  const handleRecordCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget) return;
    setSaving(true);
    try {
      const res = await fetch("/api/billing/collections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          invoiceId: payTarget.id,
          receiptNumber: payForm.receiptNumber,
          paymentMethod: payForm.paymentMethod,
          referenceNo: payForm.referenceNo || null,
          amountPaid: payForm.amountPaid,
          collectedDate: payForm.collectedDate || null,
          notes: payForm.notes || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || "Failed to record collection");
        return;
      }
      toast.success(`Receipt ${data.receiptNumber} recorded (${data.invoiceStatus})`);
      setPayTarget(null);
      await loadAll();
    } finally {
      setSaving(false);
    }
  };

  const handleRecordCwt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cwtTarget) return;
    setSaving(true);
    try {
      const rateBps = Math.max(0, Math.round((Number(cwtForm.ratePct) || 0) * 100));
      const res = await fetch("/api/billing/withholding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          invoiceId: cwtTarget.id,
          certificateNumber: cwtForm.certificateNumber || null,
          atcCode: cwtForm.atcCode,
          rateBps,
          taxWithheld: cwtForm.taxWithheld,
          receivedDate: cwtForm.receivedDate || null,
          notes: cwtForm.notes || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || "Failed to record Form 2307 CWT");
        return;
      }
      toast.success(`BIR Form 2307 recorded (${data.invoiceStatus})`);
      setCwtTarget(null);
      await loadAll();
    } finally {
      setSaving(false);
    }
  };

  const transmitEInvoice = async (inv: InvoiceRow) => {
    const res = await fetch(`/api/billing/invoices/${inv.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        eInvoiceStatus: "SUBMITTED",
        eInvoiceRef: `EIS-${inv.invoiceNumber}`,
        version: inv.version,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(data.error || "Failed to update e-Invoice status");
      return;
    }
    toast.success(`${inv.invoiceNumber} marked SUBMITTED to BIR EIS log`);
    await loadAll();
  };

  return (
    <div className="page">
      <PageHeader
        title="Billing & Collections"
        subtitle="Project billing schedules, Sales Invoices, Official Receipts & BIR Form 2307 (CWT)"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {canExport && (
              <>
                <a
                  href="/api/billing/export?format=xlsx"
                  className="inline-flex items-center gap-1.5 rounded-md border border-line bg-white px-3 py-1.5 text-[12px] font-medium text-ink hover:bg-shell"
                >
                  <Download size={13} /> Accounting XLSX
                </a>
                <a
                  href="/api/billing/export?format=csv"
                  className="inline-flex items-center gap-1.5 rounded-md border border-line bg-white px-3 py-1.5 text-[12px] font-medium text-ink hover:bg-shell"
                >
                  <Download size={13} /> CSV
                </a>
              </>
            )}
            {canWrite && (
              <>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setMsForm({
                      projectId: projectFilter || projects[0]?.id || "",
                      name: "",
                      percentage: "",
                      amount: "",
                      dueDate: "",
                      notes: "",
                    });
                    setMsOpen(true);
                  }}
                >
                  <Plus size={13} /> Add Milestone
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    setInvForm({
                      projectId: projectFilter || projects[0]?.id || "",
                      milestoneId: "",
                      invoiceNumber: "",
                      invoiceType: "SALES_INVOICE",
                      grossAmount: "",
                      vatInclusive: true,
                      issueDate: "",
                      dueDate: "",
                      cwtExpected: "",
                      notes: "",
                    });
                    setInvOpen(true);
                  }}
                >
                  <FileText size={13} /> Issue Invoice
                </Button>
              </>
            )}
          </div>
        }
      />

      <ErrorBanner message={error} />

      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-lg border border-line bg-white p-3.5 shadow-[0_1px_2px_rgba(17,24,39,0.03)]">
          <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">Total Billed (Gross)</div>
          <div className="mt-1 text-[17px] font-bold text-ink tabular-nums">{fmtMoney(totals.billed)}</div>
        </div>
        <div className="rounded-lg border border-line bg-white p-3.5 shadow-[0_1px_2px_rgba(17,24,39,0.03)]">
          <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">Cash Collected</div>
          <div className="mt-1 text-[17px] font-bold text-success tabular-nums">{fmtMoney(totals.collected)}</div>
        </div>
        <div className="rounded-lg border border-line bg-white p-3.5 shadow-[0_1px_2px_rgba(17,24,39,0.03)]">
          <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">BIR 2307 CWT Held</div>
          <div className="mt-1 text-[17px] font-bold text-[#1e3a8a] tabular-nums">{fmtMoney(totals.cwt)}</div>
        </div>
        <div className="rounded-lg border border-line bg-white p-3.5 shadow-[0_1px_2px_rgba(17,24,39,0.03)]">
          <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">Collectible Balance</div>
          <div className="mt-1 text-[17px] font-bold text-warning tabular-nums">{fmtMoney(totals.receivable)}</div>
        </div>
      </div>

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex flex-wrap rounded-md border border-line bg-canvas p-0.5">
          {([
            ["invoices", `Invoices (${invoices.length})`],
            ["milestones", `Milestones (${milestones.length})`],
            ["collections", `Collections (${collections.length})`],
            ["cwt", `BIR 2307 CWT (${cwtRows.length})`],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`rounded px-3 py-1 text-[12px] font-medium transition-colors tabular-nums ${
                tab === key ? "bg-white text-[#1e3a8a] shadow-xs" : "text-ink-muted hover:text-ink"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <select
            className="text-[12.5px]"
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
          >
            <option value="">All Projects</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.projectName}
              </option>
            ))}
          </select>
          <Button variant="ghost" size="sm" onClick={loadAll}>
            <RefreshCw size={13} />
          </Button>
        </div>
      </div>

      <div className="page-scroll">
        {loading ? (
          <LoadingState message="Loading project billing ledger…" />
        ) : tab === "invoices" ? (
          invoices.length === 0 ? (
            <EmptyState message="No invoices issued yet. Create a billing milestone or issue the first invoice." />
          ) : (
            <Table
              columns={[
                "Invoice #",
                "Project / Client",
                "Issue / Due",
                "Gross (Incl. VAT)",
                "Collected + 2307",
                "Balance",
                "Status",
                ...(eInvoicingEnabled ? ["BIR EIS"] : []),
                "Actions",
              ]}
            >
              {invoices.map((inv) => {
                const balance = Math.max(0, inv.grossAmount - inv.amountCollected - inv.cwtCollected);
                return (
                  <tr key={inv.id}>
                    <td className="font-mono text-[12px] font-semibold text-ink">
                      {inv.invoiceNumber}
                      {inv.milestone && (
                        <div className="font-sans text-[11px] font-normal text-ink-muted">
                          {inv.milestone.name}
                        </div>
                      )}
                    </td>
                    <td>
                      <Link href={`/projects/${inv.project.id}`} className="font-medium text-brand hover:underline">
                        {inv.project.projectName}
                      </Link>
                      <div className="text-[11px] text-ink-muted">{inv.company.name}</div>
                    </td>
                    <td className="whitespace-nowrap text-[12px] text-ink-muted">
                      <div>{fmtDate(inv.issueDate)}</div>
                      {inv.dueDate && <div>Due: {fmtDate(inv.dueDate)}</div>}
                    </td>
                    <td className="whitespace-nowrap font-medium text-ink">
                      {fmtMoney(inv.grossAmount)}
                      <div className="text-[11px] font-normal text-ink-muted">
                        Net {fmtMoney(inv.subtotalNet)} + VAT {fmtMoney(inv.vatAmount)}
                      </div>
                    </td>
                    <td className="whitespace-nowrap text-[12px]">
                      <div className="text-[#2e844a]">Cash: {fmtMoney(inv.amountCollected)}</div>
                      {inv.cwtCollected > 0 && (
                        <div className="text-brand">2307: {fmtMoney(inv.cwtCollected)}</div>
                      )}
                    </td>
                    <td className="whitespace-nowrap font-semibold text-ink">{fmtMoney(balance)}</td>
                    <td>
                      <Badge color={invoiceBadge(inv.status)}>{inv.status}</Badge>
                    </td>
                    {eInvoicingEnabled && (
                      <td className="whitespace-nowrap text-[11.5px]">
                        <Badge color={inv.eInvoiceStatus === "SUBMITTED" || inv.eInvoiceStatus === "ACCEPTED" ? "green" : "gray"}>
                          {inv.eInvoiceStatus}
                        </Badge>
                      </td>
                    )}
                    <td className="whitespace-nowrap">
                      {canWrite && inv.status !== "VOID" && inv.status !== "PAID" && (
                        <>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setPayTarget(inv);
                              setPayForm({
                                receiptNumber: "",
                                paymentMethod: "BANK_TRANSFER",
                                referenceNo: "",
                                amountPaid: balance.toFixed(2),
                                collectedDate: "",
                                notes: "",
                              });
                            }}
                          >
                            <Check size={12} /> Collect
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              const suggested = (inv.subtotalNet * 0.02).toFixed(2);
                              setCwtTarget(inv);
                              setCwtForm({
                                certificateNumber: "",
                                atcCode: "WC120",
                                ratePct: "2.00",
                                taxWithheld: suggested,
                                receivedDate: "",
                                notes: "",
                              });
                            }}
                          >
                            <FileText size={12} /> 2307
                          </Button>
                        </>
                      )}
                      {canWrite &&
                        eInvoicingEnabled &&
                        inv.eInvoiceStatus === "PENDING_SUBMISSION" && (
                          <Button variant="ghost" size="sm" onClick={() => transmitEInvoice(inv)}>
                            Transmit EIS
                          </Button>
                        )}
                    </td>
                  </tr>
                );
              })}
            </Table>
          )
        ) : tab === "milestones" ? (
          milestones.length === 0 ? (
            <EmptyState message="No billing milestones scheduled yet." />
          ) : (
            <Table columns={["Milestone", "Project", "% Share", "Amount", "Due Date", "Status", "Actions"]}>
              {milestones.map((ms) => (
                <tr key={ms.id}>
                  <td className="font-medium text-ink">{ms.name}</td>
                  <td>
                    <Link href={`/projects/${ms.project.id}`} className="text-brand hover:underline">
                      {ms.project.projectName}
                    </Link>
                  </td>
                  <td>{ms.percentage !== null ? `${ms.percentage}%` : "—"}</td>
                  <td className="font-semibold text-ink">{fmtMoney(ms.amount)}</td>
                  <td className="text-ink-muted">{fmtDate(ms.dueDate)}</td>
                  <td>
                    <Badge color={ms.status === "PAID" ? "green" : ms.status === "INVOICED" ? "blue" : "gray"}>
                      {ms.status}
                    </Badge>
                  </td>
                  <td>
                    {canWrite && ms.status === "PLANNED" && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setInvForm({
                            projectId: ms.project.id,
                            milestoneId: ms.id,
                            invoiceNumber: "",
                            invoiceType: "SALES_INVOICE",
                            grossAmount: ms.amount.toFixed(2),
                            vatInclusive: true,
                            issueDate: "",
                            dueDate: ms.dueDate ? String(ms.dueDate).slice(0, 10) : "",
                            cwtExpected: "",
                            notes: "",
                          });
                          setInvOpen(true);
                        }}
                      >
                        <FileText size={12} /> Bill Now
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </Table>
          )
        ) : tab === "collections" ? (
          collections.length === 0 ? (
            <EmptyState message="No collections / official receipts recorded yet." />
          ) : (
            <Table columns={["OR / Receipt #", "Invoice", "Customer", "Method & Ref", "Amount Paid", "Date", "Recorded By"]}>
              {collections.map((c) => (
                <tr key={c.id}>
                  <td className="font-mono text-[12px] font-semibold text-ink">{c.receiptNumber}</td>
                  <td className="font-mono text-[12px] text-brand">{c.invoice.invoiceNumber}</td>
                  <td>{c.company.name}</td>
                  <td className="text-[12px] text-ink-muted">
                    {c.paymentMethod}
                    {c.referenceNo ? ` · ${c.referenceNo}` : ""}
                  </td>
                  <td className="font-semibold text-[#2e844a]">{fmtMoney(c.amountPaid)}</td>
                  <td className="text-ink-muted">{fmtDate(c.collectedDate)}</td>
                  <td className="text-ink-muted">{c.recordedBy?.name || "—"}</td>
                </tr>
              ))}
            </Table>
          )
        ) : cwtRows.length === 0 ? (
          <EmptyState message="No BIR Form 2307 CWT certificates logged yet." />
        ) : (
          <Table columns={["Certificate #", "Invoice", "Customer", "ATC & Rate", "Tax Base", "Tax Withheld", "Received", "Status"]}>
            {cwtRows.map((w) => (
              <tr key={w.id}>
                <td className="font-mono text-[12px] font-semibold text-ink">{w.certificateNumber || "Pending Ref"}</td>
                <td className="font-mono text-[12px] text-brand">{w.invoice.invoiceNumber}</td>
                <td>{w.company.name}</td>
                <td className="text-[12px]">
                  {w.atcCode} ({(w.rateBps / 100).toFixed(2)}%)
                </td>
                <td>{fmtMoney(w.taxBase)}</td>
                <td className="font-semibold text-brand">{fmtMoney(w.taxWithheld)}</td>
                <td className="text-ink-muted">{fmtDate(w.receivedDate)}</td>
                <td>
                  <Badge color={w.status === "FILED" || w.status === "RECEIVED" ? "green" : "yellow"}>
                    {w.status}
                  </Badge>
                </td>
              </tr>
            ))}
          </Table>
        )}
      </div>

      {/* Add Milestone Modal */}
      <Modal open={msOpen} title="Add Billing Milestone" onClose={() => setMsOpen(false)}>
        <form onSubmit={handleCreateMilestone} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="Project" required span={2}>
              <select
                required
                className="w-full"
                value={msForm.projectId}
                onChange={(e) => setMsForm({ ...msForm, projectId: e.target.value })}
              >
                <option value="">Select project…</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.projectName}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Milestone Name" required span={2}>
              <input
                required
                className="w-full"
                value={msForm.name}
                onChange={(e) => setMsForm({ ...msForm, name: e.target.value })}
                placeholder="e.g. 30% Downpayment, Progress Billing #1"
              />
            </FormField>
            <FormField label="Share (%)">
              <MoneyInput
                prefix={null}
                value={msForm.percentage}
                onChange={(v) => setMsForm({ ...msForm, percentage: v })}
              />
            </FormField>
            <FormField label="Milestone Amount (PHP)" required>
              <MoneyInput
                prefix={null}
                required
                value={msForm.amount}
                onChange={(v) => setMsForm({ ...msForm, amount: v })}
              />
            </FormField>
            <FormField label="Target Billing Date" span={2}>
              <input
                type="date"
                className="w-full"
                value={msForm.dueDate}
                onChange={(e) => setMsForm({ ...msForm, dueDate: e.target.value })}
              />
            </FormField>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setMsOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary" busy={saving}>Add Milestone</Button>
          </div>
        </form>
      </Modal>

      {/* Issue Invoice Modal */}
      <Modal open={invOpen} title="Issue Invoice / Billing Statement" onClose={() => setInvOpen(false)}>
        <form onSubmit={handleCreateInvoice} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="Project" required span={2}>
              <select
                required
                className="w-full"
                value={invForm.projectId}
                onChange={(e) => setInvForm({ ...invForm, projectId: e.target.value })}
              >
                <option value="">Select project…</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.projectName}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Invoice Type">
              <select
                className="w-full"
                value={invForm.invoiceType}
                onChange={(e) => setInvForm({ ...invForm, invoiceType: e.target.value })}
              >
                <option value="SALES_INVOICE">Sales Invoice (SI)</option>
                <option value="BILLING_STATEMENT">Billing Statement (BS)</option>
              </select>
            </FormField>
            <FormField label="Invoice # (blank = auto SI)">
              <input
                className="w-full font-mono uppercase"
                value={invForm.invoiceNumber}
                onChange={(e) => setInvForm({ ...invForm, invoiceNumber: e.target.value })}
                placeholder="Auto SI00001+"
              />
            </FormField>
            <FormField label="Amount (PHP)" required>
              <MoneyInput
                prefix={null}
                required
                value={invForm.grossAmount}
                onChange={(v) => setInvForm({ ...invForm, grossAmount: v })}
              />
            </FormField>
            <FormField label="Tax Basis">
              <select
                className="w-full"
                value={invForm.vatInclusive ? "inclusive" : "exclusive"}
                onChange={(e) => setInvForm({ ...invForm, vatInclusive: e.target.value === "inclusive" })}
              >
                <option value="inclusive">12% VAT-Inclusive</option>
                <option value="exclusive">Add 12% VAT on top</option>
              </select>
            </FormField>
            <FormField label="Issue Date">
              <input
                type="date"
                className="w-full"
                value={invForm.issueDate}
                onChange={(e) => setInvForm({ ...invForm, issueDate: e.target.value })}
              />
            </FormField>
            <FormField label="Due Date">
              <input
                type="date"
                className="w-full"
                value={invForm.dueDate}
                onChange={(e) => setInvForm({ ...invForm, dueDate: e.target.value })}
              />
            </FormField>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setInvOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary" busy={saving}>Issue Invoice</Button>
          </div>
        </form>
      </Modal>

      {/* Record Collection Modal */}
      <Modal
        open={payTarget !== null}
        title={payTarget ? `Record Collection — ${payTarget.invoiceNumber}` : "Record Collection"}
        onClose={() => setPayTarget(null)}
      >
        <form onSubmit={handleRecordCollection} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="OR / Collection Receipt #" required>
              <input
                required
                className="w-full font-mono"
                value={payForm.receiptNumber}
                onChange={(e) => setPayForm({ ...payForm, receiptNumber: e.target.value })}
                placeholder="e.g. CR-1042"
              />
            </FormField>
            <FormField label="Payment Method">
              <select
                className="w-full"
                value={payForm.paymentMethod}
                onChange={(e) => setPayForm({ ...payForm, paymentMethod: e.target.value })}
              >
                <option value="BANK_TRANSFER">Bank Transfer</option>
                <option value="CHECK">Check</option>
                <option value="CASH">Cash</option>
                <option value="ONLINE">Online Payment</option>
              </select>
            </FormField>
            <FormField label="Amount Paid (PHP)" required>
              <MoneyInput
                prefix={null}
                required
                value={payForm.amountPaid}
                onChange={(v) => setPayForm({ ...payForm, amountPaid: v })}
              />
            </FormField>
            <FormField label="Collected Date">
              <input
                type="date"
                className="w-full"
                value={payForm.collectedDate}
                onChange={(e) => setPayForm({ ...payForm, collectedDate: e.target.value })}
              />
            </FormField>
            <FormField label="Check / Bank Reference #" span={2}>
              <input
                className="w-full"
                value={payForm.referenceNo}
                onChange={(e) => setPayForm({ ...payForm, referenceNo: e.target.value })}
              />
            </FormField>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setPayTarget(null)}>Cancel</Button>
            <Button type="submit" variant="primary" busy={saving}>Save Collection</Button>
          </div>
        </form>
      </Modal>

      {/* Record BIR 2307 CWT Modal */}
      <Modal
        open={cwtTarget !== null}
        title={cwtTarget ? `Record BIR Form 2307 — ${cwtTarget.invoiceNumber}` : "Record BIR 2307"}
        onClose={() => setCwtTarget(null)}
      >
        <form onSubmit={handleRecordCwt} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="Form 2307 Serial / Ref #">
              <input
                className="w-full font-mono"
                value={cwtForm.certificateNumber}
                onChange={(e) => setCwtForm({ ...cwtForm, certificateNumber: e.target.value })}
              />
            </FormField>
            <FormField label="ATC Code">
              <input
                className="w-full font-mono uppercase"
                value={cwtForm.atcCode}
                onChange={(e) => setCwtForm({ ...cwtForm, atcCode: e.target.value })}
              />
            </FormField>
            <FormField label="CWT Rate (%)">
              <IntegerInput
                className="w-full"
                value={cwtForm.ratePct}
                min={0}
                max={30}
                onChange={(v) => setCwtForm({ ...cwtForm, ratePct: v })}
              />
            </FormField>
            <FormField label="Tax Withheld (PHP)" required>
              <MoneyInput
                prefix={null}
                required
                value={cwtForm.taxWithheld}
                onChange={(v) => setCwtForm({ ...cwtForm, taxWithheld: v })}
              />
            </FormField>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setCwtTarget(null)}>Cancel</Button>
            <Button type="submit" variant="primary" busy={saving}>Save Form 2307</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
