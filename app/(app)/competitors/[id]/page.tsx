"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Award, ExternalLink, Pencil, Target, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { LEAD_TYPE_LABELS } from "@/lib/enums";
import { fmtMoney } from "@/lib/format-number";
import { notifyCrmMutation, useCrmSync } from "@/lib/crm-sync";
import { HighlightsPanel } from "@/components/crm/highlights-panel";
import {
  Badge,
  Button,
  ConfirmDialog,
  ErrorBanner,
  FormField,
  LoadingState,
  Modal,
  PageHeader,
  Table,
} from "@/components/ui";

interface CompetitorDetail {
  id: string;
  name: string;
  brandsCarried?: string | null;
  typicalPricing?: string | null;
  website?: string | null;
  notes?: string | null;
  isActive: boolean;
  version: number;
  opportunities: {
    id: string;
    status: string;
    type: string;
    estimatedValue?: number | null;
    priority: string;
    outcomeReason?: string | null;
    company?: { id: string; name: string } | null;
  }[];
}

export default function CompetitorDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [competitor, setCompetitor] = useState<CompetitorDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [form, setForm] = useState({
    name: "",
    brandsCarried: "",
    typicalPricing: "",
    website: "",
    notes: "",
    isActive: true,
  });

  const load = useCallback(async () => {
    try {
      setError("");
      const res = await fetch(`/api/competitors/${id}`);
      if (!res.ok) {
        setError("Competitor not found");
        return;
      }
      setCompetitor((await res.json()) as CompetitorDetail);
    } catch {
      setError("Failed to load competitor");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  useCrmSync(["competitor", "opportunity"], load);

  const openEdit = () => {
    if (!competitor) return;
    setFormError("");
    setForm({
      name: competitor.name,
      brandsCarried: competitor.brandsCarried || "",
      typicalPricing: competitor.typicalPricing || "",
      website: competitor.website || "",
      notes: competitor.notes || "",
      isActive: competitor.isActive,
    });
    setEditOpen(true);
  };

  const saveEdit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!competitor) return;
    setSaving(true);
    setFormError("");
    try {
      const res = await fetch(`/api/competitors/${competitor.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, version: competitor.version }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFormError(data.error || "Failed to update competitor");
        if (res.status === 409) await load();
        return;
      }
      toast.success("Competitor updated");
      notifyCrmMutation(["competitor", "opportunity"]);
      setEditOpen(false);
      await load();
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!competitor) return;
    setDeleteOpen(false);
    const res = await fetch(`/api/competitors/${competitor.id}`, { method: "DELETE" });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      toast.error(data.error || "Failed to remove competitor");
      return;
    }
    toast.success("Competitor removed");
    notifyCrmMutation(["competitor", "opportunity"]);
    router.push("/competitors");
  };

  if (loading) {
    return (
      <div className="page page-center">
        <LoadingState message="Loading competitor…" />
      </div>
    );
  }

  if (error || !competitor) {
    return (
      <div className="page page-center">
        <ErrorBanner message={error || "Competitor not found"}>
          <Link href="/competitors" className="btn btn-secondary btn-sm">
            Back to Competitors
          </Link>
        </ErrorBanner>
      </div>
    );
  }

  return (
    <div className="page">
      <div className="mb-2">
        <Link href="/competitors" className="inline-flex items-center gap-1 text-[12px] text-brand hover:underline">
          <ArrowLeft size={13} /> Competitors
        </Link>
      </div>

      <PageHeader
        title={competitor.name}
        subtitle={competitor.brandsCarried || "Competitor intelligence profile"}
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={openEdit}>
              <Pencil size={13} /> Edit
            </Button>
            <Button variant="ghost" size="sm" className="text-danger" onClick={() => setDeleteOpen(true)}>
              <Trash2 size={13} /> Remove
            </Button>
          </>
        }
      />

      <HighlightsPanel
        items={[
          { label: "Status", value: competitor.isActive ? "Active" : "Inactive" },
          { label: "Brands Carried", value: competitor.brandsCarried || "—" },
          { label: "Typical Pricing", value: competitor.typicalPricing || "—" },
          { label: "Linked Opportunities", value: String(competitor.opportunities.length) },
        ]}
      />

      <div className="page-scroll mt-4">
        <section className="mb-4 rounded-md border border-line bg-white p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-1.5 text-[13px] font-semibold text-ink">
              <Award size={14} className="text-brand" /> Profile
            </h2>
            <Badge color={competitor.isActive ? "green" : "gray"}>
              {competitor.isActive ? "Active" : "Inactive"}
            </Badge>
          </div>
          <dl className="grid grid-cols-1 gap-4 text-[13px] sm:grid-cols-2">
            <div>
              <dt className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">Website</dt>
              <dd className="mt-0.5 font-medium text-ink">
                {competitor.website ? (
                  <a href={competitor.website} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-brand hover:underline">
                    {competitor.website} <ExternalLink size={12} />
                  </a>
                ) : (
                  "—"
                )}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">Typical Pricing</dt>
              <dd className="mt-0.5 font-medium text-ink">{competitor.typicalPricing || "—"}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">Notes</dt>
              <dd className="mt-1 whitespace-pre-wrap text-[13px] text-ink">{competitor.notes || "No notes yet."}</dd>
            </div>
          </dl>
        </section>

        <section className="rounded-md border border-line bg-white p-4">
          <h2 className="mb-3 flex items-center gap-1.5 text-[13px] font-semibold text-ink">
            <Target size={14} className="text-brand" /> Competing Opportunities ({competitor.opportunities.length})
          </h2>
          {competitor.opportunities.length === 0 ? (
            <p className="text-[12px] text-ink-muted">No opportunities are currently tagged with this competitor.</p>
          ) : (
            <Table columns={["Account", "Type", "Stage", "Priority", "Est. Value", "Outcome Reason"]}>
              {competitor.opportunities.map((opp) => (
                <tr key={opp.id}>
                  <td className="font-medium">
                    <Link href={`/opportunities/${opp.id}`} className="text-brand hover:underline">
                      {opp.company?.name || "Opportunity"}
                    </Link>
                  </td>
                  <td className="whitespace-nowrap">{LEAD_TYPE_LABELS[opp.type] || opp.type}</td>
                  <td className="whitespace-nowrap"><Badge color="blue">{opp.status}</Badge></td>
                  <td className="whitespace-nowrap">{opp.priority}</td>
                  <td className="whitespace-nowrap">{fmtMoney(opp.estimatedValue)}</td>
                  <td className="text-ink-muted">{opp.outcomeReason || "—"}</td>
                </tr>
              ))}
            </Table>
          )}
        </section>
      </div>

      <Modal open={editOpen} title="Edit Competitor" onClose={() => setEditOpen(false)}>
        <form onSubmit={saveEdit}>
          <ErrorBanner message={formError} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="Name" required>
              <input required className="w-full" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </FormField>
            <FormField label="Website">
              <input className="w-full" value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} />
            </FormField>
            <FormField label="Brands Carried" span={2}>
              <input className="w-full" value={form.brandsCarried} onChange={(e) => setForm({ ...form, brandsCarried: e.target.value })} />
            </FormField>
            <FormField label="Typical Pricing" span={2}>
              <input className="w-full" value={form.typicalPricing} onChange={(e) => setForm({ ...form, typicalPricing: e.target.value })} />
            </FormField>
            <FormField label="Notes" span={2}>
              <textarea rows={3} className="w-full" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            </FormField>
            <label className="flex items-center gap-2 text-[12px] text-ink">
              <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />
              Active competitor
            </label>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setEditOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary" busy={saving}>Save changes</Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={deleteOpen}
        title="Remove competitor"
        message={`Remove "${competitor.name}" from the competitor register? Linked opportunities keep their history.`}
        confirmLabel="Remove"
        onCancel={() => setDeleteOpen(false)}
        onConfirm={remove}
      />
    </div>
  );
}
