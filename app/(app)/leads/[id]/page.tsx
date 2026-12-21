"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Building2,
  Mail,
  Phone,
  Target,
  Trash2,
  User,
} from "lucide-react";
import { toast } from "sonner";
import { LEAD_TYPE_LABELS } from "@/lib/enums";
import { notifyCrmMutation, useCrmSync } from "@/lib/crm-sync";
import type { Lead } from "@/lib/types";
import { HighlightsPanel } from "@/components/crm/highlights-panel";
import { ActivityFeed } from "@/components/crm/activity-feed";
import {
  Badge,
  Button,
  ConfirmDialog,
  ErrorBanner,
  LoadingState,
  PageHeader,
} from "@/components/ui";

const fmtDate = (value?: string | null) =>
  value
    ? new Date(value).toLocaleDateString("en-PH", {
        year: "numeric",
        month: "short",
        day: "numeric",
      })
    : "—";

function statusColor(semantic?: string | null): "green" | "red" | "yellow" | "blue" | "gray" {
  if (semantic === "converted" || semantic === "won") return "green";
  if (semantic === "disqualified" || semantic === "lost") return "red";
  if (semantic === "nurture") return "yellow";
  if (semantic === "open") return "blue";
  return "gray";
}

export default function LeadDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [lead, setLead] = useState<Lead | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [deleteOpen, setDeleteOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      setError("");
      const res = await fetch(`/api/leads/${id}`);
      if (!res.ok) {
        setError("Lead not found");
        return;
      }
      setLead((await res.json()) as Lead);
    } catch {
      setError("Failed to load lead");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  useCrmSync(["lead", "opportunity", "activity", "company", "status", "notification"], load);

  const deleteLead = async () => {
    if (!lead) return;
    setDeleteOpen(false);
    const res = await fetch(`/api/leads/${lead.id}`, { method: "DELETE" });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      toast.error(data.error || "Failed to delete lead");
      return;
    }
    toast.success("Lead deleted");
    notifyCrmMutation(["lead", "dashboard"]);
    router.push("/leads");
  };

  if (loading) {
    return (
      <div className="page page-center">
        <LoadingState message="Loading lead…" />
      </div>
    );
  }

  if (error || !lead) {
    return (
      <div className="page page-center">
        <ErrorBanner message={error || "Lead not found"}>
          <Link href="/leads" className="btn btn-secondary btn-sm">
            Back to Leads
          </Link>
        </ErrorBanner>
      </div>
    );
  }

  const title = lead.title || lead.contactName || lead.companyName || "Lead";
  const typeLabel = LEAD_TYPE_LABELS[lead.type] || lead.type;
  const companyName = lead.company?.name || lead.companyName || "—";
  const contactName = lead.contact
    ? `${lead.contact.firstName} ${lead.contact.lastName || ""}`.trim()
    : lead.contactName || "—";

  return (
    <div className="page">
      <div className="mb-2">
        <Link
          href="/leads"
          className="inline-flex items-center gap-1 text-[12px] text-brand hover:underline"
        >
          <ArrowLeft size={13} /> Leads
        </Link>
      </div>

      <PageHeader
        title={title}
        subtitle={`${typeLabel} · ${lead.status}`}
        actions={
          <Button
            variant="ghost"
            size="sm"
            className="text-danger"
            onClick={() => setDeleteOpen(true)}
          >
            <Trash2 size={13} /> Delete
          </Button>
        }
      />

      <ErrorBanner message={error} />

      <HighlightsPanel
        items={[
          { label: "Type", value: typeLabel },
          {
            label: "Status",
            value: lead.status,
            valueClassName:
              lead.semantic === "converted" || lead.semantic === "disqualified"
                ? lead.semantic === "disqualified"
                  ? "text-danger"
                  : "text-success"
                : "text-ink",
          },
          { label: "Priority", value: lead.priority },
          {
            label: "Date added",
            value: fmtDate(lead.dateAdded),
          },
        ]}
      />

      <div className="page-scroll mt-4">
        <div className="mb-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
          <section className="rounded-md border border-line bg-white p-4 lg:col-span-2">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-[13px] font-semibold text-ink">Lead details</h2>
              <Badge color={statusColor(lead.semantic)}>{lead.status}</Badge>
            </div>
            <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-[13px] sm:grid-cols-2">
              <div>
                <dt className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                  Company
                </dt>
                <dd className="mt-0.5 flex items-center gap-2 font-medium text-ink">
                  <Building2 size={14} className="shrink-0 text-ink-muted" />
                  {lead.company ? (
                    <Link
                      href={`/companies/${lead.company.id}`}
                      className="text-brand hover:underline"
                    >
                      {lead.company.name}
                    </Link>
                  ) : (
                    <span>{companyName}</span>
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                  Contact
                </dt>
                <dd className="mt-0.5 flex items-center gap-2 font-medium text-ink">
                  <User size={14} className="shrink-0 text-ink-muted" />
                  {lead.contact ? (
                    <Link
                      href={`/contacts/${lead.contact.id}`}
                      className="text-brand hover:underline"
                    >
                      {contactName}
                    </Link>
                  ) : (
                    <span>{contactName}</span>
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                  Email
                </dt>
                <dd className="mt-0.5 flex items-center gap-2 font-medium text-ink">
                  <Mail size={14} className="shrink-0 text-ink-muted" />
                  <span className="truncate">
                    {lead.email || lead.contact?.email || lead.company?.email || "—"}
                  </span>
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                  Phone
                </dt>
                <dd className="mt-0.5 flex items-center gap-2 font-medium text-ink">
                  <Phone size={14} className="shrink-0 text-ink-muted" />
                  <span>
                    {lead.phone ||
                      lead.contact?.mobile ||
                      lead.company?.mobile1 ||
                      "—"}
                  </span>
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                  Source
                </dt>
                <dd className="mt-0.5 font-medium text-ink">{lead.source || "—"}</dd>
              </div>
              <div>
                <dt className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                  Assigned to
                </dt>
                <dd className="mt-0.5 font-medium text-ink">{lead.assignedTo || "—"}</dd>
              </div>
              {lead.probability !== undefined && lead.probability !== null && (
                <div>
                  <dt className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                    Probability
                  </dt>
                  <dd className="mt-0.5 font-medium text-ink">{lead.probability}%</dd>
                </div>
              )}
              {lead.disqualificationReason && (
                <div>
                  <dt className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                    Disqualification reason
                  </dt>
                  <dd className="mt-0.5 font-medium text-ink">
                    {lead.disqualificationReason}
                  </dd>
                </div>
              )}
              {lead.disqualificationNotes && (
                <div className="sm:col-span-2">
                  <dt className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                    Disqualification notes
                  </dt>
                  <dd className="mt-1 whitespace-pre-wrap text-[13px] text-ink">
                    {lead.disqualificationNotes}
                  </dd>
                </div>
              )}
              <div className="sm:col-span-2">
                <dt className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                  Notes
                </dt>
                <dd className="mt-1 whitespace-pre-wrap text-[13px] leading-relaxed text-ink">
                  {lead.notes || "No notes yet."}
                </dd>
              </div>
            </dl>
          </section>

          <section className="rounded-md border border-line bg-white p-4">
            <h2 className="mb-3 flex items-center gap-1.5 text-[13px] font-semibold text-ink">
              <Target size={14} className="text-brand" /> Conversion
            </h2>
            <dl className="space-y-3 text-[13px]">
              <div>
                <dt className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                  Status
                </dt>
                <dd className="mt-0.5 font-medium text-ink">
                  {lead.convertedAt || lead.convertedOpportunityId
                    ? "Converted"
                    : "Not converted"}
                </dd>
              </div>
              {lead.convertedAt && (
                <div>
                  <dt className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                    Converted on
                  </dt>
                  <dd className="mt-0.5 font-medium text-ink">{fmtDate(lead.convertedAt)}</dd>
                </div>
              )}
              {lead.convertedOpportunityId && (
                <div>
                  <dt className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                    Opportunity
                  </dt>
                  <dd className="mt-0.5">
                    <Link
                      href={`/opportunities/${lead.convertedOpportunityId}`}
                      className="font-medium text-brand hover:underline"
                    >
                      {lead.convertedOpportunity
                        ? `${LEAD_TYPE_LABELS[lead.convertedOpportunity.type] || lead.convertedOpportunity.type} · ${lead.convertedOpportunity.status}`
                        : "View opportunity"}
                    </Link>
                  </dd>
                </div>
              )}
              {lead.convertedCompanyId && (
                <div>
                  <dt className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                    Converted account
                  </dt>
                  <dd className="mt-0.5">
                    <Link
                      href={`/companies/${lead.convertedCompanyId}`}
                      className="font-medium text-brand hover:underline"
                    >
                      View company
                    </Link>
                  </dd>
                </div>
              )}
              {lead.convertedContactId && (
                <div>
                  <dt className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                    Converted contact
                  </dt>
                  <dd className="mt-0.5">
                    <Link
                      href={`/contacts/${lead.convertedContactId}`}
                      className="font-medium text-brand hover:underline"
                    >
                      View contact
                    </Link>
                  </dd>
                </div>
              )}
            </dl>
          </section>
        </div>

        <section className="rounded-md border border-line bg-white p-4">
          <h2 className="mb-3 text-[13px] font-semibold text-ink">Activity timeline</h2>
          <ActivityFeed
            leadId={lead.id}
            companyId={lead.company?.id || undefined}
            activities={lead.activities ?? []}
            onCreated={load}
            emptyMessage="No activities logged for this lead yet."
          />
        </section>
      </div>

      <ConfirmDialog
        open={deleteOpen}
        title="Delete lead"
        message={`Delete "${title}"? This cannot be undone.`}
        onCancel={() => setDeleteOpen(false)}
        onConfirm={deleteLead}
      />
    </div>
  );
}
