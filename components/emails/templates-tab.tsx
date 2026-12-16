"use client";

import { Eye, EyeOff, Mail, Pencil, Trash2 } from "lucide-react";
import { Badge, Button, Card, EmptyState } from "@/components/ui";
import type { EmailTemplate as Template, Recipient } from "@/lib/types";

export function TemplatesTab({
  templates,
  recipients,
  expandedId,
  setExpandedId,
  editingId,
  setEditingId,
  editName,
  setEditName,
  editSubject,
  setEditSubject,
  editCategory,
  setEditCategory,
  editBody,
  setEditBody,
  savingEdit,
  onStartEdit,
  onUpdateTemplate,
  onRequestDeleteTemplate,
  onLoadIntoBulk,
  bulkEnabled,
  onCompose,
  canManage,
}: {
  templates: Template[];
  recipients: Recipient[];
  expandedId: string | null;
  setExpandedId: (id: string | null) => void;
  editingId: string | null;
  setEditingId: (id: string | null) => void;
  editName: string;
  setEditName: (v: string) => void;
  editSubject: string;
  setEditSubject: (v: string) => void;
  editCategory: string;
  setEditCategory: (v: string) => void;
  editBody: string;
  setEditBody: (v: string) => void;
  savingEdit: boolean;
  onStartEdit: (tpl: Template) => void;
  onUpdateTemplate: () => void;
  onRequestDeleteTemplate: (tpl: Template) => void;
  onLoadIntoBulk: (tpl: Template) => void;
  bulkEnabled: boolean;
  onCompose: (url: string) => void;
  canManage: boolean;
}) {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-[13px] font-semibold text-ink">Templates ({templates.length})</h2>
        <Button variant="secondary" size="sm" onClick={() => onCompose("/emails/compose")}>
          <Mail size={13} /> Compose New Email
        </Button>
      </div>

      {templates.length === 0 ? (
        <EmptyState message="No templates yet. Create one in Setup → Email Templates." />
      ) : (
        <div className="space-y-2">
          {templates.map((tpl) => (
            <Card key={tpl.id} padding={12}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[13px] font-semibold text-ink">{tpl.name}</div>
                  <div className="text-[12px] text-ink-muted">{tpl.subject}</div>
                  <div className="mt-1">
                    <Badge
                      color={
                        tpl.category === "HVAC"
                          ? "blue"
                          : tpl.category === "IAQ"
                            ? "green"
                            : "yellow"
                      }
                    >
                      {tpl.category || "General"}
                    </Badge>
                  </div>
                </div>
              </div>

              <div className="mt-2.5 flex flex-wrap gap-1.5">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setExpandedId(expandedId === tpl.id ? null : tpl.id)}
                >
                  {expandedId === tpl.id ? <EyeOff size={12} /> : <Eye size={12} />}
                  {expandedId === tpl.id ? "Hide body" : "Preview"}
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => onCompose(`/emails/compose?template=${encodeURIComponent(tpl.id)}`)}
                >
                  <Mail size={12} /> Compose
                </Button>
                {bulkEnabled && (
                  <Button variant="secondary" size="sm" onClick={() => onLoadIntoBulk(tpl)}>
                    Use in Bulk Send
                  </Button>
                )}
                {canManage && (
                  <>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => (editingId === tpl.id ? setEditingId(null) : onStartEdit(tpl))}
                    >
                      <Pencil size={12} /> {editingId === tpl.id ? "Cancel edit" : "Edit"}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-danger"
                      onClick={() => onRequestDeleteTemplate(tpl)}
                    >
                      <Trash2 size={12} /> Delete
                    </Button>
                  </>
                )}
              </div>

              {expandedId === tpl.id && (
                <pre className="mt-2.5 max-h-[200px] overflow-auto whitespace-pre-wrap rounded border border-line bg-[#fafaf9] p-2.5 font-mono text-xs leading-normal">
                  {tpl.body || "(empty)"}
                </pre>
              )}

              {canManage && editingId === tpl.id && (
                <div className="mt-2.5 rounded border border-line bg-brand-light p-3">
                  <div className="mb-2 grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_140px]">
                    <div>
                      <label className="field-label">Name</label>
                      <input type="text" className="w-full" value={editName} onChange={(e) => setEditName(e.target.value)} />
                    </div>
                    <div>
                      <label className="field-label">Subject</label>
                      <input type="text" className="w-full" value={editSubject} onChange={(e) => setEditSubject(e.target.value)} />
                    </div>
                    <div>
                      <label className="field-label">Category</label>
                      <input type="text" className="w-full" value={editCategory} onChange={(e) => setEditCategory(e.target.value)} />
                    </div>
                  </div>
                  <div className="mb-2">
                    <label className="field-label">Body</label>
                    <textarea
                      className="w-full font-mono text-[11px] leading-relaxed"
                      value={editBody}
                      onChange={(e) => setEditBody(e.target.value)}
                      rows={10}
                    />
                  </div>
                  <div className="flex gap-2">
                    <Button variant="primary" size="sm" onClick={onUpdateTemplate} busy={savingEdit}>
                      Save changes
                    </Button>
                    <Button variant="secondary" size="sm" onClick={() => setEditingId(null)}>
                      Cancel
                    </Button>
                  </div>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}

      <div>
        <h2 className="mb-2 text-[13px] font-semibold text-ink">Single Recipients ({recipients.length})</h2>
        <div className="max-h-[300px] space-y-1 overflow-auto">
          {recipients.map((r, i) => (
            <button
              key={i}
              type="button"
              onClick={() =>
                onCompose(
                  `/emails/compose?to=${encodeURIComponent(r.email)}&toName=${encodeURIComponent(r.name || "")}`
                )
              }
              className="flex w-full items-center justify-between rounded border border-line bg-white px-3 py-2 text-left text-[12px] hover:bg-shell"
            >
              <div className="min-w-0">
                <div className="truncate font-medium text-ink">{r.name || r.email}</div>
                <div className="truncate text-[11px] text-ink-muted">{r.email}</div>
              </div>
              {r.industry && <Badge color="gray">{r.industry}</Badge>}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
