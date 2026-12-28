"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { Check, Plus, RefreshCw, Save, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import {
  Badge,
  Button,
  EmptyState,
  ErrorBanner,
  FormField,
  LoadingState,
  MoneyInput,
  NoticeBanner,
  PageHeader,
} from "@/components/ui";
import { useCapabilities } from "@/components/shell/capabilities-context";

interface TermClause {
  clauseNumber: number;
  title: string;
  body: string;
}

interface BranchProfileForm {
  branchName: string;
  letterheadName: string;
  address: string;
  city: string;
  phone: string;
  email: string;
  website: string;
  vatTin: string;
  pcabLicense: string;
  secReg: string;
  bankName: string;
  bankAccountName: string;
  bankAccountNumber: string;
  signatoryName: string;
  signatoryTitle: string;
  termsTitle: string;
  termsItems: TermClause[];
  discountApprovalEnabled: boolean;
  maxAutoDiscountPct: string;
  minAutoMarginPct: string;
  poApprovalThreshold: string;
  approverRole: "HEAD_ADMIN" | "BRANCH_ADMIN";
  eInvoicingEnabled: boolean;
  withholdingAgentEnabled: boolean;
}

interface ApprovalRow {
  id: string;
  type: string;
  status: string;
  reason: string;
  decisionNotes: string | null;
  createdAt: string;
  metrics: {
    revisionNumber?: number;
    discountBps?: number;
    marginBps?: number;
    netExclusive?: number;
  };
  quotation: { id: string; quoteNumber: string; title: string; status: string } | null;
  requestedBy: { id: string; name: string };
  approver: { id: string; name: string } | null;
}

const emptyForm: BranchProfileForm = {
  branchName: "",
  letterheadName: "",
  address: "",
  city: "",
  phone: "",
  email: "",
  website: "",
  vatTin: "",
  pcabLicense: "",
  secReg: "",
  bankName: "",
  bankAccountName: "",
  bankAccountNumber: "",
  signatoryName: "",
  signatoryTitle: "",
  termsTitle: "Terms and Conditions",
  termsItems: [],
  discountApprovalEnabled: false,
  maxAutoDiscountPct: "25.00",
  minAutoMarginPct: "15.00",
  poApprovalThreshold: "500000.00",
  approverRole: "HEAD_ADMIN",
  eInvoicingEnabled: false,
  withholdingAgentEnabled: false,
};

