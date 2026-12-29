"use client";

import { useEffect, useState } from "react";
import { CalendarClock, Check, ClipboardList, Send, User } from "lucide-react";
import { toast } from "sonner";
import { notifyCrmMutation } from "@/lib/crm-sync";
import { Badge, Button, EmptyState, ErrorBanner, FormField } from "@/components/ui";

export interface ActivityFeedItem {
  id: string;
  type: string;
  category?: string;
  status?: string;
  date: string | Date;
  dueDate?: string | Date | null;
  performedBy?: string | null;
  assignee?: { id: string; name: string } | null;
  contactPerson?: string | null;
  description?: string | null;
  result?: string | null;
  nextAction?: string | null;
  nextFollowUp?: string | Date | null;
}

const DEFAULT_ACTIVITY_TYPES = [
  "Phone Call",
  "Email",
  "Meeting",
  "Site Visit",
  "Follow-Up",
  "Quotation Follow-Up",
  "Other",
];

export function ActivityFeed({
  companyId,
  projectId,
  accreditationId,
  opportunityId,
  leadId,
  activities,
  onCreated,
  emptyMessage = "No activities logged yet.",
}: {
  companyId?: string;
  projectId?: string;
  accreditationId?: string;
  opportunityId?: string;
  leadId?: string;
  activities: ActivityFeedItem[];
  onCreated?: () => void;
  emptyMessage?: string;
}) {
  const [mode, setMode] = useState<"activity" | "task">("activity");
  const [types, setTypes] = useState<string[]>(DEFAULT_ACTIVITY_TYPES);
  const [type, setType] = useState("Phone Call");
  const [assignableUsers, setAssignableUsers] = useState<{ id: string; name: string; role: string }[]>([]);
  const [assigneeId, setAssigneeId] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [contactPerson, setContactPerson] = useState("");
  const [description, setDescription] = useState("");
  const [nextAction, setNextAction] = useState("");
  const [nextFollowUp, setNextFollowUp] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/status-definitions?type=activity")
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data) && data.length > 0) {
          const names = data.map((s: { name: string }) => s.name);
          setTypes(names);
          if (!names.includes(type)) setType(names[0]);
        }
      })
      .catch(() => {});
    fetch("/api/users/assignable")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (Array.isArray(d?.data)) {
          setAssignableUsers(d.data);
        }
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!description.trim() && !nextAction.trim()) {
      setError(
        mode === "task"
          ? "Enter a task description or deliverable before assigning."
          : "Enter activity notes or a next action before logging."
      );
      return;
    }
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/activities", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(companyId ? { companyId } : {}),
          ...(projectId ? { projectId } : {}),
          ...(accreditationId ? { accreditationId } : {}),
          ...(opportunityId ? { opportunityId } : {}),
          ...(leadId ? { leadId } : {}),
          category: mode === "task" ? "task" : type === "Meeting" || type === "Site Visit" ? "meeting" : type === "Email" ? "email" : "call",
          status: mode === "task" ? "Open" : "Completed",
          type: mode === "task" ? "Task" : type,
          ...(mode === "task" && assigneeId ? { assigneeId } : {}),
          ...(mode === "task" && dueDate ? { dueDate } : {}),
          contactPerson: contactPerson.trim() || undefined,
          description: description.trim() || undefined,
          nextAction: nextAction.trim() || undefined,
          nextFollowUp: nextFollowUp || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Failed to log activity");
        return;
      }
      toast.success(
        mode === "task"
          ? assigneeId
            ? "Task assigned & user notified"
            : "Task created"
          : data.automation?.opportunityAdvancedTo
            ? `Activity logged · Opportunity moved to ${data.automation.opportunityAdvancedTo}`
            : "Activity logged to Feed"
      );
      setDescription("");
      setNextAction("");
      setNextFollowUp("");
      setDueDate("");
      setAssigneeId("");
      notifyCrmMutation(["activity", "opportunity", "company", "dashboard", "notification"]);
      onCreated?.();
    } catch {
      setError("Network error while logging activity");
    } finally {
      setSaving(false);
    }
  };

  const handleCompleteTask = async (activityId: string) => {
    const res = await fetch(`/api/activities/${activityId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "Completed", completedAt: new Date().toISOString() }),
    });
    if (res.ok) {
      toast.success("Task marked completed");
      notifyCrmMutation(["activity", "opportunity", "dashboard", "notification"]);
      onCreated?.();
    } else {
      toast.error("Failed to complete task");
    }
  };

  return (
    <div className="space-y-4">
      {/* Inline Salesforce Feed + ClickUp Task Assignment Composer */}
      <form onSubmit={handleCreate} className="rounded-lg border border-line bg-white p-4 shadow-[0_1px_2px_rgba(17,24,39,0.03)]">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-md border border-line bg-canvas p-0.5">
            <button
              type="button"
              onClick={() => setMode("activity")}
              className={`rounded px-2.5 py-1 text-[12px] font-medium transition-colors ${
                mode === "activity" ? "bg-[#1e3a8a] text-white" : "text-ink-muted hover:text-ink"
              }`}
            >
              Log Call / Activity
            </button>
            <button
              type="button"
              onClick={() => setMode("task")}
              className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-[12px] font-medium transition-colors ${
                mode === "task" ? "bg-[#1e3a8a] text-white" : "text-ink-muted hover:text-ink"
              }`}
            >
              <ClipboardList size={12} /> Assign Task
            </button>
          </div>
          <span className="text-[11px] font-medium text-ink-muted">Feed &amp; Tasks</span>
        </div>
        <ErrorBanner message={error} />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {mode === "activity" ? (
            <>
              <FormField label="Type">
                <select className="w-full" value={type} onChange={(e) => setType(e.target.value)}>
                  {types.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </FormField>
              <FormField label="Contact Person">
                <input
                  className="w-full"
                  placeholder="Optional"
                  value={contactPerson}
                  onChange={(e) => setContactPerson(e.target.value)}
                />
              </FormField>
              <FormField label="Next Follow-Up">
                <input
                  type="date"
                  className="w-full"
                  value={nextFollowUp}
                  onChange={(e) => setNextFollowUp(e.target.value)}
                />
              </FormField>
            </>
          ) : (
            <>
              <FormField label="Assign To">
                <select
                  className="w-full"
                  value={assigneeId}
                  onChange={(e) => setAssigneeId(e.target.value)}
                >
                  <option value="">Unassigned</option>
                  {assignableUsers.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </FormField>
              <FormField label="Due Date">
                <input
                  type="date"
                  className="w-full"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                />
              </FormField>
              <FormField label="Contact / Stakeholder">
                <input
                  className="w-full"
                  placeholder="Optional"
                  value={contactPerson}
                  onChange={(e) => setContactPerson(e.target.value)}
                />
              </FormField>
            </>
          )}
          <FormField label={mode === "task" ? "Task Deliverable" : "Notes / Outcome"} span={2}>
            <input
              className="w-full"
              placeholder={
                mode === "task"
                  ? "e.g. Prepare BOQ sizing for Chiller Plant or schedule site visit..."
                  : "Summary of call, meeting, or site visit..."
              }
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </FormField>
          <FormField label="Next Action">
            <input
              className="w-full"
              placeholder="Send quote, follow up..."
              value={nextAction}
              onChange={(e) => setNextAction(e.target.value)}
            />
          </FormField>
        </div>
        <div className="mt-3 flex justify-end">
          <Button type="submit" variant="primary" size="sm" busy={saving}>
            {mode === "task" ? <Check size={12} /> : <Send size={12} />}
            {mode === "task" ? "Assign Task" : "Post to Feed"}
          </Button>
        </div>
      </form>

      {/* Chronological Feed */}
      {activities.length === 0 ? (
        <EmptyState message={emptyMessage} />
      ) : (
        <div className="rounded-lg border border-line bg-white px-4 shadow-[0_1px_2px_rgba(17,24,39,0.03)]">
          {activities.map((a, idx) => {
            const isTask = a.category === "task" || a.category === "event";
            const isClosed = a.status === "Completed" || a.status === "Cancelled";
            return (
              <div key={a.id} className={`py-3 ${idx > 0 ? "border-t border-line" : ""}`}>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge color={isTask ? (isClosed ? "green" : "yellow") : "blue"}>{a.type}</Badge>
                  {isTask && a.status && (
                    <Badge color={isClosed ? "green" : "gray"}>{a.status}</Badge>
                  )}
                  <span className="text-[12px] text-ink-muted tabular-nums">
                    {new Date(a.date).toLocaleDateString("en-PH")}
                    {a.performedBy ? ` · ${a.performedBy}` : ""}
                    {a.contactPerson ? ` · With ${a.contactPerson}` : ""}
                  </span>
                  {a.assignee && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-canvas px-2 py-0.5 text-[11px] font-medium text-ink">
                      <User size={10} /> {a.assignee.name}
                    </span>
                  )}
                  {(a.dueDate || a.nextFollowUp) && (
                    <span className="ml-auto inline-flex items-center gap-1 text-[11px] font-medium text-[#1e3a8a] tabular-nums">
                      <CalendarClock size={11} />
                      {a.dueDate
                        ? `Due ${new Date(a.dueDate).toLocaleDateString("en-PH")}`
                        : `Follow-up ${new Date(a.nextFollowUp!).toLocaleDateString("en-PH")}`}
                    </span>
                  )}
                  {isTask && !isClosed && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleCompleteTask(a.id)}
                      title="Mark task completed"
                    >
                      <Check size={12} /> Complete
                    </Button>
                  )}
                </div>
                {a.description && <p className="mb-0 mt-1.5 text-[13px] text-ink">{a.description}</p>}
                {(a.result || a.nextAction) && (
                  <p className="mb-0 mt-1 text-[12px] text-ink-muted">
                    {a.result ? `Result: ${a.result}` : ""}
                    {a.result && a.nextAction ? " · " : ""}
                    {a.nextAction ? `Next: ${a.nextAction}` : ""}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
