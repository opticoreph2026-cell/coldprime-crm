"use client";

import { useEffect, useState, useCallback } from "react";
import { useSession } from "next-auth/react";
import { ArrowDown, ArrowUp, Pencil, Plus } from "lucide-react";
import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  FormField,
  LoadingState,
  Modal,
  NoticeBanner,
  PageHeader,
} from "@/components/ui";

type StatusRow = { id: string; name: string; type: string; isActive: boolean; sortOrder: number };

const TYPES = [
  { type: "company", label: "Company Statuses", singular: "status" },
  { type: "lead", label: "Opportunity Statuses", singular: "status" },
  { type: "project", label: "Project Statuses", singular: "status" },
  { type: "activity", label: "Activity Types", singular: "type" },
  { type: "industry", label: "Industries", singular: "industry" },
];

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
  const [editing, setEditing] = useState<StatusRow | null>(null);
  const [editName, setEditName] = useState("");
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
        body: JSON.stringify({ name: addName, type: activeType }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to add status");
      } else {
        setShowAdd(false);
        setAddName("");
        setNotice(`Added "${addName}"`);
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
        body: JSON.stringify({ name: editName }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to rename");
      } else {
        setEditing(null);
        setNotice(`Renamed "${editing.name}" to "${editName}" — existing records were updated.`);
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
      else setNotice(isActive ? `Restored "${row.name}"` : `Deactivated "${row.name}"`);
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
          Inactive values stay visible on existing records but leave the dropdowns.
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
                <Badge color={row.isActive ? "green" : "gray"}>{row.isActive ? "Active" : "Inactive"}</Badge>
                <Button variant="ghost" size="sm" disabled={i === 0} onClick={() => move(i, -1)} title="Move up">
                  <ArrowUp size={13} />
                </Button>
                <Button variant="ghost" size="sm" disabled={i === rows.length - 1} onClick={() => move(i, 1)} title="Move down">
                  <ArrowDown size={13} />
                </Button>
                <Button variant="ghost" size="sm" onClick={() => { setEditing(row); setEditName(row.name); setError(""); }}>
                  <Pencil size={12} /> Rename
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
      </div>

      <Modal open={showAdd} title={`Add ${meta.singular}`} onClose={() => setShowAdd(false)}>
        <form onSubmit={handleAdd}>
          <FormField label="Name" required>
            <input autoFocus required value={addName} onChange={(e) => setAddName(e.target.value)} placeholder="e.g. Qualified" className="w-full" />
          </FormField>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setShowAdd(false)} disabled={busy}>Cancel</Button>
            <Button type="submit" variant="primary" busy={busy}>Add</Button>
          </div>
        </form>
      </Modal>

      <Modal open={editing !== null} title={`Rename ${meta.singular}`} onClose={() => setEditing(null)}>
        <form onSubmit={handleRename}>
          <FormField label="Name" required>
            <input autoFocus required value={editName} onChange={(e) => setEditName(e.target.value)} className="w-full" />
          </FormField>
          <p className="mt-2 text-[11px] text-ink-muted">
            Existing records using this value will be updated to the new name.
          </p>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setEditing(null)} disabled={busy}>Cancel</Button>
            <Button type="submit" variant="primary" busy={busy}>Rename</Button>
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