export default function CompanySetupPage() {
  const { status: sessionStatus } = useSession();
  const capabilities = useCapabilities();
  const canManage = capabilities.has("statuses.manage");

  const [form, setForm] = useState<BranchProfileForm>(emptyForm);
  const [approvals, setApprovals] = useState<ApprovalRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [decidingId, setDecidingId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [profileRes, approvalsRes] = await Promise.all([
        fetch("/api/admin/branch-profile"),
        fetch("/api/approvals"),
      ]);
      const pData = await profileRes.json().catch(() => ({}));
      if (!profileRes.ok) {
        setError(pData.error || "Failed to load branch setup");
      } else {
        setForm({
          branchName: pData.branch?.name || "",
          letterheadName: pData.letterheadName || "",
          address: pData.address || "",
          city: pData.city || "",
          phone: pData.phone || "",
          email: pData.email || "",
          website: pData.website || "",
          vatTin: pData.vatTin || "",
          pcabLicense: pData.pcabLicense || "",
          secReg: pData.secReg || "",
          bankName: pData.bankName || "",
          bankAccountName: pData.bankAccountName || "",
          bankAccountNumber: pData.bankAccountNumber || "",
          signatoryName: pData.signatoryName || "",
          signatoryTitle: pData.signatoryTitle || "",
          termsTitle: pData.termsTitle || "Terms and Conditions",
          termsItems: Array.isArray(pData.termsItems) ? pData.termsItems : [],
          discountApprovalEnabled: Boolean(pData.discountApprovalEnabled),
          maxAutoDiscountPct: ((Number(pData.maxAutoDiscountBps ?? 2500)) / 100).toFixed(2),
          minAutoMarginPct: ((Number(pData.minAutoMarginBps ?? 1500)) / 100).toFixed(2),
          poApprovalThreshold: Number(pData.poApprovalThreshold ?? 500000).toFixed(2),
          approverRole: pData.approverRole === "BRANCH_ADMIN" ? "BRANCH_ADMIN" : "HEAD_ADMIN",
          eInvoicingEnabled: Boolean(pData.eInvoicingEnabled),
          withholdingAgentEnabled: Boolean(pData.withholdingAgentEnabled),
        });
      }
      if (approvalsRes.ok) {
        const aData = await approvalsRes.json().catch(() => ({}));
        setApprovals(Array.isArray(aData.data) ? aData.data : []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (sessionStatus === "authenticated") {
      void load();
    }
  }, [sessionStatus, load]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    setSaving(true);
    setError("");
    try {
      const maxDiscBps = Math.max(0, Math.min(10000, Math.round((Number(form.maxAutoDiscountPct) || 0) * 100)));
      const minMarginBps = Math.max(-5000, Math.min(10000, Math.round((Number(form.minAutoMarginPct) || 0) * 100)));

      const res = await fetch("/api/admin/branch-profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          letterheadName: form.letterheadName || null,
          address: form.address || null,
          city: form.city || null,
          phone: form.phone || null,
          email: form.email || null,
          website: form.website || null,
          vatTin: form.vatTin || null,
          pcabLicense: form.pcabLicense || null,
          secReg: form.secReg || null,
          bankName: form.bankName || null,
          bankAccountName: form.bankAccountName || null,
          bankAccountNumber: form.bankAccountNumber || null,
          signatoryName: form.signatoryName || null,
          signatoryTitle: form.signatoryTitle || null,
          termsTitle: form.termsTitle || null,
          termsItems: form.termsItems
            .filter((t) => t.title.trim() && t.body.trim())
            .map((t, i) => ({
              clauseNumber: i + 1,
              title: t.title.trim(),
              body: t.body.trim(),
            })),
          discountApprovalEnabled: form.discountApprovalEnabled,
          maxAutoDiscountBps: maxDiscBps,
          minAutoMarginBps: minMarginBps,
          poApprovalThreshold: form.poApprovalThreshold || "500000",
          approverRole: form.approverRole,
          eInvoicingEnabled: form.eInvoicingEnabled,
          withholdingAgentEnabled: form.withholdingAgentEnabled,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Failed to save company setup");
        return;
      }
      toast.success("Company identity, terms & approval settings saved");
      await load();
    } finally {
      setSaving(false);
    }
  };

  const handleDecision = async (approvalId: string, decision: "APPROVED" | "REJECTED") => {
    setDecidingId(approvalId);
    try {
      const res = await fetch(`/api/approvals/${approvalId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || "Failed to record decision");
        return;
      }
      toast.success(`Approval request ${decision.toLowerCase()}`);
      await load();
    } finally {
      setDecidingId(null);
    }
  };

  const addClause = () => {
    setForm((prev) => ({
      ...prev,
      termsItems: [
        ...prev.termsItems,
        { clauseNumber: prev.termsItems.length + 1, title: "", body: "" },
      ],
    }));
  };

  const removeClause = (index: number) => {
    setForm((prev) => ({
      ...prev,
      termsItems: prev.termsItems
        .filter((_, idx) => idx !== index)
        .map((c, idx) => ({ ...c, clauseNumber: idx + 1 })),
    }));
  };

  if (sessionStatus === "loading" || loading) {
    return (
      <div className="page">
        <PageHeader title="Company & Approvals Setup" subtitle="Letterhead, registrations, terms & approval gates" />
        <LoadingState message="Loading branch configuration…" />
      </div>
    );
  }

  if (!canManage) {
    return (
      <div className="page">
        <PageHeader title="Company & Approvals Setup" subtitle="Letterhead, registrations, terms & approval gates" />
        <ErrorBanner message="Only Branch or Head Administrators can manage company profile, terms, and approval rules." />
      </div>
    );
  }

  const pendingApprovals = approvals.filter((a) => a.status === "PENDING");

  return (
    <div className="page">
      <PageHeader
        title={`Company & Approvals Setup${form.branchName ? ` — ${form.branchName}` : ""}`}
        subtitle="Configure branch letterhead, PCAB/TIN/SEC, Terms & Conditions snapshot, and discount/PO approval thresholds"
        actions={
          <Button variant="secondary" size="sm" onClick={load}>
            <RefreshCw size={13} /> Refresh
          </Button>
        }
      />

      <ErrorBanner message={error} />
      <NoticeBanner message="PCAB License, VAT TIN, SEC Registration, and Terms & Conditions start blank so you can enter verified branch details before issuing official Client Proposal PDFs." />

      <div className="page-scroll space-y-5">
        <section className="rounded-lg border border-line bg-white p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="m-0 text-[14px] font-semibold text-ink">
              Pending Approval Queue ({pendingApprovals.length})
            </h2>
          </div>
          {pendingApprovals.length === 0 ? (
            <EmptyState message="No pending discount or PO approval requests for this branch." />
          ) : (
            <div className="space-y-2">
              {pendingApprovals.map((req) => (
                <div
                  key={req.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded border border-line/80 bg-[#fafaf9] p-3 text-[12px]"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <Badge color="yellow">{req.type.replace(/_/g, " ")}</Badge>
                      {req.quotation && (
                        <Link
                          href={`/quotations/${req.quotation.id}`}
                          className="font-semibold text-brand hover:underline"
                        >
                          {req.quotation.quoteNumber} · {req.quotation.title}
                        </Link>
                      )}
                    </div>
                    <p className="mt-1 text-ink">{req.reason}</p>
                    <p className="mt-0.5 text-[11px] text-ink-muted">
                      Requested by {req.requestedBy.name} · Discount:{" "}
                      {((req.metrics?.discountBps ?? 0) / 100).toFixed(2)}% · Margin:{" "}
                      {((req.metrics?.marginBps ?? 0) / 100).toFixed(2)}%
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={decidingId === req.id}
                      onClick={() => handleDecision(req.id, "APPROVED")}
                    >
                      <Check size={13} /> Approve
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      className="text-danger"
                      disabled={decidingId === req.id}
                      onClick={() => handleDecision(req.id, "REJECTED")}
                    >
                      <X size={13} /> Reject
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <form onSubmit={handleSave} className="space-y-5">
          <section className="rounded-lg border border-line bg-white p-4">
            <h2 className="mb-3 text-[14px] font-semibold text-ink">
              1. Branch Identity & Registrations
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <FormField label="Letterhead Name" span={2}>
                <input
                  className="w-full"
                  value={form.letterheadName}
                  onChange={(e) => setForm({ ...form, letterheadName: e.target.value })}
                  placeholder="Coldprime HVAC & IAQ Solutions"
                />
              </FormField>
              <FormField label="City / Office">
                <input
                  className="w-full"
                  value={form.city}
                  onChange={(e) => setForm({ ...form, city: e.target.value })}
                />
              </FormField>
              <FormField label="Website">
                <input
                  className="w-full"
                  value={form.website}
                  onChange={(e) => setForm({ ...form, website: e.target.value })}
                />
              </FormField>
              <FormField label="Office Address" span={2}>
                <input
                  className="w-full"
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                />
              </FormField>
              <FormField label="Phone">
                <input
                  className="w-full"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                />
              </FormField>
              <FormField label="Email">
                <input
                  type="email"
                  className="w-full"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </FormField>
              <FormField label="VAT TIN (leave blank until confirmed)">
                <input
                  className="w-full font-mono"
                  value={form.vatTin}
                  onChange={(e) => setForm({ ...form, vatTin: e.target.value })}
                  placeholder="Blank"
                />
              </FormField>
              <FormField label="PCAB License (leave blank until confirmed)">
                <input
                  className="w-full font-mono"
                  value={form.pcabLicense}
                  onChange={(e) => setForm({ ...form, pcabLicense: e.target.value })}
                  placeholder="Blank"
                />
              </FormField>
              <FormField label="SEC Reg No. (leave blank until confirmed)">
                <input
                  className="w-full font-mono"
                  value={form.secReg}
                  onChange={(e) => setForm({ ...form, secReg: e.target.value })}
                  placeholder="Blank"
                />
              </FormField>
            </div>
          </section>

          <section className="rounded-lg border border-line bg-white p-4">
            <h2 className="mb-3 text-[14px] font-semibold text-ink">
              2. Bank Remittance & Authorized Signatory
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <FormField label="Bank Name">
                <input
                  className="w-full"
                  value={form.bankName}
                  onChange={(e) => setForm({ ...form, bankName: e.target.value })}
                />
              </FormField>
              <FormField label="Account Name">
                <input
                  className="w-full"
                  value={form.bankAccountName}
                  onChange={(e) => setForm({ ...form, bankAccountName: e.target.value })}
                />
              </FormField>
              <FormField label="Account Number">
                <input
                  className="w-full font-mono"
                  value={form.bankAccountNumber}
                  onChange={(e) => setForm({ ...form, bankAccountNumber: e.target.value })}
                />
              </FormField>
              <FormField label="Signatory Name">
                <input
                  className="w-full"
                  value={form.signatoryName}
                  onChange={(e) => setForm({ ...form, signatoryName: e.target.value })}
                />
              </FormField>
              <FormField label="Signatory Title" span={2}>
                <input
                  className="w-full"
                  value={form.signatoryTitle}
                  onChange={(e) => setForm({ ...form, signatoryTitle: e.target.value })}
                  placeholder="e.g. Sales Director / Managing Engineer"
                />
              </FormField>
            </div>
          </section>

          <section className="rounded-lg border border-line bg-white p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="m-0 text-[14px] font-semibold text-ink">
                  3. Commercial Approval Thresholds
                </h2>
                <p className="mt-0.5 text-[11.5px] text-ink-muted">
                  Thresholds are seeded with default numbers and disabled until enabled by an administrator.
                </p>
              </div>
              <label className="flex items-center gap-2 text-[12.5px] font-medium text-ink">
                <input
                  type="checkbox"
                  checked={form.discountApprovalEnabled}
                  onChange={(e) =>
                    setForm({ ...form, discountApprovalEnabled: e.target.checked })
                  }
                />
                Enforce approval gate before issuing quotations
              </label>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <FormField label="Max Auto Client Discount (%)">
                <MoneyInput
                  prefix={null}
                  value={form.maxAutoDiscountPct}
                  onChange={(v) => setForm({ ...form, maxAutoDiscountPct: v })}
                />
              </FormField>
              <FormField label="Min Auto Net Margin (%)">
                <MoneyInput
                  prefix={null}
                  value={form.minAutoMarginPct}
                  onChange={(v) => setForm({ ...form, minAutoMarginPct: v })}
                />
              </FormField>
              <FormField label="PO Approval Threshold (PHP)">
                <MoneyInput
                  prefix={null}
                  value={form.poApprovalThreshold}
                  onChange={(v) => setForm({ ...form, poApprovalThreshold: v })}
                />
              </FormField>
              <FormField label="Approving Authority">
                <select
                  className="w-full"
                  value={form.approverRole}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      approverRole: e.target.value === "BRANCH_ADMIN" ? "BRANCH_ADMIN" : "HEAD_ADMIN",
                    })
                  }
                >
                  <option value="HEAD_ADMIN">Head Admin Only</option>
                  <option value="BRANCH_ADMIN">Branch Admin or Head Admin</option>
                </select>
              </FormField>
            </div>
            <div className="mt-3 flex flex-wrap gap-6 border-t border-line/70 pt-3 text-[12.5px]">
              <label className="flex items-center gap-2 font-medium text-ink">
                <input
                  type="checkbox"
                  checked={form.eInvoicingEnabled}
                  onChange={(e) =>
                    setForm({ ...form, eInvoicingEnabled: e.target.checked })
                  }
                />
                Enable BIR e-Invoicing (EIS) transmission tracking
              </label>
              <label className="flex items-center gap-2 font-medium text-ink">
                <input
                  type="checkbox"
                  checked={form.withholdingAgentEnabled}
                  onChange={(e) =>
                    setForm({ ...form, withholdingAgentEnabled: e.target.checked })
                  }
                />
                Top Withholding Agent / BIR 2307 active
              </label>
            </div>
          </section>

          <section className="rounded-lg border border-line bg-white p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="m-0 text-[14px] font-semibold text-ink">
                  4. Terms & Conditions (Clauses 1–12+)
                </h2>
                <p className="mt-0.5 text-[11.5px] text-ink-muted">
                  Blank by default. Any clauses saved here are snapshotted onto newly issued or frozen quotation revisions.
                </p>
              </div>
              <Button type="button" variant="secondary" size="sm" onClick={addClause}>
                <Plus size={13} /> Add Clause
              </Button>
            </div>
            <div className="mb-3 max-w-md">
              <FormField label="Terms Heading">
                <input
                  className="w-full"
                  value={form.termsTitle}
                  onChange={(e) => setForm({ ...form, termsTitle: e.target.value })}
                />
              </FormField>
            </div>
            {form.termsItems.length === 0 ? (
              <p className="text-[12px] text-ink-muted">
                No Terms & Conditions clauses configured yet. Click &ldquo;Add Clause&rdquo; to enter Terms 1–12.
              </p>
            ) : (
              <div className="space-y-3">
                {form.termsItems.map((clause, idx) => (
                  <div
                    key={idx}
                    className="rounded border border-line/80 bg-[#fafaf9] p-3"
                  >
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="text-[12px] font-semibold text-ink">
                        Clause {idx + 1}
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="text-danger"
                        onClick={() => removeClause(idx)}
                      >
                        <Trash2 size={12} /> Remove
                      </Button>
                    </div>
                    <div className="grid grid-cols-1 gap-2">
                      <input
                        className="w-full text-[12.5px]"
                        placeholder="Clause title (e.g. Validity of Offer, Payment Terms, Warranty)"
                        value={clause.title}
                        onChange={(e) => {
                          const next = [...form.termsItems];
                          next[idx] = { ...next[idx], title: e.target.value };
                          setForm({ ...form, termsItems: next });
                        }}
                      />
                      <textarea
                        rows={2}
                        className="w-full text-[12.5px]"
                        placeholder="Clause text..."
                        value={clause.body}
                        onChange={(e) => {
                          const next = [...form.termsItems];
                          next[idx] = { ...next[idx], body: e.target.value };
                          setForm({ ...form, termsItems: next });
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <div className="flex justify-end">
            <Button type="submit" variant="primary" busy={saving}>
              <Save size={14} /> Save Company & Approval Setup
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
