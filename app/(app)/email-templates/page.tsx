"use client";

import { useEffect, useState, useCallback } from "react";
import type { EmailTemplate as Template } from "@/lib/types";
import { PageHeader, EmptyState, SearchInput, Modal, ConfirmDialog, Badge, Button } from "@/components/ui";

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
    await fetch(`/api/emails/templates/${deleteTarget.id}`, { method: "DELETE" });
    setDeleteTarget(null);
    fetchTemplates();
  };

  const insertMergeTag = () => {
    setForm((f) => ({ ...f, body: f.body + "{{companyName}}" }));
  };

  return (
    <div className="page">
      <PageHeader
        title="Email Templates"
        subtitle={`${templates.length} reusable templates — use them in Bulk Send and Compose`}
        actions={
          <Button variant="primary" onClick={() => { setShowForm(true); setEditingId(null); setForm(emptyForm); }}>
            + New Template
          </Button>
        }
      />

      {error && <div className="bg-[#fdecec] border border-[#fdecec] text-[#970312] px-3 py-2 text-[12px] mb-3 rounded">{error}</div>}

      <Modal open={showForm} title={editingId ? "Edit Template" : "New Template"} onClose={() => { setShowForm(false); setEditingId(null); }}>
        <form onSubmit={handleSubmit}>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="text-[11px] font-bold block mb-1 text-ink-muted">Template Name *</label><input required className="w-full border border-line rounded bg-white" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="IAQ Indoor Air Quality Proposal" /></div>
            <div><label className="text-[11px] font-bold block mb-1 text-ink-muted">Category</label><input className="w-full border border-line rounded bg-white" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} placeholder="IAQ Proposal, General Vendor Outreach, GC, Architect..." /></div>
            <div className="col-span-2"><label className="text-[11px] font-bold block mb-1 text-ink-muted">Subject *</label><input required className="w-full border border-line rounded bg-white" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} placeholder="Indoor Air Quality Solutions - {{companyName}}" /></div>
            <div className="col-span-2">
              <div className="flex justify-between items-center mb-1">
                <label className="text-[11px] font-bold block mb-1 text-ink-muted">Body *</label>
                <Button variant="ghost" size="sm" onClick={insertMergeTag} title="Insert company name merge tag">
                  + {"{{companyName}}"}
                </Button>
              </div>
              <textarea required rows={12} className="w-full border border-line rounded bg-white font-mono text-[12px]" value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} placeholder="Hello {{companyName}}, ..." />
              <p className="text-[11px] text-ink-muted mt-1">
                Merge tags: <code className="text-ink">{'{{companyName}}'}</code> is replaced with the recipient company&apos;s name when sending.
              </p>
            </div>
          </div>
          <div className="mt-3 flex gap-2">
            <Button type="submit" variant="primary">{editingId ? "Update" : "Create"}</Button>
            <Button variant="secondary" onClick={() => { setShowForm(false); setEditingId(null); }}>Cancel</Button>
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

      <div className="mb-3 flex flex-wrap gap-2">
        <SearchInput placeholder="Search templates..." width={400} value={search} onChange={setSearch} />
        <select className="border border-line rounded bg-white text-[12px]" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
          <option value="">All Categories</option>
          {categories.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>

      <div className="page-scroll">
        {loading ? (
          <p className="text-ink-muted">Loading templates…</p>
        ) : templates.length === 0 && !search && !categoryFilter && !error ? (
          <EmptyState message="No email templates yet — use + New Template to create the first one." />
        ) : filtered.length === 0 ? (
          <div className="bg-white border border-line text-center text-ink-muted rounded p-4">
            No templates match. Create one with <strong>+ New Template</strong>.
          </div>
        ) : (
          <div className="grid gap-2">
            {filtered.map((t) => (
              <div key={t.id} className="bg-white border border-line rounded p-3">
                <div className="flex justify-between items-start gap-3">
                  <div className="min-w-0">
                    <div className="flex gap-2 items-center mb-1">
                      <span className="font-medium text-ink">{t.name}</span>
                      {t.category && <Badge color="blue">{t.category}</Badge>}
                    </div>
                    <div className="text-[12px] text-ink-muted mb-1.5">Subject: {t.subject}</div>
                    <div className="text-[12px] text-ink-muted whitespace-pre-wrap overflow-hidden max-h-[48px]">{t.body}</div>
                    <div className="text-[11px] text-ink-muted mt-1">
                      Updated {new Date(t.updatedAt).toLocaleDateString("en-PH")}
                    </div>
                  </div>
                  <div className="flex gap-1 shrink-0">
                    <Button variant="ghost" size="sm" onClick={() => handleEdit(t)}>Edit</Button>
                    <Button variant="ghost" size="sm" onClick={() => setDeleteTarget({ id: t.id, name: t.name })}>Delete</Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
