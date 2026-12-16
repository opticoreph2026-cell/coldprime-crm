"use client";

import { useCallback, useEffect, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { CAPABILITY_DEFINITIONS } from "@/lib/access";
import type { PermissionSet } from "@/lib/types";
import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyRow,
  EmptyState,
  ErrorBanner,
  FormField,
  Modal,
  PageHeader,
  Table,
} from "@/components/ui";

const emptyForm = {
  name: "",
  description: "",
  isActive: true,
  capabilities: [] as string[],
};

export default function PermissionSetsPage() {
  const [sets, setSets] = useState<PermissionSet[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PermissionSet | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(emptyForm);

  const load = useCallback(async () => {
    try {
      setError("");
      const res = await fetch("/api/permission-sets");
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to load permission sets");
        return;
      }
      setSets(Array.isArray(data.data) ? data.data : []);
    } catch {
      setError("Failed to load permission sets");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openCreate = () => {
    setEditingId(null);
    setForm(emptyForm);
    setFormError("");
    setFormOpen(true);
  };

  const openEdit = (set: PermissionSet) => {
    setEditingId(set.id);
    setForm({
      name: set.name,
      description: set.description || "",
      isActive: set.isActive,
      capabilities: [...set.capabilities],
    });
    setFormError("");
    setFormOpen(true);
  };

  const toggleCapability = (capability: string) => {
    setForm((current) => ({
      ...current,
      capabilities: current.capabilities.includes(capability)
        ? current.capabilities.filter((value) => value !== capability)
        : [...current.capabilities, capability],
    }));
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setFormError("");
    try {
      const res = await fetch(
        editingId ? `/api/permission-sets/${editingId}` : "/api/permission-sets",
        {
          method: editingId ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: form.name,
            description: form.description || null,
            isActive: form.isActive,
            capabilities: form.capabilities,
          }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const firstField = data.fields ? Object.values(data.fields)[0] : null;
        setFormError(String(firstField || data.error || "Failed to save permission set"));
        return;
      }
      toast.success(editingId ? "Permission set updated" : "Permission set created");
      setFormOpen(false);
      setEditingId(null);
      setForm(emptyForm);
      await load();
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    const res = await fetch(`/api/permission-sets/${target.id}`, { method: "DELETE" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(data.error || "Failed to delete permission set");
      return;
    }
    toast.success(`Deleted "${target.name}"`);
    await load();
  };

  return (
    <div className="page">
      <PageHeader
        title="Permission Sets"
        subtitle={`${sets.length} sets · additive capabilities on top of base roles`}
        actions={
          <Button variant="primary" onClick={openCreate}>
            <Plus size={14} /> New Permission Set
          </Button>
        }
      />

      <ErrorBanner message={error} />

      <p className="mb-3 max-w-3xl text-[12px] leading-relaxed text-ink-muted">
        A user&apos;s effective capabilities are the union of their base role profile and every
        active permission set assigned to them. Sets are globally scoped and additive only — there
        are no deny overrides.
      </p>

      <div className="page-scroll">
        {!loading && sets.length === 0 && !error ? (
          <EmptyState message="No permission sets yet — create one to grant extra capabilities." />
        ) : (
          <Table columns={["Name", "Capabilities", "Users", "Status", "Actions"]}>
            {sets.map((set) => (
              <tr key={set.id} className="text-[12px]">
                <td>
                  <div className="font-medium text-ink">{set.name}</div>
                  {set.description && <div className="mt-0.5 text-[11px] text-ink-muted">{set.description}</div>}
                </td>
                <td>
                  <div className="flex max-w-xl flex-wrap gap-1">
                    {set.capabilities.length === 0 ? (
                      <span className="text-ink-muted">No capabilities</span>
                    ) : (
                      set.capabilities.map((capability) => (
                        <Badge key={capability} color="blue">
                          {CAPABILITY_DEFINITIONS.find((entry) => entry.id === capability)?.label || capability}
                        </Badge>
                      ))
                    )}
                  </div>
                </td>
                <td className="text-ink-muted">{set.userCount}</td>
                <td>
                  <Badge color={set.isActive ? "green" : "gray"}>
                    {set.isActive ? "Active" : "Inactive"}
                  </Badge>
                </td>
                <td className="whitespace-nowrap">
                  <Button variant="ghost" size="sm" onClick={() => openEdit(set)}>
                    <Pencil size={12} /> Edit
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-danger"
                    onClick={() => setDeleteTarget(set)}
                  >
                    <Trash2 size={12} /> Delete
                  </Button>
                </td>
              </tr>
            ))}
            {sets.length === 0 && (
              <EmptyRow colSpan={5} message={loading ? "Loading…" : "No permission sets found"} />
            )}
          </Table>
        )}
      </div>

      <Modal
        open={formOpen}
        title={editingId ? "Edit Permission Set" : "New Permission Set"}
        onClose={() => setFormOpen(false)}
        width={720}
      >
        <form onSubmit={save}>
          <ErrorBanner message={formError} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="Name" required>
              <input
                required
                className="w-full"
                value={form.name}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
              />
            </FormField>
            <FormField label="Description">
              <input
                className="w-full"
                value={form.description}
                onChange={(event) => setForm({ ...form, description: event.target.value })}
              />
            </FormField>
          </div>

          <label className="mt-3 flex cursor-pointer items-center gap-2 text-[12px] text-ink">
            <input
              type="checkbox"
              checked={form.isActive}
              onChange={(event) => setForm({ ...form, isActive: event.target.checked })}
            />
            Active (inactive sets grant nothing)
          </label>

          <div className="mt-4">
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-ink-muted">
              Capabilities
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {CAPABILITY_DEFINITIONS.map((definition) => {
                const checked = form.capabilities.includes(definition.id);
                return (
                  <label
                    key={definition.id}
                    className={`flex cursor-pointer items-start gap-2 rounded border px-2.5 py-2 text-[12px] ${
                      checked ? "border-brand bg-brand-light" : "border-line bg-white"
                    }`}
                  >
                    <input
                      type="checkbox"
                      className="mt-0.5"
                      checked={checked}
                      onChange={() => toggleCapability(definition.id)}
                    />
                    <span>
                      <span className="block font-medium text-ink">{definition.label}</span>
                      <span className="block text-[11px] leading-snug text-ink-muted">
                        {definition.description}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="mt-4 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setFormOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" busy={saving}>
              {editingId ? "Save changes" : "Create set"}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete permission set"
        message={`Delete "${deleteTarget?.name}"? It will be removed from every assigned user.`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={remove}
      />
    </div>
  );
}
