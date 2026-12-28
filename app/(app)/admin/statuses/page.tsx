"use client";

import { useEffect, useState, useCallback } from "react";
import { useSession } from "next-auth/react";
import { ArrowDown, ArrowUp, Pencil, Plus } from "lucide-react";
import { notifyCrmMutation } from "@/lib/crm-sync";
import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  FormField,
  IntegerInput,
  LoadingState,
  Modal,
  NoticeBanner,
  PageHeader,
} from "@/components/ui";

type StatusRow = {
  id: string;
  name: string;
  type: string;
  isActive: boolean;
  sortOrder: number;
  semantic: string | null;
  probability: number | null;
};

const TYPES = [
  { type: "company", label: "Company Statuses", singular: "status" },
  { type: "opportunity", label: "Opportunity Statuses", singular: "status" },
  { type: "lead", label: "Lead (Inquiry) Statuses", singular: "status" },
  { type: "project", label: "Project Statuses", singular: "status" },
  { type: "activity", label: "Activity Types", singular: "type" },
  { type: "industry", label: "Industries", singular: "industry" },
];

const SEMANTICS = [
  { value: "", label: "Not set" },
  { value: "open", label: "Open / in progress" },
  { value: "won", label: "Won" },
  { value: "lost", label: "Lost" },
  { value: "disqualified", label: "Disqualified" },
  { value: "nurture", label: "Nurture" },
  { value: "on_hold", label: "On hold" },
  { value: "converted", label: "Converted" },
];

const hasSemantics = (type: string) => type === "opportunity" || type === "lead";

