"use client";

import { useCallback, useEffect, useState } from "react";
import { Plus, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useCapabilities } from "@/components/shell/capabilities-context";
import {
  Badge,
  Button,
  EmptyState,
  ErrorBanner,
  FormField,
  LoadingState,
  Modal,
  PageHeader,
  Table,
} from "@/components/ui";

interface CustomFieldRow {
  id: string;
  entity: string;
  fieldKey: string;
  label: string;
  fieldType: string;
  options: string[];
  required: boolean;
}

export default function CustomFieldsPage() {
  const caps = useCapabilities();
  const canManage = caps.has("statuses.manage");

  const [rows, setRows] = useState<CustomFieldRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    entity: "opportunity",
    fieldKey: "",
    label: "",
    fieldType: "text",
    optionsCsv: "",
    required: false,
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/custom-fields");
      const d = await res.json().catch(() => ({}));
      if (!res.ok) setError(d.error || "Failed to load custom fields");
      else setRows(Array.isArray(d.data) ? d.data : []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (canManage) void load();
    else setLoading(false);
  }, [canManage, load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const options = form.optionsCsv
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await fetch("/api/custom-fields", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entity: form.entity,
          fieldKey: form.fieldKey,
          label: form.label,
          fieldType: form.fieldType,
          options,
          required: form.required,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || "Failed to create custom field");
        return;
      }
      toast.success(`Custom field "${data.label}" added`);
      setOpen(false);
      setForm({ entity: "opportunity", fieldKey: "", label: "", fieldType: "text", optionsCsv: "", required: false });
      await load();
    } finally {
      setSaving(false);
    }
  };

  const removeField = async (id: string) => {
    const res = await fetch(`/api/custom-fields?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (res.ok) {
      toast.success("Custom field deleted");
      await load();
    }
  };

  if (!canManage) {
    return (
      <div className="page">
        <PageHeader title="Custom Fields Builder" subtitle="Extend CRM objects with branch-scoped custom fields" />
        <ErrorBanner message="Only Branch or Head Administrators can manage Custom Fields." />
      </div>
    );
  }

  return (
    <div className="page">
      <PageHeader
        title="Custom Fields Builder"
        subtitle="Define custom text, numeric, date, and dropdown metadata fields backed by hybrid JSONB storage"
        actions={
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={load}>
              <RefreshCw size={13} /> Refresh
            </Button>
            <Button variant="primary" size="sm" onClick={() => setOpen(true)}>
              <Plus size={13} /> New Custom Field
            </Button>
          </div>
        }
      />

      <ErrorBanner message={error} />

      <div className="page-scroll">
        {loading ? (
          <LoadingState message="Loading custom fields…" />
        ) : rows.length === 0 ? (
          <EmptyState message="No custom fields defined yet." />
        ) : (
          <Table columns={["Object", "Field Label", "Key", "Type", "Required", "Actions"]}>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="uppercase text-[11.5px] font-semibold text-ink-muted">{r.entity}</td>
                <td className="font-medium text-ink">{r.label}</td>
                <td className="font-mono text-[12px] text-ink-muted">{r.fieldKey}</td>
                <td><Badge color="blue">{r.fieldType}</Badge></td>
                <td>{r.required ? "Yes" : "No"}</td>
                <td>
                  <Button variant="ghost" size="sm" className="text-danger" onClick={() => void removeField(r.id)}>
                    <Trash2 size={12} /> Remove
                  </Button>
                </td>
              </tr>
            ))}
          </Table>
        )}
      </div>

      <Modal open={open} title="Add Custom Field" onClose={() => setOpen(false)}>
        <form onSubmit={handleCreate} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="CRM Object">
              <select className="w-full" value={form.entity} onChange={(e) => setForm({ ...form, entity: e.target.value })}>
                <option value="opportunity">Opportunity</option>
                <option value="company">Company</option>
                <option value="contact">Contact</option>
                <option value="lead">Lead</option>
                <option value="quotation">Quotation</option>
                <option value="project">Project</option>
              </select>
            </FormField>
            <FormField label="Data Type">
              <select className="w-full" value={form.fieldType} onChange={(e) => setForm({ ...form, fieldType: e.target.value })}>
                <option value="text">Text</option>
                <option value="number">Number</option>
                <option value="date">Date</option>
                <option value="select">Dropdown List</option>
                <option value="checkbox">Checkbox</option>
              </select>
            </FormField>
            <FormField label="Display Label" required>
              <input
                required
                className="w-full"
                placeholder="e.g. Target Handover Month"
                value={form.label}
                onChange={(e) => {
                  const label = e.target.value;
                  const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 40);
                  setForm({ ...form, label, fieldKey: form.fieldKey || slug });
                }}
              />
            </FormField>
            <FormField label="API Field Key" required>
              <input required className="w-full font-mono" value={form.fieldKey} onChange={(e) => setForm({ ...form, fieldKey: e.target.value })} />
            </FormField>
            {form.fieldType === "select" && (
              <FormField label="Dropdown Options (comma-separated)" span={2}>
                <input className="w-full" value={form.optionsCsv} onChange={(e) => setForm({ ...form, optionsCsv: e.target.value })} placeholder="Option A, Option B, Option C" />
              </FormField>
            )}
          </div>
          <label className="flex items-center gap-2 text-[12px]">
            <input type="checkbox" checked={form.required} onChange={(e) => setForm({ ...form, required: e.target.checked })} />
            Required field
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary" busy={saving}>Save Custom Field</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
