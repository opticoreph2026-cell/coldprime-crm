"use client";

import { useEffect, useState, useCallback } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { EmailTemplate as Template } from "@/lib/types";
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  FormField,
  LoadingState,
  Modal,
  PageHeader,
  SearchInput,
} from "@/components/ui";

const emptyForm = { name: "", subject: "", body: "", category: "" };

export default function EmailTemplatesPage() {
  const [templates, setTemplates] = useState<Template[]>([]);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const fetchTemplates = useCallback(async () => {
    try {
      const res = await fetch("/api/emails/templates");
      const data = await res.json();
      if (data.error) setError(data.error);
      else setTemplates(data.data || []);
    } catch {
      setError("Failed to load templates");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchTemplates(); }, [fetchTemplates]);

  const categories = [...new Set(templates.map((t) => t.category).filter(Boolean))] as string[];

  const filtered = templates.filter((t) => {
    if (categoryFilter && t.category !== categoryFilter) return false;
    if (!search) return true;
    const q = search.toLowerCase();
    return t.name.toLowerCase().includes(q) || t.subject.toLowerCase().includes(q) || (t.category || "").toLowerCase().includes(q);
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    const url = editingId ? `/api/emails/templates/${editingId}` : "/api/emails/templates";
    const method = editingId ? "PUT" : "POST";
    try {
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, category: form.category || null }),
      });
      const data = await res.json();
      if (res.ok) {
        toast.success(editingId ? "Template updated" : "Template created");
        setShowForm(false);
        setEditingId(null);
        setForm(emptyForm);
        fetchTemplates();
      } else {
        setError(data.error || "Failed to save template");
      }
    } catch {
      setError("Network error");
    }
  };

  const handleEdit = (t: Template) => {
    setForm({ name: t.name, subject: t.subject, body: t.body, category: t.category || "" });
    setEditingId(t.id);
    setShowForm(true);
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const res = await fetch(`/api/emails/templates/${deleteTarget.id}`, { method: "DELETE" });
    setDeleteTarget(null);
    if (res.ok) {
      toast.success("Template deleted");
      fetchTemplates();
    } else {
      toast.error("Failed to delete template");
    }
  };

  const insertMergeTag = () => {
    setForm((f) => ({ ...f, body: f.body + "{{companyName}}" }));
  };

  return (
    <div className="page">
      <PageHeader
        title="Email Templates"
        subtitle={`${templates.length} reusable templates — use them in Compose and Bulk Send`}
        actions={
          <Button variant="primary" onClick={() => { setShowForm(true); setEditingId(null); setForm(emptyForm); }}>
            <Plus size={14} /> New Template
          </Button>
        }
      />

      <ErrorBanner message={error} />

      <Modal open={showForm} title={editingId ? "Edit Template" : "New Template"} onClose={() => { setShowForm(false); setEditingId(null); }}>
        <form onSubmit={handleSubmit}>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="Template Name" required>
              <input required className="w-full" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="IAQ Indoor Air Quality Proposal" />
            </FormField>
            <FormField label="Category">
              <input className="w-full" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} placeholder="IAQ Proposal, General Vendor Outreach, GC, Architect..." />
            </FormField>
            <FormField label="Subject" required span={2}>
              <input required className="w-full" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} placeholder="Indoor Air Quality Solutions - {{companyName}}" />
            </FormField>
            <div className="sm:col-span-2">
              <div className="mb-1 flex items-center justify-between">
                <label className="field-label m-0">Body <span className="text-danger">*</span></label>
                <Button variant="ghost" size="sm" onClick={insertMergeTag} title="Insert company name merge tag">
                  + {"{{companyName}}"}
                </Button>
              </div>
              <textarea required rows={12} className="w-full font-mono text-[12px]" value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} placeholder="Hello {{companyName}}, ..." />
              <p className="mt-1 text-[11px] text-ink-muted">
                Merge tags: <code className="text-ink">{"{{companyName}}"}</code> is replaced with the recipient company&apos;s name when sending.
              </p>
            </div>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => { setShowForm(false); setEditingId(null); }}>Cancel</Button>
            <Button type="submit" variant="primary">{editingId ? "Update" : "Create"}</Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete template"
        message={`Delete "${deleteTarget?.name}"? This cannot be undone.`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <SearchInput placeholder="Search templates..." width={360} value={search} onChange={setSearch} />
        <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
          <option value="">All Categories</option>
          {categories.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>

      <div className="page-scroll">
        {loading ? (
          <LoadingState message="Loading templates…" />
        ) : templates.length === 0 && !search && !categoryFilter && !error ? (
          <EmptyState message="No email templates yet — create the first template." />
        ) : filtered.length === 0 ? (
          <EmptyState message="No templates match your search." />
        ) : (
          <div className="grid gap-2">
            {filtered.map((t) => (
              <Card key={t.id} padding={12}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="mb-1 flex items-center gap-2">
                      <span className="font-medium text-ink">{t.name}</span>
                      {t.category && <Badge color="blue">{t.category}</Badge>}
                    </div>
                    <div className="mb-1.5 text-[12px] text-ink-muted">Subject: {t.subject}</div>
                    <div className="max-h-[48px] overflow-hidden whitespace-pre-wrap text-[12px] text-ink-muted">{t.body}</div>
                    <div className="mt-1 text-[11px] text-ink-muted">
                      Updated {new Date(t.updatedAt).toLocaleDateString("en-PH")}
                    </div>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <Button variant="ghost" size="sm" onClick={() => handleEdit(t)}>
                      <Pencil size={12} /> Edit
                    </Button>
                    <Button variant="ghost" size="sm" className="text-danger" onClick={() => setDeleteTarget({ id: t.id, name: t.name })}>
                      <Trash2 size={12} /> Delete
                    </Button>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
