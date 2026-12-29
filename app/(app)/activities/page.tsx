"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Building2,
  CalendarClock,
  Check,
  CheckCircle2,
  ClipboardList,
  FileText,
  Mail,
  MessageSquare,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import {
  ACTIVITY_CATEGORIES,
  ACTIVITY_CLOSED_STATUSES,
  ACTIVITY_STATUSES,
  LEAD_TYPE_LABELS,
} from "@/lib/enums";
import type { Activity, CompanyOption, Lead, Opportunity, ProjectOption } from "@/lib/types";
import { bidDeadlineCountdown } from "@/lib/bid-deadline";
import { MonthCalendar, type CalendarEvent } from "@/components/crm/month-calendar";
import { notifyCrmMutation, useCrmSync } from "@/lib/crm-sync";
import {
  Badge,
  Button,
  CollapsibleSection,
  ConfirmDialog,
  Drawer,
  EmptyRow,
  EmptyState,
  ErrorBanner,
  FormField,
  IntegerInput,
  LoadingState,
  Modal,
  PageHeader,
  Pagination,
  SearchInput,
  Table,
} from "@/components/ui";

type View = "all" | "my" | "calendar";

const DEFAULT_ACTIVITY_TYPES = [
  "Phone Call",
  "Email",
  "SMS",
  "Meeting",
  "Site Visit",
  "Site Inspection",
  "Follow-Up",
  "Quotation Sent",
  "Quotation Follow-Up",
  "Accreditation Follow-Up",
  "Data Gathering",
  "Other",
];

const CATEGORY_LABELS: Record<string, string> = {
  call: "Call",
  email: "Email",
  meeting: "Meeting",
  task: "Task",
  note: "Note",
  event: "Event",
};

const CATEGORY_DEFAULT_TYPE: Record<string, string> = {
  call: "Phone Call",
  email: "Email",
  meeting: "Meeting",
  task: "Task",
  note: "Note",
  event: "Event",
};

const CATEGORY_TONE: Record<string, string> = {
  call: "blue",
  email: "blue",
  meeting: "green",
  task: "yellow",
  note: "gray",
  event: "purple",
};
const CATEGORY_BADGE = CATEGORY_TONE;

const RECURRENCE_LABELS: Record<string, string> = {
  daily: "Daily",
  weekly: "Weekly",
  monthly: "Monthly",
};

const TYPE_BADGE: Record<string, string> = {
  "Phone Call": "blue",
  Email: "blue",
  SMS: "purple",
  Meeting: "green",
  "Site Visit": "blue",
  "Site Inspection": "blue",
  "Follow-Up": "yellow",
  "Quotation Sent": "purple",
  "Quotation Follow-Up": "purple",
  "Accreditation Follow-Up": "purple",
  "Data Gathering": "gray",
  Task: "yellow",
  Event: "purple",
  Note: "gray",
  Other: "gray",
};

const TYPE_ICON: Record<string, React.ComponentType<{ size?: number; className?: string }>> = {
  "Phone Call": Phone,
  Email: Mail,
  SMS: MessageSquare,
  Meeting: Users,
  "Site Visit": Building2,
  "Site Inspection": Search,
  "Follow-Up": RefreshCw,
  "Quotation Sent": FileText,
  Task: Check,
  Event: CalendarClock,
  Note: FileText,
};

const todayKey = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });

const emptyForm = () => ({
  category: "call",
  type: "Phone Call",
  status: "Completed",
  companyId: "",
  projectId: "",
  contactId: "",
  opportunityId: "",
  leadId: "",
  assigneeId: "",
  contactPerson: "",
  performedBy: "",
  date: todayKey(),
  time: "",
  allDay: false,
  dueDate: "",
  endDate: "",
  description: "",
  result: "",
  nextAction: "",
  nextFollowUp: "",
  recurrenceRule: "",
  recurrenceInterval: "1",
  recurrenceUntil: "",
  notes: "",
});

type ActivityForm = ReturnType<typeof emptyForm>;

type UserOption = { id: string; name: string };

interface AssignedQuoteItem {
  id: string;
  quoteNumber: string;
  title: string;
  status: string;
  priority: string;
  dueDate: string | null;
  company?: { id: string; name: string } | null;
}

const dateOnly = (value?: string | null) => (value ? String(value).slice(0, 10) : "");

