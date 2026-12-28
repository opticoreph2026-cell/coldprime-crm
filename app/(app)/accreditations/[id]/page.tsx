"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, BadgeCheck, Building2, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  ACCREDITATION_STATUSES,
  ACCREDITATION_STATUS_LABELS,
} from "@/lib/enums";
import { notifyCrmMutation, useCrmSync } from "@/lib/crm-sync";
import type { Accreditation } from "@/lib/types";
import { HighlightsPanel } from "@/components/crm/highlights-panel";
import { RecordPath } from "@/components/crm/record-path";
import { ActivityFeed } from "@/components/crm/activity-feed";
import { DocumentsPanel } from "@/components/crm/documents-panel";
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

const PATH_STAGES = [
  { key: "NOT_STARTED", label: "Not Started" },
  { key: "DOCUMENTS_SUBMITTED", label: "Documents Submitted" },
  { key: "UNDER_REVIEW", label: "Under Review" },
  { key: "ACCREDITED", label: "Accredited" },
];

type StatusAction = {
  to: string;
  label: string;
  variant?: "primary" | "secondary" | "danger";
  confirm?: string;
};

const STATUS_ACTIONS: StatusAction[] = [
  { to: "DOCUMENTS_SUBMITTED", label: "Submit Documents", variant: "secondary" },
  { to: "UNDER_REVIEW", label: "Mark Under Review", variant: "secondary" },
  {
    to: "ACCREDITED",
    label: "Mark Accredited",
    variant: "primary",
    confirm: "Mark this accreditation as Accredited?",
  },
  {
    to: "REJECTED",
    label: "Reject",
    variant: "danger",
    confirm: "Mark this accreditation as Rejected?",
  },
  {
    to: "NOT_STARTED",
    label: "Reset",
    variant: "secondary",
    confirm: "Reset this accreditation back to Not Started?",
  },
];

const fmtDate = (value?: string | null) =>
  value
    ? new Date(value).toLocaleDateString("en-PH", {
        year: "numeric",
        month: "short",
        day: "numeric",
      })
    : "—";

const toDateInput = (value?: string | null) =>
  value ? String(value).slice(0, 10) : "";

function statusColor(status: string): "green" | "red" | "yellow" | "blue" | "gray" {
  if (status === "ACCREDITED") return "green";
  if (status === "REJECTED") return "red";
  if (status === "UNDER_REVIEW") return "yellow";
  if (status === "DOCUMENTS_SUBMITTED") return "blue";
  return "gray";
}

