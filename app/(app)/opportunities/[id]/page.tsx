"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Building2,
  CalendarClock,
  Pencil,
  Target,
  Trash2,
  User,
} from "lucide-react";
import { toast } from "sonner";
import { LEAD_TYPES, LEAD_TYPE_STAGES } from "@/lib/enums";
import type { Lead } from "@/lib/types";
import { RecordPath } from "@/components/crm/record-path";
import {
  Badge,
  Button,
  ConfirmDialog,
  ErrorBanner,
  FormField,
  LoadingState,
  Modal,
  PageHeader,
} from "@/components/ui";

type OpportunityDetail = Lead & {
  assignedTo?: string | null;
  company: { id: string; name: string; type?: string } | null;
  contact: { id: string; firstName: string; lastName: string | null } | null;
};

const PRIORITIES = ["Low", "Medium", "High"];
const TERMINAL_STATUSES = new Set(["Won", "Lost", "Rejected", "Inactive"]);

const TYPE_LABELS: Record<string, string> = {
  ACCREDITATION: "Accreditation",
  PROJECT_BID: "Project Bid",
  DESIGN_PARTNERSHIP: "Design Partnership",
};

const fmtDate = (value?: string | null) =>
  value ? new Date(value).toLocaleDateString("en-PH", { year: "numeric", month: "short", day: "numeric" }) : "—";

const fmtMoney = (value?: number | null) =>
  value === null || value === undefined
    ? "—"
    : new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP", maximumFractionDigits: 0 }).format(value);