export default function ActivitiesPage() {
  const [view, setView] = useState<View>("all");
  const [activities, setActivities] = useState<Activity[]>([]);
  const [assignedQuotes, setAssignedQuotes] = useState<AssignedQuoteItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [companies, setCompanies] = useState<CompanyOption[]>([]);
  const [projects, setProjects] = useState<ProjectOption[]>([]);
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [users, setUsers] = useState<UserOption[]>([]);
  const [activityTypes, setActivityTypes] = useState<string[]>(DEFAULT_ACTIVITY_TYPES);
  const [profileId, setProfileId] = useState("");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingActivity, setEditingActivity] = useState<Activity | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Activity | null>(null);
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<ActivityForm>(emptyForm());
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [calendarActivities, setCalendarActivities] = useState<Activity[]>([]);
  const [calendarLoading, setCalendarLoading] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("new") === "1") {
      setEditingId(null);
      setEditingActivity(null);
      setForm(emptyForm());
      setShowForm(true);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const fetchActivities = useCallback(async () => {
    try {
      setError("");
      const params = new URLSearchParams({ page: String(page), limit: "50" });
      if (debouncedSearch) params.set("search", debouncedSearch);
      if (categoryFilter) params.set("category", categoryFilter);
      if (statusFilter) params.set("status", statusFilter);
      if (view === "my" && !profileId) {
        return;
      }
      if (view === "my") {
        params.set("assigneeId", profileId);
        params.set("limit", "200");
        const [actRes, qRes] = await Promise.all([
          fetch(`/api/activities?${params}`),
          fetch(`/api/quotations?assigneeId=${encodeURIComponent(profileId)}&limit=100`),
        ]);
        const data = await actRes.json();
        if (!actRes.ok) {
          setError(data.error || "Failed to load activities");
          return;
        }
        // My Tasks shows task/event work assigned to the current user.
        setActivities(
          (data.data || []).filter(
            (row: Activity) => row.category === "task" || row.category === "event"
          )
        );
        setTotal(data.pagination?.total || 0);
        if (qRes && qRes.ok) {
          const qData = await qRes.json().catch(() => ({}));
          const openQuotes = Array.isArray(qData.data)
            ? qData.data.filter(
                (q: AssignedQuoteItem) => q.status === "DRAFT" || q.status === "IN_REVIEW"
              )
            : [];
          setAssignedQuotes(openQuotes);
        } else {
          setAssignedQuotes([]);
        }
        return;
      }
      if (view === "calendar") return;
      const res = await fetch(`/api/activities?${params}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to load activities");
        return;
      }
      setActivities(data.data || []);
      setTotal(data.pagination?.total || 0);
    } catch (err) {
      setError("Failed to load activities");
      console.error("Failed to fetch activities:", err);
    } finally {
      setLoading(false);
    }
  }, [page, debouncedSearch, categoryFilter, statusFilter, view, profileId]);

  useEffect(() => {
    fetchActivities();
  }, [fetchActivities]);

  useCrmSync(["activity", "quotation", "opportunity", "lead", "company", "notification"], fetchActivities);

  useEffect(() => {
    fetch("/api/companies?limit=999")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setCompanies((d?.data || []).map((c: CompanyOption) => ({ id: c.id, name: c.name }))))
      .catch(() => {});
    fetch("/api/opportunities?limit=200")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setOpportunities(Array.isArray(d?.data) ? d.data : []))
      .catch(() => {});
    fetch("/api/leads?limit=200")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setLeads(Array.isArray(d?.data) ? d.data : []))
      .catch(() => {});
    fetch("/api/profile")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.id) {
          setProfileId(d.id);
          setUsers((current) =>
            current.some((user) => user.id === d.id) ? current : [...current, { id: d.id, name: d.name || d.email }]
          );
        }
      })
      .catch(() => {});
    fetch("/api/status-definitions?type=activity")
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => {
        if (Array.isArray(d) && d.length > 0) {
          setActivityTypes(d.map((s: { name: string }) => s.name));
        }
      })
      .catch(() => {});
    fetch("/api/users/assignable")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (Array.isArray(d?.data)) {
          const list = d.data
            .filter((user: { isActive?: boolean }) => user.isActive !== false)
            .map((user: { id: string; name: string }) => ({ id: user.id, name: user.name }));
          setUsers((prev) => {
            const seen = new Set(list.map((u: UserOption) => u.id));
            return [...list, ...prev.filter((u) => !seen.has(u.id))];
          });
        }
      })
      .catch(() => {});
  }, []);

  const loadCalendar = useCallback(async (month: Date) => {
    setCalendarLoading(true);
    try {
      const from = new Date(month.getFullYear(), month.getMonth(), 1).toISOString();
      const to = new Date(month.getFullYear(), month.getMonth() + 1, 0, 23, 59, 59, 999).toISOString();
      const res = await fetch(`/api/activities?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&limit=200`);
      const data = await res.json();
      if (res.ok) setCalendarActivities(Array.isArray(data.data) ? data.data : []);
    } catch {
      setCalendarActivities([]);
    } finally {
      setCalendarLoading(false);
    }
  }, []);

  useEffect(() => {
    if (view === "calendar") loadCalendar(calendarMonth);
  }, [view, calendarMonth, loadCalendar]);

  const handleCompanyChange = async (companyId: string) => {
    setForm((prev) => ({ ...prev, companyId, projectId: "" }));
    if (companyId) {
      try {
        const res = await fetch(`/api/projects?companyId=${companyId}&limit=999`);
        const data = await res.json();
        setProjects((data.data || []).map((p: ProjectOption) => ({ id: p.id, projectName: p.projectName })));
      } catch {
        setProjects([]);
      }
    } else {
      setProjects([]);
    }
  };

  const handleCategoryChange = (category: string) => {
    setForm((prev) => ({
      ...prev,
      category,
      type: CATEGORY_DEFAULT_TYPE[category] || prev.type,
      status:
        category === "task" || category === "event"
          ? prev.status === "Completed"
            ? "Open"
            : prev.status
          : prev.status === "Open"
            ? "Completed"
            : prev.status,
      assigneeId:
        (category === "task" || category === "event") && !prev.assigneeId ? profileId : prev.assigneeId,
    }));
  };

  const openCreate = (category?: string) => {
    setEditingId(null);
    setEditingActivity(null);
    setFormError("");
    const base = emptyForm();
    if (category) {
      base.category = category;
      base.type = CATEGORY_DEFAULT_TYPE[category] || base.type;
      base.status = category === "task" || category === "event" ? "Open" : "Completed";
      base.assigneeId = category === "task" || category === "event" ? profileId : "";
    }
    setForm(base);
    setShowForm(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");
    setSaving(true);
    try {
      const url = editingId ? `/api/activities/${editingId}` : "/api/activities";
      const method = editingId ? "PUT" : "POST";
      const body = editingId
        ? {
            category: form.category,
            type: form.type,
            status: form.status,
            assigneeId: form.assigneeId || null,
            date: form.date || null,
            time: form.time || null,
            performedBy: form.performedBy,
            contactPerson: form.contactPerson,
            description: form.description,
            result: form.result,
            nextAction: form.nextAction,
            nextFollowUp: form.nextFollowUp || null,
            dueDate: form.dueDate || null,
            endDate: form.endDate || null,
            allDay: form.allDay,
            notes: form.notes,
          }
        : {
            ...form,
            companyId: form.companyId || null,
            projectId: form.projectId || null,
            contactId: form.contactId || null,
            opportunityId: form.opportunityId || null,
            leadId: form.leadId || null,
            assigneeId: form.assigneeId || null,
            date: form.date || null,
            time: form.time || null,
            nextFollowUp: form.nextFollowUp || null,
            dueDate: form.dueDate || null,
            endDate: form.endDate || null,
            recurrenceRule: form.recurrenceRule || "",
            recurrenceInterval: form.recurrenceRule ? Number(form.recurrenceInterval) || 1 : undefined,
            recurrenceUntil: form.recurrenceUntil || null,
          };

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const firstField = data.fields ? Object.values(data.fields)[0] : null;
        setFormError(String(firstField || data.error || "Failed to save activity"));
        return;
      }
      if (data.seriesCount > 1) {
        toast.success(`Recurring activity created (${data.seriesCount} occurrences)`);
      } else if (data.automation?.opportunityAdvancedTo) {
        toast.success(`Activity saved · Opportunity moved to ${data.automation.opportunityAdvancedTo}`);
      } else if (data.automation?.leadAdvancedTo) {
        toast.success(`Activity saved · Lead moved to ${data.automation.leadAdvancedTo}`);
      } else {
        toast.success(editingId ? "Activity updated" : "Activity saved");
      }
      notifyCrmMutation(["activity", "opportunity", "lead", "company", "dashboard"]);
      setShowForm(false);
      setEditingId(null);
      setEditingActivity(null);
      setForm(emptyForm());
      fetchActivities();
      if (view === "calendar") loadCalendar(calendarMonth);
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = (activity: Activity) => {
    setFormError("");
    setEditingId(activity.id);
    setEditingActivity(activity);
    setForm({
      category: activity.category || "call",
      type: activity.type,
      status: activity.status || "Completed",
      companyId: activity.company?.id || "",
      projectId: activity.project?.id || "",
      contactId: "",
      opportunityId: activity.opportunityId || activity.opportunity?.id || "",
      leadId: activity.leadId || activity.lead?.id || "",
      assigneeId: activity.assigneeId || activity.assignee?.id || "",
      contactPerson: activity.contactPerson || "",
      performedBy: activity.performedBy || "",
      date: dateOnly(activity.date) || todayKey(),
      time: activity.time || "",
      allDay: Boolean(activity.allDay),
      dueDate: dateOnly(activity.dueDate),
      endDate: dateOnly(activity.endDate),
      description: activity.description || "",
      result: activity.result || "",
      nextAction: activity.nextAction || "",
      nextFollowUp: dateOnly(activity.nextFollowUp),
      recurrenceRule: activity.recurrenceRule || "",
      recurrenceInterval: activity.recurrenceInterval ? String(activity.recurrenceInterval) : "1",
      recurrenceUntil: dateOnly(activity.recurrenceUntil),
      notes: activity.notes || "",
    });
    setShowForm(true);
  };

  const markComplete = async (activity: Activity) => {
    const res = await fetch(`/api/activities/${activity.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "Completed", completedAt: new Date().toISOString() }),
    });
    if (res.ok) {
      toast.success("Task completed");
      notifyCrmMutation(["activity", "opportunity", "lead", "dashboard", "notification"]);
      fetchActivities();
    } else {
      const data = await res.json().catch(() => ({}));
      toast.error(data.error || "Failed to complete task");
    }
  };

  const quickUpdateActivity = async (
    activityId: string,
    patch: { status?: string; assigneeId?: string | null }
  ) => {
    const res = await fetch(`/api/activities/${activityId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      toast.success(
        patch.assigneeId !== undefined ? "Task reassigned & user notified" : `Status -> ${patch.status}`
      );
      notifyCrmMutation(["activity", "opportunity", "lead", "dashboard", "notification"]);
      fetchActivities();
    } else {
      const data = await res.json().catch(() => ({}));
      toast.error(data.error || "Failed to update task");
    }
  };

  const handleDelete = async (deleteSeries: boolean) => {
    if (!deleteTarget) return;
    const url = `/api/activities/${deleteTarget.id}${deleteSeries ? "?series=true" : ""}`;
    const res = await fetch(url, { method: "DELETE" });
    setDeleteTarget(null);
    if (res.ok) {
      toast.success(deleteSeries ? "Recurring series deleted" : "Activity deleted");
      fetchActivities();
      if (view === "calendar") loadCalendar(calendarMonth);
    } else {
      toast.error("Failed to delete activity");
    }
  };

  const myTasks = useMemo(
    () =>
      activities
        .filter((activity) => activity.category === "task" || activity.category === "event")
        .sort((a, b) => {
          const aDate = a.dueDate || a.date;
          const bDate = b.dueDate || b.date;
          return new Date(aDate).getTime() - new Date(bDate).getTime();
        }),
    [activities]
  );

  const calendarEvents = useMemo<CalendarEvent[]>(
    () =>
      calendarActivities.map((activity) => ({
        id: activity.id,
        date: dateOnly(activity.dueDate || activity.date),
        title: activity.type,
        subtitle: activity.company?.name || activity.description || undefined,
        tone: CATEGORY_TONE[activity.category || "call"] || "blue",
        onClick: () => handleEdit(activity),
      })),
    [calendarActivities]
  );

  const hasFilters = Boolean(search || debouncedSearch || categoryFilter || statusFilter);
  const isClosedStatus = (status?: string) =>
    (ACTIVITY_CLOSED_STATUSES as readonly string[]).includes(status || "");
  const today = todayKey();

  return (
    <div className="page">
      <PageHeader
        title="Tasks & Events"
        subtitle={
          view === "my"
            ? `${myTasks.length} task${myTasks.length === 1 ? "" : "s"} assigned to me`
            : `${total} activit${total === 1 ? "y" : "ies"} total`
        }
        actions={
          <>
            <Button variant="secondary" onClick={() => openCreate("task")}>
              <Check size={14} /> New Task
            </Button>
            <Button variant="secondary" onClick={() => openCreate("event")}>
              <CalendarClock size={14} /> New Event
            </Button>
            <Button variant="primary" onClick={() => openCreate()}>
              <Plus size={14} /> Log Activity
            </Button>
          </>
        }
      />

      <ErrorBanner message={error} />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-md border border-line bg-canvas p-0.5">
          {(
            [
              { id: "all", label: "All Activities", icon: ClipboardList },
              { id: "my", label: "My Tasks", icon: CheckCircle2 },
              { id: "calendar", label: "Calendar", icon: CalendarClock },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = view === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setView(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded px-3 py-1 text-[12px] font-medium transition-colors ${
                  active ? "bg-white text-[#1e3a8a] shadow-xs" : "text-ink-muted hover:text-ink"
                }`}
              >
                <Icon size={13} /> {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {view !== "calendar" && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <SearchInput
            placeholder="Search activities..."
            value={search}
            onChange={(value) => {
              setSearch(value);
              setPage(1);
            }}
          />
          <select
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Categories</option>
            {ACTIVITY_CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {CATEGORY_LABELS[category] || category}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Statuses</option>
            {ACTIVITY_STATUSES.map((status) => (
              <option key={status}>{status}</option>
            ))}
          </select>
        </div>
      )}

      {view === "calendar" && (
        <div className="page-scroll space-y-3">
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-ink-muted">
            {ACTIVITY_CATEGORIES.map((category) => (
              <span key={category} className="inline-flex items-center gap-1">
                <Badge color={CATEGORY_BADGE[category]}>{CATEGORY_LABELS[category]}</Badge>
              </span>
            ))}
          </div>
          {calendarLoading ? (
            <LoadingState message="Loading calendar…" />
          ) : (
            <MonthCalendar
              month={calendarMonth}
              onMonthChange={setCalendarMonth}
              events={calendarEvents}
              emptyHint="No activities scheduled this month."
            />
          )}
        </div>
      )}

      {view === "my" && (
        <div className="page-scroll space-y-4">
          {assignedQuotes.length > 0 && (
            <div className="rounded-md border border-line bg-white p-3.5">
              <div className="mb-2 flex items-center justify-between">
                <h2 className="m-0 text-[13px] font-semibold text-ink">
                  Assigned Quotation Prep ({assignedQuotes.length})
                </h2>
                <Link href="/quotations" className="text-[11.5px] font-medium text-navy hover:underline">
                  View all quotations →
                </Link>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {assignedQuotes.map((q) => {
                  const countdown = q.dueDate ? bidDeadlineCountdown(q.dueDate) : null;
                  return (
                    <Link
                      key={q.id}
                      href={`/quotations/${q.id}`}
                      className="block rounded border border-line/80 bg-[#fafaf9] p-2.5 no-underline transition-colors hover:border-brand hover:bg-white"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[12px] font-bold text-navy">
                          {q.quoteNumber}
                        </span>
                        <div className="flex items-center gap-1">
                          <Badge
                            color={
                              q.priority === "Urgent"
                                ? "red"
                                : q.priority === "High"
                                  ? "yellow"
                                  : "blue"
                            }
                          >
                            {q.priority || "Normal"}
                          </Badge>
                          <Badge color={q.status === "IN_REVIEW" ? "yellow" : "gray"}>
                            {q.status}
                          </Badge>
                        </div>
                      </div>
                      <div className="mt-1 truncate text-[12.5px] font-medium text-ink">
                        {q.title}
                      </div>
                      <div className="mt-1 flex items-center justify-between text-[11px] text-ink-muted">
                        <span className="truncate">{q.company?.name || "No account"}</span>
                        {countdown ? (
                          <Badge color={countdown.tone}>{countdown.label}</Badge>
                        ) : q.dueDate ? (
                          <span>Due {new Date(q.dueDate).toLocaleDateString("en-PH")}</span>
                        ) : (
                          <span>No deadline</span>
                        )}
                      </div>
                    </Link>
                  );
                })}
              </div>
            </div>
          )}

          {!loading && myTasks.length === 0 && assignedQuotes.length === 0 ? (
            <EmptyState
              message="No tasks or quotation assignments are assigned to you."
              action={
                <Button variant="primary" size="sm" onClick={() => openCreate("task")}>
                  <Plus size={14} /> New Task
                </Button>
              }
            />
          ) : myTasks.length > 0 ? (
            <Table columns={["Due", "Task / Event", "Account / Record", "Assignee", "Status", "Actions"]}>
              {myTasks.map((activity) => {
                const dueKey = dateOnly(activity.dueDate || activity.date);
                const overdue = !isClosedStatus(activity.status) && dueKey && dueKey < today;
                return (
                  <tr key={activity.id} className="text-[12px]">
                    <td className={`whitespace-nowrap ${overdue ? "font-semibold text-danger" : "text-ink-muted"}`}>
                      {dueKey ? new Date(`${dueKey}T00:00:00`).toLocaleDateString("en-PH") : "—"}
                      {overdue && (
                        <div className="mt-0.5">
                          <Badge color="red">Overdue</Badge>
                        </div>
                      )}
                    </td>
                    <td className="max-w-[280px]">
                      <div className="flex items-center gap-1.5">
                        <Badge color={CATEGORY_BADGE[activity.category || "call"] || "gray"}>
                          {CATEGORY_LABELS[activity.category || "call"] || activity.category}
                        </Badge>
                        <span className="font-medium text-ink">{activity.type}</span>
                      </div>
                      <div className="mt-0.5 truncate text-ink-muted" title={activity.description || undefined}>
                        {activity.description || "—"}
                        {activity.recurrenceRule
                          ? ` · Repeats ${RECURRENCE_LABELS[activity.recurrenceRule] || activity.recurrenceRule}`
                          : ""}
                      </div>
                    </td>
                    <td className="text-ink-muted">
                      {activity.company ? (
                        <Link href={`/companies/${activity.company.id}`} className="text-brand hover:underline">
                          {activity.company.name}
                        </Link>
                      ) : activity.opportunityId ? (
                        <Link href={`/opportunities/${activity.opportunityId}`} className="text-brand hover:underline">
                          Opportunity
                        </Link>
                      ) : activity.leadId ? (
                        <span>Lead inquiry</span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td>
                      <select
                        aria-label="Task assignee"
                        className="w-32 text-[11.5px]"
                        value={activity.assigneeId || activity.assignee?.id || ""}
                        onChange={(e) =>
                          quickUpdateActivity(activity.id, { assigneeId: e.target.value || null })
                        }
                      >
                        <option value="">Unassigned</option>
                        {users.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <select
                        aria-label="Task status"
                        className="w-28 text-[11.5px]"
                        value={activity.status || "Open"}
                        onChange={(e) => quickUpdateActivity(activity.id, { status: e.target.value })}
                      >
                        {ACTIVITY_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="whitespace-nowrap">
                      {!isClosedStatus(activity.status) && (
                        <Button variant="ghost" size="sm" onClick={() => markComplete(activity)}>
                          <Check size={12} /> Complete
                        </Button>
                      )}
                      <Button variant="ghost" size="sm" onClick={() => handleEdit(activity)}>
                        <Pencil size={12} /> Edit
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </Table>
          ) : null}
        </div>
      )}

      {view === "all" && (
        <div className="page-scroll">
          {!loading && activities.length === 0 && !hasFilters && !error ? (
            <EmptyState
              message="No activities yet — log a call, email, task, or meeting."
              action={
                <Button variant="primary" size="sm" onClick={() => openCreate()}>
                  <Plus size={14} /> Log Activity
                </Button>
              }
            />
          ) : (
            <Table columns={["Date", "Category", "Type", "Company / Record", "Contact", "Description", "Status", "Actions"]}>
              {activities.map((a) => {
                const Icon = TYPE_ICON[a.type] || ClipboardList;
                const overdue =
                  !isClosedStatus(a.status) &&
                  a.dueDate &&
                  dateOnly(a.dueDate) < today;
                return (
                  <tr key={a.id} className="text-[12px]">
                    <td className="whitespace-nowrap text-ink-muted">
                      {new Date(a.date).toLocaleDateString("en-PH")}
                    </td>
                    <td>
                      <Badge color={CATEGORY_BADGE[a.category || "call"] || "gray"}>
                        {CATEGORY_LABELS[a.category || "call"] || a.category}
                      </Badge>
                    </td>
                    <td>
                      <Badge color={TYPE_BADGE[a.type] || "gray"}>
                        <span className="inline-flex items-center gap-1">
                          <Icon size={11} /> {a.type}
                        </span>
                      </Badge>
                    </td>
                    <td className="font-medium text-ink">
                      {a.company ? (
                        <Link href={`/companies/${a.company.id}`} className="text-brand hover:underline">
                          {a.company.name}
                        </Link>
                      ) : a.opportunity?.id ? (
                        <Link href={`/opportunities/${a.opportunity.id}`} className="text-brand hover:underline">
                          Opportunity
                        </Link>
                      ) : a.lead ? (
                        <span>{a.lead.title || a.lead.companyName || "Lead inquiry"}</span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="text-ink-muted">
                      {a.contactPerson || a.assignee?.name || "—"}
                    </td>
                    <td className="max-w-[240px] truncate text-ink" title={a.description || undefined}>
                      {a.description || "—"}
                    </td>
                    <td>
                      <Badge
                        color={
                          isClosedStatus(a.status)
                            ? a.status === "Cancelled"
                              ? "gray"
                              : "green"
                            : overdue
                              ? "red"
                              : "yellow"
                        }
                      >
                        {overdue ? "Overdue" : a.status || "Completed"}
                      </Badge>
                    </td>
                    <td className="whitespace-nowrap">
                      {!isClosedStatus(a.status) && (
                        <Button variant="ghost" size="sm" onClick={() => markComplete(a)} title="Mark complete">
                          <Check size={12} />
                        </Button>
                      )}
                      <Button variant="ghost" size="sm" onClick={() => handleEdit(a)}>
                        <Pencil size={12} /> Edit
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-danger"
                        onClick={() => setDeleteTarget(a)}
                      >
                        <Trash2 size={12} /> Delete
                      </Button>
                    </td>
                  </tr>
                );
              })}
              {activities.length === 0 && (
                <EmptyRow colSpan={8} message={loading ? "Loading…" : "No activities found"} />
              )}
            </Table>
          )}
        </div>
      )}

      {view === "all" && total > 50 && <Pagination page={page} total={total} onPage={setPage} />}

      <Drawer
        open={showForm}
        title={editingId ? "Edit Activity" : "Log Activity"}
        onClose={() => {
          setShowForm(false);
          setEditingId(null);
          setEditingActivity(null);
        }}
        width={600}
        footer={
          <div className="flex justify-end gap-2">
            <Button
              variant="secondary"
              onClick={() => {
                setShowForm(false);
                setEditingId(null);
                setEditingActivity(null);
              }}
            >
              Cancel
            </Button>
            <Button type="submit" form="activity-drawer-form" variant="primary" busy={saving}>
              {editingId ? "Update Activity" : form.recurrenceRule ? "Create Recurrence" : "Save Activity"}
            </Button>
          </div>
        }
      >
        <form id="activity-drawer-form" onSubmit={handleSubmit}>
          <ErrorBanner message={formError} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="Category">
              <select
                className="w-full"
                value={form.category}
                onChange={(e) => handleCategoryChange(e.target.value)}
              >
                {ACTIVITY_CATEGORIES.map((category) => (
                  <option key={category} value={category}>
                    {CATEGORY_LABELS[category] || category}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Type" required>
              <select
                required
                className="w-full"
                value={form.type}
                onChange={(e) => setForm({ ...form, type: e.target.value })}
              >
                {(activityTypes.includes(form.type)
                  ? activityTypes
                  : [form.type, ...activityTypes].filter(Boolean)
                ).map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </FormField>
            <FormField label="Status">
              <select
                className="w-full"
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
              >
                {ACTIVITY_STATUSES.map((status) => (
                  <option key={status}>{status}</option>
                ))}
              </select>
            </FormField>
            <FormField label="Assigned To">
              <div className="flex gap-1.5">
                <select
                  className="w-full"
                  value={form.assigneeId}
                  onChange={(e) => setForm({ ...form, assigneeId: e.target.value })}
                >
                  <option value="">Unassigned</option>
                  {users.map((user) => (
                    <option key={user.id} value={user.id}>
                      {user.name}
                    </option>
                  ))}
                </select>
                {profileId && form.assigneeId !== profileId && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setForm({ ...form, assigneeId: profileId })}
                  >
                    Me
                  </Button>
                )}
              </div>
            </FormField>
            {!editingId && (
              <>
                <FormField label="Company / Account">
                  <select
                    className="w-full"
                    value={form.companyId}
                    onChange={(e) => handleCompanyChange(e.target.value)}
                  >
                    <option value="">Select company</option>
                    {companies.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </FormField>
                <FormField label="Opportunity">
                  <select
                    className="w-full"
                    value={form.opportunityId}
                    onChange={(e) => setForm({ ...form, opportunityId: e.target.value })}
                  >
                    <option value="">None</option>
                    {opportunities.map((opportunity) => (
                      <option key={opportunity.id} value={opportunity.id}>
                        {opportunity.company?.name || "Walk-in"} —{" "}
                        {LEAD_TYPE_LABELS[opportunity.type] || opportunity.type}
                      </option>
                    ))}
                  </select>
                </FormField>
              </>
            )}
            {editingId && editingActivity && (
              <div className="sm:col-span-2 rounded-md border border-line bg-canvas px-3 py-2 text-[12px] text-ink-muted">
                Linked to:{" "}
                {editingActivity.company?.name ||
                  (editingActivity.opportunityId ? "Opportunity" : editingActivity.leadId ? "Lead inquiry" : "No record")}
              </div>
            )}
            <FormField label="Date" required>
              <input
                type="date"
                required
                className="w-full"
                value={form.date}
                onChange={(e) => setForm({ ...form, date: e.target.value })}
              />
            </FormField>
            {(form.category === "task" || form.category === "event") ? (
              <FormField label="Due Date">
                <input
                  type="date"
                  className="w-full"
                  value={form.dueDate}
                  onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                />
              </FormField>
            ) : (
              <FormField label="Time">
                <input
                  type="time"
                  className="w-full"
                  value={form.time}
                  onChange={(e) => setForm({ ...form, time: e.target.value })}
                />
              </FormField>
            )}
            <FormField label="Description" span={2}>
              <textarea
                rows={2}
                className="w-full"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </FormField>

            <CollapsibleSection
              title="More details (project/lead links, recurrence, outcome, follow-up, notes)"
              defaultOpen={Boolean(editingId || form.projectId || form.leadId || form.recurrenceRule || form.result || form.nextAction || form.nextFollowUp)}
              className="sm:col-span-2"
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {!editingId && (
                  <>
                    <FormField label="Project">
                      <select
                        className="w-full"
                        value={form.projectId}
                        onChange={(e) => setForm({ ...form, projectId: e.target.value })}
                      >
                        <option value="">Select project</option>
                        {projects.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.projectName}
                          </option>
                        ))}
                      </select>
                    </FormField>
                    <FormField label="Lead (Inquiry)">
                      <select
                        className="w-full"
                        value={form.leadId}
                        onChange={(e) => setForm({ ...form, leadId: e.target.value })}
                      >
                        <option value="">None</option>
                        {leads.map((lead) => (
                          <option key={lead.id} value={lead.id}>
                            {lead.title || lead.companyName || lead.contactName || "Untitled inquiry"}
                          </option>
                        ))}
                      </select>
                    </FormField>
                  </>
                )}
                {(form.category === "task" || form.category === "event") && (
                  <>
                    <FormField label="Time">
                      <input
                        type="time"
                        className="w-full"
                        value={form.time}
                        onChange={(e) => setForm({ ...form, time: e.target.value })}
                      />
                    </FormField>
                    {form.category === "event" && (
                      <FormField label="End Date">
                        <input
                          type="date"
                          className="w-full"
                          value={form.endDate}
                          onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                        />
                      </FormField>
                    )}
                    <label className="flex items-center gap-2 text-[12px] text-ink">
                      <input
                        type="checkbox"
                        checked={form.allDay}
                        onChange={(e) => setForm({ ...form, allDay: e.target.checked })}
                      />
                      All day
                    </label>
                  </>
                )}
                {!editingId && (
                  <>
                    <FormField label="Recurrence">
                      <select
                        className="w-full"
                        value={form.recurrenceRule}
                        onChange={(e) => setForm({ ...form, recurrenceRule: e.target.value })}
                      >
                        <option value="">Does not repeat</option>
                        <option value="daily">Daily</option>
                        <option value="weekly">Weekly</option>
                        <option value="monthly">Monthly</option>
                      </select>
                    </FormField>
                    {form.recurrenceRule && (
                      <>
                        <FormField label="Repeat Every">
                          <IntegerInput
                            min={1}
                            max={365}
                            value={form.recurrenceInterval}
                            onChange={(value) => setForm({ ...form, recurrenceInterval: value })}
                          />
                        </FormField>
                        <FormField label="Repeat Until">
                          <input
                            type="date"
                            className="w-full"
                            value={form.recurrenceUntil}
                            onChange={(e) => setForm({ ...form, recurrenceUntil: e.target.value })}
                          />
                        </FormField>
                      </>
                    )}
                  </>
                )}
                <FormField label="Contact Person">
                  <input
                    className="w-full"
                    value={form.contactPerson}
                    onChange={(e) => setForm({ ...form, contactPerson: e.target.value })}
                  />
                </FormField>
                <FormField label="Performed By">
                  <input
                    className="w-full"
                    value={form.performedBy}
                    onChange={(e) => setForm({ ...form, performedBy: e.target.value })}
                    placeholder="Defaults to you"
                  />
                </FormField>
                <FormField label="Result">
                  <input
                    className="w-full"
                    value={form.result}
                    onChange={(e) => setForm({ ...form, result: e.target.value })}
                    placeholder="Completed, No Answer, Scheduled..."
                  />
                </FormField>
                <FormField label="Next Action">
                  <input
                    className="w-full"
                    value={form.nextAction}
                    onChange={(e) => setForm({ ...form, nextAction: e.target.value })}
                  />
                </FormField>
                <FormField label="Next Follow-Up" span={2}>
                  <input
                    type="date"
                    className="w-full"
                    value={form.nextFollowUp}
                    onChange={(e) => setForm({ ...form, nextFollowUp: e.target.value })}
                  />
                </FormField>
                <FormField label="Notes" span={2}>
                  <textarea
                    rows={2}
                    className="w-full"
                    value={form.notes}
                    onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  />
                </FormField>
              </div>
            </CollapsibleSection>
          </div>
        </form>
      </Drawer>

      {deleteTarget && deleteTarget.seriesId ? (
        <Modal
          open
          title="Delete recurring activity"
          onClose={() => setDeleteTarget(null)}
          width={460}
        >
          <p className="text-[13px] text-ink">
            This activity is part of a recurring series. Delete only this occurrence, or the whole series?
          </p>
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <Button variant="secondary" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={() => handleDelete(true)}>
              Delete series
            </Button>
            <Button variant="danger" onClick={() => handleDelete(false)}>
              Delete this occurrence
            </Button>
          </div>
        </Modal>
      ) : (
        <ConfirmDialog
          open={deleteTarget !== null}
          title="Delete activity"
          message={`Delete activity "${deleteTarget?.description || deleteTarget?.type || ""}"? This cannot be undone.`}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={() => handleDelete(false)}
        />
      )}
    </div>
  );
}
