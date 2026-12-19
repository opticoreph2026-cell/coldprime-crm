"use client";

import { useEffect, useState } from "react";
import { CalendarClock, Send } from "lucide-react";
import { toast } from "sonner";
import { Badge, Button, EmptyState, ErrorBanner, FormField } from "@/components/ui";

export interface ActivityFeedItem {
  id: string;
  type: string;
  date: string | Date;
  performedBy?: string | null;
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
  leadId,
  activities,
  onCreated,
  emptyMessage = "No activities logged yet.",
}: {
  companyId?: string;
  projectId?: string;
  accreditationId?: string;
  leadId?: string;
  activities: ActivityFeedItem[];
  onCreated?: () => void;
  emptyMessage?: string;
}) {
  const [types, setTypes] = useState<string[]>(DEFAULT_ACTIVITY_TYPES);
  const [type, setType] = useState("Phone Call");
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!description.trim() && !nextAction.trim()) {
      setError("Enter activity notes or a next action before logging.");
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
          ...(leadId ? { leadId } : {}),
          type,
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
      toast.success("Activity logged to Feed");
      setDescription("");
      setNextAction("");
      setNextFollowUp("");
      onCreated?.();
    } catch {
      setError("Network error while logging activity");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Inline Activity Composer */}
      <form onSubmit={handleCreate} className="rounded-md border border-line bg-white p-4">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="m-0 text-[13px] font-semibold text-ink">Log Activity</h3>
          <span className="text-[11px] text-ink-muted">Feed</span>
        </div>
        <ErrorBanner message={error} />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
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
          <FormField label="Notes / Outcome" span={2}>
            <input
              className="w-full"
              placeholder="Summary of call, meeting, or site visit..."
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
            <Send size={12} /> Post to Feed
          </Button>
        </div>
      </form>

      {/* Chronological Feed */}
      {activities.length === 0 ? (
        <EmptyState message={emptyMessage} />
      ) : (
        <div className="rounded-md border border-line bg-white px-4">
          {activities.map((a, idx) => (
            <div key={a.id} className={`py-3 ${idx > 0 ? "border-t border-[#ecebea]" : ""}`}>
              <div className="flex flex-wrap items-center gap-2">
                <Badge color="blue">{a.type}</Badge>
                <span className="text-[12px] text-ink-muted">
                  {new Date(a.date).toLocaleDateString("en-PH")}
                  {a.performedBy ? ` · ${a.performedBy}` : ""}
                  {a.contactPerson ? ` · With ${a.contactPerson}` : ""}
                </span>
                {a.nextFollowUp && (
                  <span className="ml-auto inline-flex items-center gap-1 text-[11px] font-medium text-brand-dark">
                    <CalendarClock size={11} /> Follow-up {new Date(a.nextFollowUp).toLocaleDateString("en-PH")}
                  </span>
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
          ))}
        </div>
      )}
    </div>
  );
}