export default function StatusesAdminPage() {
  const { data: session, status: sessionStatus } = useSession();
  const role = session?.user?.role;
  const isAdmin = role === "HEAD_ADMIN" || role === "BRANCH_ADMIN";

  const [activeType, setActiveType] = useState("company");
  const [rows, setRows] = useState<StatusRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [showAdd, setShowAdd] = useState(false);
  const [addName, setAddName] = useState("");
  const [addSemantic, setAddSemantic] = useState("");
  const [addProbability, setAddProbability] = useState("");
  const [editing, setEditing] = useState<StatusRow | null>(null);
  const [editName, setEditName] = useState("");
  const [editSemantic, setEditSemantic] = useState("");
  const [editProbability, setEditProbability] = useState("");
  const [deactivating, setDeactivating] = useState<StatusRow | null>(null);
  const [busy, setBusy] = useState(false);

  const meta = TYPES.find((t) => t.type === activeType) || TYPES[0];

  const fetchRows = useCallback(async () => {
    if (!isAdmin) return;
    try {
      setError("");
      const res = await fetch(`/api/status-definitions?type=${activeType}&all=1`);
      const data = await res.json();
      if (Array.isArray(data)) setRows(data);
      else setError(data.error || "Failed to load statuses");
    } catch {
      setError("Failed to load statuses");
    } finally {
      setLoading(false);
    }
  }, [activeType, isAdmin]);

  useEffect(() => { fetchRows(); }, [fetchRows]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/status-definitions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: addName,
          type: activeType,
          ...(hasSemantics(activeType)
            ? {
                semantic: addSemantic || null,
                probability: addProbability === "" ? null : Number(addProbability),
              }
            : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to add status");
      } else {
        setShowAdd(false);
        setAddName("");
        setAddSemantic("");
        setAddProbability("");
        setNotice(`Added "${addName}"`);
        notifyCrmMutation(["status", "opportunity", "lead", "company", "dashboard"]);
        fetchRows();
      }
    } catch {
      setError("Network error");
    } finally {
      setBusy(false);
    }
  };

  const handleRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/status-definitions/${editing.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editName,
          ...(hasSemantics(activeType)
            ? {
                semantic: editSemantic || null,
                probability: editProbability === "" ? null : Number(editProbability),
              }
            : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to rename");
      } else {
        setEditing(null);
        setNotice(`Renamed "${editing.name}" to "${editName}" — existing records were updated.`);
        notifyCrmMutation(["status", "opportunity", "lead", "company", "dashboard"]);
        fetchRows();
      }
    } catch {
      setError("Network error");
    } finally {
      setBusy(false);
    }
  };

  const handleSetActive = async (row: StatusRow, isActive: boolean) => {
    setError("");
    try {
      const res = await fetch(`/api/status-definitions/${row.id}`, {
        method: isActive ? "PUT" : "DELETE",
        headers: { "Content-Type": "application/json" },
        ...(isActive && { body: JSON.stringify({ isActive: true }) }),
      });
      const data = await res.json();
      if (!res.ok) setError(data.error || "Failed to update");
      else {
        setNotice(isActive ? `Restored "${row.name}"` : `Deactivated "${row.name}"`);
        notifyCrmMutation(["status", "opportunity", "lead", "company", "dashboard"]);
      }
      fetchRows();
    } catch {
      setError("Network error");
    }
  };

  const move = async (index: number, dir: -1 | 1) => {
    const next = [...rows];
    const target = index + dir;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    setRows(next);
    setError("");
    try {
      const res = await fetch("/api/status-definitions/reorder", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: activeType, ids: next.map((r) => r.id) }),
      });
      if (!res.ok) {
        const data = await res.json();
        setError(data.error || "Failed to save order");
        fetchRows();
      } else {
        notifyCrmMutation(["status", "opportunity", "lead", "company", "dashboard"]);
      }
    } catch {
      setError("Network error");
      fetchRows();
    }
  };

  if (sessionStatus === "loading") {
    return (
      <div className="page">
        <PageHeader title="Statuses" subtitle="Pipeline statuses & dropdown values" />
        <p className="text-ink-muted">Loading…</p>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="page">
        <PageHeader title="Statuses" subtitle="Pipeline statuses & dropdown values" />
        <ErrorBanner message="Only administrators can manage statuses. Please ask a branch or head admin." />
      </div>
    );
  }

  const activeCount = rows.filter((r) => r.isActive).length;
  const inactiveCount = rows.length - activeCount;
  const isAllBranches = role === "HEAD_ADMIN" && !session?.user?.activeBranchId;

  return (
    <div className="page">
      <PageHeader
        title="Statuses"
        subtitle="Manage pipeline statuses and dropdown values"
        actions={
          <Button variant="primary" onClick={() => { setAddName(""); setShowAdd(true); }}>
            <Plus size={14} /> Add {meta.singular}
          </Button>
        }
      />

      <ErrorBanner message={error} />
      <NoticeBanner message={notice} />

      {isAllBranches && (
        <p className="mb-3 rounded-md border border-line bg-[#f8f8f7] px-3 py-2 text-[12px] text-ink-muted">
          Showing statuses for your home branch ({session?.user?.branchName ?? "home branch"}). Use the branch selector in
          the header to switch to another office and manage its statuses.
        </p>
      )}

      <div className="mb-3 flex flex-wrap gap-2">
        {TYPES.map((t) => (
          <Button key={t.type} variant={t.type === activeType ? "primary" : "secondary"} onClick={() => { setActiveType(t.type); setNotice(""); setError(""); }}>
            {t.label}
          </Button>
        ))}
      </div>

      <div className="mb-3 flex gap-4 text-[12px]">
        <span className="text-[#2e844a] font-medium">{activeCount} active</span>
        <span className="text-[#5c5c5c]">{inactiveCount} inactive</span>
        <span className="ml-auto text-[#5c5c5c]">
          {activeType === "activity"
            ? "Activity types feed weekly report KPIs (Calls, Meetings, Site Visits, Quotations Sent, Follow-Ups)."
            : "Inactive values stay visible on existing records but leave the dropdowns."}
        </span>
      </div>

      <div className="page-scroll">
        {loading ? (
          <LoadingState message="Loading statuses…" />
        ) : rows.length === 0 ? (
          <EmptyState message={`No ${meta.label.toLowerCase()} yet — add the first ${meta.singular}.`} />
        ) : (
          <div className="overflow-hidden rounded-md border border-line bg-white">
            {rows.map((row, i) => (
              <div
                key={row.id} className={`flex items-center gap-2 border-b border-[#ecebea] px-3 py-2 last:border-b-0 ${!row.isActive ? "opacity-75" : ""}`}
              >
                <span className="w-6 text-right text-[11px] font-bold text-ink-muted">{i + 1}</span>
                <span
                  className={`flex-1 text-[12px] font-medium ${row.isActive ? "text-ink" : "text-ink-muted line-through"}`}
                >
                  {row.name}
                </span>
                {hasSemantics(activeType) && (
                  <Badge color={row.semantic ? "blue" : "gray"}>{row.semantic || "no semantic"}</Badge>
                )}
                {hasSemantics(activeType) && row.probability !== null && (
                  <span className="text-[11px] text-ink-muted">{row.probability}%</span>
                )}
                <Badge color={row.isActive ? "green" : "gray"}>{row.isActive ? "Active" : "Inactive"}</Badge>
                <Button variant="ghost" size="sm" disabled={i === 0} onClick={() => move(i, -1)} title="Move up">
                  <ArrowUp size={13} />
                </Button>
                <Button variant="ghost" size="sm" disabled={i === rows.length - 1} onClick={() => move(i, 1)} title="Move down">
                  <ArrowDown size={13} />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setEditing(row);
                    setEditName(row.name);
                    setEditSemantic(row.semantic || "");
                    setEditProbability(row.probability === null ? "" : String(row.probability));
                    setError("");
                  }}
                >
                  <Pencil size={12} /> Edit
                </Button>
                {row.isActive ? (
                  <Button variant="ghost" size="sm" className="text-danger" onClick={() => setDeactivating(row)}>Deactivate</Button>
                ) : (
                  <Button variant="ghost" size="sm" onClick={() => handleSetActive(row, true)}>Restore</Button>
                )}
              </div>
            ))}
          </div>
        )}

        <section className="mt-5 rounded-md border border-line bg-white p-4">
          <h2 className="text-[13px] font-semibold text-ink">System Workflow Lifecycles (Read-Only Reference)</h2>
          <p className="mt-0.5 text-[12px] text-ink-muted">
            These object lifecycles drive automated transitions, linter gates, and company promotions and remain fixed across branches.
          </p>
          <div className="mt-3 grid grid-cols-1 gap-3 text-[12px] sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded border border-[#ecebea] bg-[#fafaf9] p-3">
              <div className="font-semibold text-ink">Accreditation Status</div>
              <div className="mt-1 text-ink-muted">
                Not Started → Documents Submitted → Under Review → Accredited / Rejected
              </div>
            </div>
            <div className="rounded border border-[#ecebea] bg-[#fafaf9] p-3">
              <div className="font-semibold text-ink">Quotation Status</div>
              <div className="mt-1 text-ink-muted">
                DRAFT → IN_REVIEW → ISSUED → ACCEPTED / SUPERSEDED / CANCELLED
              </div>
            </div>
            <div className="rounded border border-[#ecebea] bg-[#fafaf9] p-3">
              <div className="font-semibold text-ink">Activity Task Status</div>
              <div className="mt-1 text-ink-muted">Open → In Progress → Completed / Cancelled</div>
            </div>
            <div className="rounded border border-[#ecebea] bg-[#fafaf9] p-3">
              <div className="font-semibold text-ink">Contact Status</div>
              <div className="mt-1 text-ink-muted">Active · Inactive</div>
            </div>
          </div>
        </section>
      </div>

      <Modal open={showAdd} title={`Add ${meta.singular}`} onClose={() => setShowAdd(false)}>
        <form onSubmit={handleAdd}>
          <FormField label="Name" required>
            <input autoFocus required value={addName} onChange={(e) => setAddName(e.target.value)} placeholder="e.g. Qualified" className="w-full" />
          </FormField>
          {hasSemantics(activeType) && (
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <FormField label="Semantic">
                <select
                  className="w-full"
                  value={addSemantic}
                  onChange={(e) => setAddSemantic(e.target.value)}
                >
                  {SEMANTICS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </FormField>
              <FormField label="Probability (%)">
                <IntegerInput
                  min={0}
                  max={100}
                  value={addProbability}
                  onChange={setAddProbability}
                />
              </FormField>
            </div>
          )}
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setShowAdd(false)} disabled={busy}>Cancel</Button>
            <Button type="submit" variant="primary" busy={busy}>Add</Button>
          </div>
        </form>
      </Modal>

      <Modal open={editing !== null} title={`Edit ${meta.singular}`} onClose={() => setEditing(null)}>
        <form onSubmit={handleRename}>
          <FormField label="Name" required>
            <input autoFocus required value={editName} onChange={(e) => setEditName(e.target.value)} className="w-full" />
          </FormField>
          {hasSemantics(activeType) && (
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <FormField label="Semantic">
                <select
                  className="w-full"
                  value={editSemantic}
                  onChange={(e) => setEditSemantic(e.target.value)}
                >
                  {SEMANTICS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </FormField>
              <FormField label="Probability (%)">
                <IntegerInput
                  min={0}
                  max={100}
                  value={editProbability}
                  onChange={setEditProbability}
                />
              </FormField>
            </div>
          )}
          <p className="mt-2 text-[11px] text-ink-muted">
            Existing records using this value will be updated to the new name. Semantics drive pipeline, win/loss and
            terminal logic; no code matches literal status names.
          </p>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setEditing(null)} disabled={busy}>Cancel</Button>
            <Button type="submit" variant="primary" busy={busy}>Save changes</Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={deactivating !== null}
        title={`Deactivate ${meta.singular}`}
        message={`"${deactivating?.name}" will be removed from dropdowns. Existing records keep the value. You can restore it later.`}
        confirmLabel="Deactivate"
        onCancel={() => setDeactivating(null)}
        onConfirm={async () => {
          if (deactivating) await handleSetActive(deactivating, false);
          setDeactivating(null);
        }}
      />
    </div>
  );
}
