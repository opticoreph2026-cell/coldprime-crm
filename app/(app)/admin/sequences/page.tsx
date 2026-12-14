"use client";

import { useCallback, useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { Pencil, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import {
  Badge,
  Button,
  EmptyState,
  ErrorBanner,
  FormField,
  LoadingState,
  Modal,
  NoticeBanner,
  PageHeader,
  Table,
} from "@/components/ui";

type SequenceRow = {
  id: string;
  key: string;
  prefix: string;
  lastNumber: number;
  padWidth: number;
  description: string | null;
  updatedAt: string;
  nextNumber: string;
  branch: { id: string; name: string } | null;
};

function previewDocumentNumber(prefix: string, nextSeq: number, padWidth: number): string {
  const cleanPrefix = prefix.trim().toUpperCase();
  const safeWidth = Number.isFinite(padWidth) && padWidth >= 1 ? Math.min(8, Math.floor(padWidth)) : 4;
  const safeNum = Number.isFinite(nextSeq) && nextSeq >= 0 ? Math.floor(nextSeq) : 1;
  return `${cleanPrefix}${String(safeNum).padStart(safeWidth, "0")}`;
}

export default function SequencesAdminPage() {
  const { data: session, status: sessionStatus } = useSession();
  const isHeadAdmin = session?.user?.role === "HEAD_ADMIN";

  const [rows, setRows] = useState<SequenceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<SequenceRow | null>(null);
  const [prefix, setPrefix] = useState("");
  const [lastNumber, setLastNumber] = useState("");
  const [padWidth, setPadWidth] = useState("4");
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  const fetchSequences = useCallback(async () => {
    if (!isHeadAdmin) return;
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/admin/sequences");
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Failed to load document sequences");
        return;
      }
      setRows(Array.isArray(data.data) ? data.data : []);
    } catch {
      setError("Failed to load document sequences");
    } finally {
      setLoading(false);
    }
  }, [isHeadAdmin]);

  useEffect(() => {
    if (sessionStatus === "authenticated" && isHeadAdmin) {
      fetchSequences();
    } else if (sessionStatus === "authenticated") {
      setLoading(false);
    }
  }, [sessionStatus, isHeadAdmin, fetchSequences]);

  const openEdit = (row: SequenceRow) => {
    setFormError("");
    setEditing(row);
    setPrefix(row.prefix);
    setLastNumber(String(row.lastNumber));
    setPadWidth(String(row.padWidth));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setFormError("");

    const parsedLast = Number(lastNumber);
    const parsedPad = Number(padWidth);
    if (!Number.isInteger(parsedLast) || parsedLast < 0) {
      setFormError("Last issued number must be a non-negative integer.");
      return;
    }
    if (parsedLast < editing.lastNumber) {
      setFormError(`Counter can only move forward (current: ${editing.lastNumber}).`);
      return;
    }
    if (!Number.isInteger(parsedPad) || parsedPad < 1 || parsedPad > 8) {
      setFormError("Padding width must be between 1 and 8 digits.");
      return;
    }
    if (!prefix.trim()) {
      setFormError("Prefix is required.");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/admin/sequences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          key: editing.key,
          lastNumber: parsedLast,
          prefix: prefix.trim().toUpperCase(),
          padWidth: parsedPad,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const firstField = data.fields ? Object.values(data.fields)[0] : null;
        setFormError(String(firstField || data.error || "Failed to update sequence"));
        return;
      }
      toast.success(`Updated ${editing.key} (next: ${data.nextNumber})`);
      setEditing(null);
      fetchSequences();
    } catch {
      setFormError("Network error while updating sequence");
    } finally {
      setSaving(false);
    }
  };

  if (sessionStatus === "loading") {
    return (
      <div className="page">
        <PageHeader title="Number Sequences" subtitle="Atomic document number counters" />
        <LoadingState message="Checking permissions…" />
      </div>
    );
  }

  if (!isHeadAdmin) {
    return (
      <div className="page">
        <PageHeader title="Number Sequences" subtitle="Atomic document number counters" />
        <ErrorBanner message="Only Head Administrators can view or adjust global document numbering sequences." />
      </div>
    );
  }

  const parsedLastPreview = Number.isInteger(Number(lastNumber)) ? Number(lastNumber) : editing?.lastNumber ?? 0;
  const parsedPadPreview = Number.isInteger(Number(padWidth)) ? Number(padWidth) : editing?.padWidth ?? 4;
  const livePreview = editing
    ? previewDocumentNumber(prefix || editing.prefix, parsedLastPreview + 1, parsedPadPreview)
    : "";

  return (
    <div className="page">
      <PageHeader
        title="Number Sequences"
        subtitle="Manage starting and current counters for quotes and sequential documents"
        actions={
          <Button variant="secondary" onClick={fetchSequences} disabled={loading}>
            <RefreshCw size={13} /> Refresh
          </Button>
        }
      />

      <ErrorBanner message={error} />
      <NoticeBanner
        message="Sequence counters are strictly non-decreasing to guarantee unique document numbers under concurrent creation."
      />

      <div className="page-scroll">
        {loading ? (
          <LoadingState message="Loading document sequences…" />
        ) : rows.length === 0 && !error ? (
          <EmptyState message="No document sequences configured yet." />
        ) : (
          <Table columns={["Sequence Key", "Branch", "Prefix", "Last Issued #", "Padding", "Next Number", "Description", "Updated", "Actions"]}>
            {rows.map((seq) => (
              <tr key={seq.id} className="text-[12px]">
                <td className="font-mono text-xs font-medium text-ink">{seq.key}</td>
                <td className="text-ink-muted">{seq.branch?.name || "Global"}</td>
                <td className="font-mono text-xs text-ink">{seq.prefix}</td>
                <td className="font-mono text-xs text-ink">{seq.lastNumber}</td>
                <td className="text-ink-muted">{seq.padWidth} digits</td>
                <td>
                  <Badge color="green">{seq.nextNumber}</Badge>
                </td>
                <td className="text-ink-muted">{seq.description || "—"}</td>
                <td className="whitespace-nowrap text-ink-muted">
                  {new Date(seq.updatedAt).toLocaleDateString()}
                </td>
                <td className="whitespace-nowrap">
                  <Button variant="ghost" size="sm" onClick={() => openEdit(seq)}>
                    <Pencil size={12} /> Adjust
                  </Button>
                </td>
              </tr>
            ))}
          </Table>
        )}
      </div>

      <Modal
        open={Boolean(editing)}
        title={editing ? `Adjust Sequence: ${editing.key}` : "Adjust Sequence"}
        onClose={() => setEditing(null)}
        width={460}
      >
        <form onSubmit={handleSave}>
          <ErrorBanner message={formError} />
          <FormField label="Prefix" required>
            <input
              className="w-full font-mono uppercase"
              value={prefix}
              maxLength={16}
              onChange={(e) => setPrefix(e.target.value)}
              required
            />
          </FormField>
          <FormField
            label={`Last Issued Number (min ${editing?.lastNumber ?? 0})`}
            required
          >
            <input
              type="number"
              className="w-full font-mono"
              value={lastNumber}
              min={editing?.lastNumber ?? 0}
              max={9999999}
              onChange={(e) => setLastNumber(e.target.value)}
              required
            />
          </FormField>
          <FormField label="Zero-Pad Width (1–8 digits)" required>
            <input
              type="number"
              className="w-full font-mono"
              value={padWidth}
              min={1}
              max={8}
              onChange={(e) => setPadWidth(e.target.value)}
              required
            />
          </FormField>
          {editing && (
            <div className="mb-3 rounded border border-line bg-shell px-3 py-2 text-[12px] text-ink-muted">
              Next document number to issue:{" "}
              <span className="font-mono font-semibold text-ink">{livePreview}</span>
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" type="button" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" busy={saving}>
              Save Sequence
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