export default function OpportunityDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [opportunity, setOpportunity] = useState<OpportunityDetail | null>(null);
  const [statuses, setStatuses] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [form, setForm] = useState({
    type: "PROJECT_BID",
    status: "New",
    priority: "Medium",
    source: "",
    industry: "",
    estimatedValue: "",
    nextFollowUp: "",
    notes: "",
  });

  const load = useCallback(async () => {
    try {
      setError("");
      const res = await fetch(`/api/leads/${id}`);
      if (!res.ok) {
        setError("Opportunity not found");
        return;
      }
      setOpportunity((await res.json()) as OpportunityDetail);
    } catch {
      setError("Failed to load opportunity");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    fetch("/api/status-definitions?type=lead")
      .then((r) => r.json())
      .then((data) => {
        if (!Array.isArray(data)) return;
        const names = data
          .filter((row: { type?: string; name?: string }) => row.type === "lead" && row.name)
          .map((row: { name: string }) => row.name);
        if (names.length > 0) setStatuses(names);
      })
      .catch(() => {});
  }, []);

  const stages = useMemo(() => {
    if (!opportunity) return [];
    const seeded = LEAD_TYPE_STAGES[opportunity.type] || [];
    const allowed = seeded.filter((stage) => statuses.length === 0 || statuses.includes(stage));
    const list = allowed.length > 0 ? allowed : seeded;
    return list.includes(opportunity.status) ? list : [opportunity.status, ...list];
  }, [opportunity, statuses]);

  const openEdit = () => {
    if (!opportunity) return;
    setFormError("");
    setForm({
      type: opportunity.type,
      status: opportunity.status,
      priority: opportunity.priority,
      source: opportunity.source || "",
      industry: opportunity.industry || "",
      estimatedValue:
        opportunity.estimatedValue === null || opportunity.estimatedValue === undefined
          ? ""
          : String(opportunity.estimatedValue),
      nextFollowUp: opportunity.nextFollowUp ? String(opportunity.nextFollowUp).slice(0, 10) : "",
      notes: opportunity.notes || "",
    });
    setEditOpen(true);
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!opportunity) return;
    setSaving(true);
    setFormError("");
    try {
      const res = await fetch(`/api/leads/${opportunity.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          estimatedValue: form.estimatedValue || null,
          nextFollowUp: form.nextFollowUp || null,
          ...(opportunity.version !== undefined ? { version: opportunity.version } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const firstField = data.fields ? Object.values(data.fields)[0] : null;
        setFormError(String(firstField || data.error || "Failed to save opportunity"));
        if (res.status === 409) await load();
        return;
      }
      toast.success("Opportunity updated");
      setEditOpen(false);
      await load();
    } finally {
      setSaving(false);
    }
  };

  const moveStage = async (status: string) => {
    if (!opportunity || status === opportunity.status) return;
    setError("");
    try {
      const res = await fetch(`/api/leads/${opportunity.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status,
          ...(opportunity.version !== undefined ? { version: opportunity.version } : {}),
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error || "Failed to update stage");
        if (res.status === 409) await load();
        return;
      }
      toast.success(`Stage moved to ${status}`);
      await load();
    } catch {
      setError("Failed to update stage");
    }
  };

  const remove = async () => {
    if (!opportunity) return;
    setDeleteOpen(false);
    const res = await fetch(`/api/leads/${opportunity.id}`, { method: "DELETE" });
    if (!res.ok) {
      toast.error("Failed to delete opportunity");
      return;
    }
    toast.success("Opportunity deleted");
    router.push("/opportunities");
  };

  if (loading) {
    return (
      <div className="page page-center">
        <LoadingState message="Loading opportunity…" />
      </div>
    );
  }

  if (!opportunity) {
    return (
      <div className="page page-center">
        <ErrorBanner message={error || "Opportunity not found"} />
        <Link href="/opportunities" className="btn btn-secondary">
          <ArrowLeft size={14} /> Back to Opportunities
        </Link>
      </div>
    );
  }

  const terminal = TERMINAL_STATUSES.has(opportunity.status)
    ? {
        label: opportunity.status,
        color: opportunity.status === "Won" ? ("green" as const) : ("red" as const),
      }
    : null;

  return (
    <div className="page">
      <div className="mb-2">
        <Link href="/opportunities" className="inline-flex items-center gap-1 text-[12px] text-brand hover:underline">
          <ArrowLeft size={13} /> Opportunities
        </Link>
      </div>

      <PageHeader
        title={opportunity.company?.name || "Walk-in Opportunity"}
        subtitle={`${TYPE_LABELS[opportunity.type] || opportunity.type} · Added ${fmtDate(opportunity.dateAdded)}`}
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={openEdit}>
              <Pencil size={13} /> Edit
            </Button>
            <Button variant="ghost" size="sm" className="text-danger" onClick={() => setDeleteOpen(true)}>
              <Trash2 size={13} /> Delete
            </Button>
          </>
        }
      />

      <ErrorBanner message={error} />

      <RecordPath
        title="Opportunity Path"
        stages={stages.map((stage) => ({ key: stage, label: stage }))}
        currentStageKey={opportunity.status}
        terminalBadge={terminal}
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <label htmlFor="opportunity-stage" className="text-[12px] font-medium text-ink-muted">
          Move stage
        </label>
        <select
          id="opportunity-stage"
          value={opportunity.status}
          onChange={(event) => moveStage(event.target.value)}
        >
          {stages.map((stage) => (
            <option key={stage} value={stage}>
              {stage}
            </option>
          ))}
        </select>
        <Badge color={opportunity.priority === "High" ? "red" : opportunity.priority === "Low" ? "gray" : "blue"}>
          {opportunity.priority} priority
        </Badge>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <section className="rounded-md border border-line bg-white p-4 lg:col-span-2">
          <h2 className="mb-3 text-[13px] font-semibold text-ink">Details</h2>
          <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
            <Detail label="Type" value={TYPE_LABELS[opportunity.type] || opportunity.type} />
            <Detail label="Status" value={opportunity.status} />
            <Detail label="Estimated value" value={fmtMoney(opportunity.estimatedValue)} />
            <Detail label="Priority" value={opportunity.priority} />
            <Detail label="Source" value={opportunity.source || "—"} />
            <Detail label="Industry" value={opportunity.industry || "—"} />
            <Detail label="Assigned to" value={opportunity.assignedTo || "—"} />
            <Detail label="Next follow-up" value={fmtDate(opportunity.nextFollowUp)} />
            <Detail label="Last contact" value={fmtDate(opportunity.lastContactDate)} />
          </dl>
          <div className="mt-4 border-t border-line pt-3">
            <p className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">Notes</p>
            <p className="mt-1 whitespace-pre-wrap text-[13px] leading-relaxed text-ink">
              {opportunity.notes || "No notes yet."}
            </p>
          </div>
        </section>

        <aside className="space-y-4">
          <section className="rounded-md border border-line bg-white p-4">
            <h2 className="mb-3 text-[13px] font-semibold text-ink">Related records</h2>
            <div className="space-y-3 text-[13px]">
              <div className="flex items-start gap-2">
                <Building2 size={15} className="mt-0.5 shrink-0 text-ink-muted" />
                {opportunity.company ? (
                  <Link href={`/companies/${opportunity.company.id}`} className="text-brand hover:underline">
                    {opportunity.company.name}
                  </Link>
                ) : (
                  <span className="text-ink-muted">Walk-in / unassigned</span>
                )}
              </div>
              <div className="flex items-start gap-2">
                <User size={15} className="mt-0.5 shrink-0 text-ink-muted" />
                {opportunity.contact ? (
                  <Link href={`/contacts/${opportunity.contact.id}`} className="text-brand hover:underline">
                    {opportunity.contact.firstName} {opportunity.contact.lastName || ""}
                  </Link>
                ) : (
                  <span className="text-ink-muted">No contact linked</span>
                )}
              </div>
              {opportunity.nextFollowUp && (
                <div className="flex items-start gap-2">
                  <CalendarClock size={15} className="mt-0.5 shrink-0 text-ink-muted" />
                  <span>Follow up on {fmtDate(opportunity.nextFollowUp)}</span>
                </div>
              )}
            </div>
          </section>

          <section className="rounded-md border border-line bg-white p-4">
            <h2 className="mb-2 flex items-center gap-1.5 text-[13px] font-semibold text-ink">
              <Target size={14} className="text-brand" /> Registry
            </h2>
            <p className="text-[12px] leading-relaxed text-ink-muted">
              Opportunity is the interim registry name for Lead rows (C-16). The physical data model
              is renamed in Phase 2; IDs and links stay stable.
            </p>
          </section>
        </aside>
      </div>

      <Modal open={editOpen} title="Edit Opportunity" onClose={() => setEditOpen(false)}>
        <form onSubmit={save}>
          <ErrorBanner message={formError} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="Opportunity Type">
              <select
                className="w-full"
                value={form.type}
                onChange={(event) => setForm({ ...form, type: event.target.value })}
              >
                {LEAD_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {TYPE_LABELS[type] || type}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Status">
              <select
                className="w-full"
                value={form.status}
                onChange={(event) => setForm({ ...form, status: event.target.value })}
              >
                {(LEAD_TYPE_STAGES[form.type] || stages).map((stage) => (
                  <option key={stage} value={stage}>
                    {stage}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Priority">
              <select
                className="w-full"
                value={form.priority}
                onChange={(event) => setForm({ ...form, priority: event.target.value })}
              >
                {PRIORITIES.map((priority) => (
                  <option key={priority}>{priority}</option>
                ))}
              </select>
            </FormField>
            <FormField label="Estimated Value (PHP)">
              <input
                type="number"
                step="0.01"
                className="w-full"
                value={form.estimatedValue}
                onChange={(event) => setForm({ ...form, estimatedValue: event.target.value })}
              />
            </FormField>
            <FormField label="Next Follow-Up">
              <input
                type="date"
                className="w-full"
                value={form.nextFollowUp}
                onChange={(event) => setForm({ ...form, nextFollowUp: event.target.value })}
              />
            </FormField>
            <FormField label="Source">
              <input
                className="w-full"
                value={form.source}
                onChange={(event) => setForm({ ...form, source: event.target.value })}
              />
            </FormField>
            <FormField label="Industry">
              <input
                className="w-full"
                value={form.industry}
                onChange={(event) => setForm({ ...form, industry: event.target.value })}
              />
            </FormField>
            <FormField label="Notes" span={2}>
              <textarea
                rows={3}
                className="w-full"
                value={form.notes}
                onChange={(event) => setForm({ ...form, notes: event.target.value })}
              />
            </FormField>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setEditOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" busy={saving}>
              Save changes
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={deleteOpen}
        title="Delete opportunity"
        message="Delete this opportunity? This cannot be undone."
        onCancel={() => setDeleteOpen(false)}
        onConfirm={remove}
      />
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">{label}</dt>
      <dd className="mt-0.5 text-[13px] text-ink">{value}</dd>
    </div>
  );
}
