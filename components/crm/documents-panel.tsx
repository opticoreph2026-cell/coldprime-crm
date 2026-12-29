"use client";

import { useState } from "react";
import { ExternalLink, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { DOCUMENT_CATEGORIES } from "@/lib/enums";
import { isSafeHttpUrl } from "@/lib/validations/document";
import type { Document } from "@/lib/types";
import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  FormField,
  Table,
} from "@/components/ui";

export function DocumentsPanel({
  documents,
  filters,
  onChanged,
  defaultCategory = "Company Profile",
  emptyMessage = "No documents attached yet.",
}: {
  documents: Document[];
  filters: Record<string, string>;
  onChanged: () => void | Promise<void>;
  defaultCategory?: string;
  emptyMessage?: string;
}) {
  const [form, setForm] = useState({ category: defaultCategory, fileName: "", fileUrl: "" });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);

  const addDocument = async () => {
    if (!form.fileName.trim() || !form.fileUrl.trim()) {
      setError("File name and URL are required.");
      return;
    }
    if (!isSafeHttpUrl(form.fileUrl)) {
      setError("File URL must start with http:// or https://.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/documents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...filters, ...form }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Failed to add document");
        return;
      }
      setForm({ category: defaultCategory, fileName: "", fileUrl: "" });
      toast.success("Document added");
      await onChanged();
    } catch {
      setError("Network error while adding document");
    } finally {
      setSaving(false);
    }
  };

  const removeDocument = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    const res = await fetch(`/api/documents/${target.id}`, { method: "DELETE" });
    if (res.ok) {
      toast.success("Document removed");
      await onChanged();
    } else {
      const data = await res.json().catch(() => ({}));
      toast.error(data.error || "Failed to remove document");
    }
  };

  return (
    <section className="rounded-lg border border-line bg-white p-4 shadow-[0_1px_2px_rgba(17,24,39,0.03)]">
      <h2 className="mb-3 text-[13px] font-semibold text-ink">Documents</h2>
      <div className="rounded-lg border border-line bg-canvas p-3">
        <div className="grid grid-cols-1 items-end gap-2 text-[12px] sm:grid-cols-[170px_1fr_1fr_auto]">
          <FormField label="Category">
            <select
              className="w-full"
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
            >
              {DOCUMENT_CATEGORIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </FormField>
          <FormField label="File Name">
            <input
              className="w-full"
              value={form.fileName}
              onChange={(e) => setForm({ ...form, fileName: e.target.value })}
              placeholder="Company-Profile-2026.pdf"
            />
          </FormField>
          <FormField label="File URL">
            <input
              className="w-full"
              value={form.fileUrl}
              onChange={(e) => setForm({ ...form, fileUrl: e.target.value })}
              placeholder="https://..."
            />
          </FormField>
          <Button variant="primary" size="sm" busy={saving} onClick={addDocument}>
            Add Document
          </Button>
        </div>
        <ErrorBanner message={error} />
      </div>

      {documents.length === 0 ? (
        <div className="mt-3">
          <EmptyState message={emptyMessage} />
        </div>
      ) : (
        <div className="mt-3">
          <Table columns={["Category", "File", "Added", "Actions"]}>
            {documents.map((d) => (
              <tr key={d.id}>
                <td>
                  <Badge color="gray">{d.category}</Badge>
                </td>
                <td>
                  {isSafeHttpUrl(d.fileUrl) ? (
                    <a
                      href={d.fileUrl}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="inline-flex items-center gap-1 text-brand hover:underline"
                    >
                      {d.fileName}
                      <ExternalLink size={12} />
                    </a>
                  ) : (
                    <span className="text-ink-muted" title="Blocked non-HTTP(S) link">
                      {d.fileName} (invalid URL)
                    </span>
                  )}
                </td>
                <td className="whitespace-nowrap tabular-nums">
                  {new Date(d.createdAt).toLocaleDateString("en-PH")}
                </td>
                <td className="whitespace-nowrap">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-danger"
                    onClick={() => setDeleteTarget({ id: d.id, name: d.fileName })}
                  >
                    <Trash2 size={13} /> Delete
                  </Button>
                </td>
              </tr>
            ))}
          </Table>
        </div>
      )}

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete document"
        message={`Delete "${deleteTarget?.name}"? This only removes the record — the linked file itself is not touched.`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={removeDocument}
      />
    </section>
  );
}