export default function AccreditationDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [accreditation, setAccreditation] = useState<Accreditation | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmChange, setConfirmChange] = useState<{
    status: string;
    message: string;
  } | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [form, setForm] = useState({
    status: "NOT_STARTED",
    submittedAt: "",
    decisionAt: "",
    notes: "",
  });
  const [formError, setFormError] = useState("");

  const load = useCallback(async () => {
    try {
      setError("");
      const res = await fetch(`/api/accreditations/${id}`);
      if (!res.ok) {
        setError("Accreditation not found");
        return;
      }
      setAccreditation((await res.json()) as Accreditation);
    } catch {
      setError("Failed to load accreditation");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  useCrmSync(["accreditation", "company", "opportunity", "status", "notification"], load);

  const changeStatus = async (status: string) => {
    if (!accreditation) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/accreditations/${accreditation.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status,
          ...(accreditation.version !== undefined ? { version: accreditation.version } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 409 && data.code === "CONFLICT") {
          toast.error(data.error || "Accreditation was modified by another user. Reloading latest data.");
          await load();
        } else {
          toast.error(data.error || "Failed to update status");
        }
        return;
      }
      toast.success(
        data.companyPromoted
          ? `Status updated to ${ACCREDITATION_STATUS_LABELS[status] || status} · Company promoted to Active`
          : `Status updated to ${ACCREDITATION_STATUS_LABELS[status] || status}`
      );
      notifyCrmMutation(["accreditation", "company", "opportunity", "dashboard", "notification"]);
      await load();
    } catch {
      toast.error("Network error while updating status");
    } finally {
      setSaving(false);
    }
  };

  const openEdit = () => {
    if (!accreditation) return;
    setForm({
      status: accreditation.status,
      submittedAt: toDateInput(accreditation.submittedAt),
      decisionAt: toDateInput(accreditation.decisionAt),
      notes: accreditation.notes || "",
    });
    setFormError("");
    setEditOpen(true);
  };

  const saveEdit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!accreditation) return;
    setSaving(true);
    setFormError("");
    try {
      const res = await fetch(`/api/accreditations/${accreditation.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: form.status,
          submittedAt: form.submittedAt || null,
          decisionAt: form.decisionAt || null,
          notes: form.notes,
          ...(accreditation.version !== undefined ? { version: accreditation.version } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 409 && data.code === "CONFLICT") {
          setFormError(
            data.error || "This accreditation was modified by another user. Reloading latest data."
          );
          await load();
          return;
        }
        const firstField = data.fields ? Object.values(data.fields)[0] : null;
        setFormError(String(firstField || data.error || "Failed to save accreditation"));
        return;
      }
      toast.success(
        data.companyPromoted
          ? "Accreditation updated · Company promoted to Active"
          : "Accreditation updated"
      );
      notifyCrmMutation(["accreditation", "company", "opportunity", "dashboard", "notification"]);
      setEditOpen(false);
      await load();
    } catch {
      setFormError("Network error while saving accreditation");
    } finally {
      setSaving(false);
    }
  };

  const deleteAccreditation = async () => {
    if (!accreditation) return;
    setDeleteOpen(false);
    const res = await fetch(`/api/accreditations/${accreditation.id}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      toast.error(data.error || "Failed to delete accreditation");
      return;
    }
    toast.success("Accreditation deleted");
    notifyCrmMutation(["accreditation", "company", "opportunity", "dashboard"]);
    router.push("/accreditations");
  };

  if (loading) {
    return (
      <div className="page page-center">
        <LoadingState message="Loading accreditation…" />
      </div>
    );
  }

  if (error || !accreditation) {
    return (
      <div className="page page-center">
        <ErrorBanner message={error || "Accreditation not found"}>
          <Link href="/accreditations" className="btn btn-secondary btn-sm">
            Back to Accreditations
          </Link>
        </ErrorBanner>
      </div>
    );
  }

  const companyName = accreditation.company?.name || "Accreditation";
  const isRejected = accreditation.status === "REJECTED";
  const availableActions = STATUS_ACTIONS.filter(
    (action) => action.to !== accreditation.status
  );

  return (
    <div className="page">
      <div className="mb-2">
        <Link
          href="/accreditations"
          className="inline-flex items-center gap-1 text-[12px] text-brand hover:underline"
        >
          <ArrowLeft size={13} /> Accreditations
        </Link>
      </div>

      <PageHeader
        title={`Accreditation — ${companyName}`}
        subtitle={ACCREDITATION_STATUS_LABELS[accreditation.status] || accreditation.status}
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={openEdit}>
              <Pencil size={13} /> Edit
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="text-danger"
              onClick={() => setDeleteOpen(true)}
            >
              <Trash2 size={13} /> Delete
            </Button>
          </>
        }
      />

      <ErrorBanner message={error} />

      <HighlightsPanel
        items={[
          {
            label: "Status",
            value: ACCREDITATION_STATUS_LABELS[accreditation.status] || accreditation.status,
            valueClassName:
              accreditation.status === "ACCREDITED"
                ? "text-success"
                : accreditation.status === "REJECTED"
                  ? "text-danger"
                  : "text-ink",
          },
          { label: "Submitted", value: fmtDate(accreditation.submittedAt) },
          { label: "Decision", value: fmtDate(accreditation.decisionAt) },
          { label: "Updated", value: fmtDate(accreditation.updatedAt) },
        ]}
      />

      <div className="mt-4">
        <RecordPath
          title="Accreditation Path"
          stages={PATH_STAGES}
          currentStageKey={accreditation.status}
          terminalBadge={isRejected ? { label: "Rejected", color: "red" } : null}
        />
      </div>

      <div className="page-scroll">
        <div className="mb-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
          <section className="rounded-md border border-line bg-white p-4 lg:col-span-2">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-1.5 text-[13px] font-semibold text-ink">
                <BadgeCheck size={15} className="text-brand" /> Accreditation details
              </h2>
              <Badge color={statusColor(accreditation.status)}>
                {ACCREDITATION_STATUS_LABELS[accreditation.status] || accreditation.status}
              </Badge>
            </div>
            <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-[13px] sm:grid-cols-2">
              <div>
                <dt className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                  Company
                </dt>
                <dd className="mt-0.5 font-medium text-ink">
                  <Link
                    href={`/companies/${accreditation.companyId}`}
                    className="inline-flex items-center gap-1 text-brand hover:underline"
                  >
                    <Building2 size={13} /> {companyName}
                  </Link>
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                  Client type
                </dt>
                <dd className="mt-0.5 font-medium text-ink">
                  {accreditation.company?.type || "—"}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                  Submitted
                </dt>
                <dd className="mt-0.5 font-medium text-ink">
                  {fmtDate(accreditation.submittedAt)}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                  Decision
                </dt>
                <dd className="mt-0.5 font-medium text-ink">
                  {fmtDate(accreditation.decisionAt)}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                  Created
                </dt>
                <dd className="mt-0.5 font-medium text-ink">
                  {fmtDate(accreditation.createdAt)}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                  Last updated
                </dt>
                <dd className="mt-0.5 font-medium text-ink">
                  {fmtDate(accreditation.updatedAt)}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                  Notes
                </dt>
                <dd className="mt-1 whitespace-pre-wrap text-[13px] leading-relaxed text-ink">
                  {accreditation.notes || "No notes yet."}
                </dd>
              </div>
            </dl>
          </section>

          <section className="rounded-md border border-line bg-white p-4">
            <h2 className="mb-2 text-[13px] font-semibold text-ink">Update status</h2>
            <p className="mb-3 text-[12px] text-ink-muted">
              Progression: Not Started → Documents Submitted → Under Review → Accredited / Rejected.
              Timestamps are recorded automatically.
            </p>
            <div className="flex flex-wrap gap-2">
              {availableActions.map((action) => (
                <Button
                  key={action.to}
                  variant={action.variant ?? "secondary"}
                  size="sm"
                  disabled={saving}
                  onClick={() =>
                    action.confirm
                      ? setConfirmChange({ status: action.to, message: action.confirm })
                      : changeStatus(action.to)
                  }
                >
                  {action.label}
                </Button>
              ))}
            </div>
          </section>
        </div>

        <section className="mb-4 rounded-md border border-line bg-white p-4">
          <h2 className="mb-3 text-[13px] font-semibold text-ink">Activity timeline</h2>
          <ActivityFeed
            accreditationId={accreditation.id}
            companyId={accreditation.companyId}
            activities={accreditation.activities ?? []}
            onCreated={load}
            emptyMessage="No activities logged for this accreditation yet."
          />
        </section>

        <DocumentsPanel
          documents={accreditation.documents ?? []}
          filters={{ accreditationId: accreditation.id }}
          onChanged={load}
          defaultCategory="Accreditation Form"
          emptyMessage="No documents attached to this accreditation yet."
        />
      </div>

      <Modal
        open={editOpen}
        title="Edit Accreditation"
        onClose={() => setEditOpen(false)}
      >
        <form onSubmit={saveEdit}>
          <ErrorBanner message={formError} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="Status">
              <select
                className="w-full"
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
              >
                {ACCREDITATION_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {ACCREDITATION_STATUS_LABELS[status] || status}
                  </option>
                ))}
              </select>
            </FormField>
            <div />
            <FormField label="Submitted Date">
              <input
                type="date"
                className="w-full"
                value={form.submittedAt}
                onChange={(e) => setForm({ ...form, submittedAt: e.target.value })}
              />
            </FormField>
            <FormField label="Decision Date">
              <input
                type="date"
                className="w-full"
                value={form.decisionAt}
                onChange={(e) => setForm({ ...form, decisionAt: e.target.value })}
              />
            </FormField>
            <FormField label="Notes" span={2}>
              <textarea
                rows={3}
                className="w-full"
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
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
        open={confirmChange !== null}
        title="Confirm accreditation change"
        message={confirmChange?.message || ""}
        confirmLabel="Continue"
        danger={confirmChange?.status === "REJECTED" || confirmChange?.status === "NOT_STARTED"}
        busy={saving}
        onCancel={() => setConfirmChange(null)}
        onConfirm={async () => {
          if (confirmChange) await changeStatus(confirmChange.status);
          setConfirmChange(null);
        }}
      />

      <ConfirmDialog
        open={deleteOpen}
        title="Delete accreditation"
        message={`Delete this accreditation for "${companyName}"? Linked activities and documents will remain but lose this accreditation link.`}
        onCancel={() => setDeleteOpen(false)}
        onConfirm={deleteAccreditation}
      />
    </div>
  );
}
