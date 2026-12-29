"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  Building2,
  CalendarClock,
  FolderKanban,
  MapPin,
  Pencil,
  Trash2,
  User,
} from "lucide-react";
import { toast } from "sonner";
import type { Project } from "@/lib/types";
import { LEAD_TYPE_LABELS, PROJECT_SUB_STATUSES } from "@/lib/enums";
import { notifyCrmMutation, useCrmSync } from "@/lib/crm-sync";
import { HighlightsPanel } from "@/components/crm/highlights-panel";
import { RecordHeader } from "@/components/crm/record-header";
import { RecordPath } from "@/components/crm/record-path";
import { RecordTabs } from "@/components/crm/record-tabs";
import { ActivityFeed } from "@/components/crm/activity-feed";
import { DocumentsPanel } from "@/components/crm/documents-panel";
import { CustomFieldsPanel } from "@/components/crm/custom-fields-panel";
import { fmtMoney } from "@/lib/format-number";
import { useCapabilities } from "@/components/shell/capabilities-context";
import {
  Badge,
  Button,
  ConfirmDialog,
  Drawer,
  ErrorBanner,
  FormField,
  LoadingState,
} from "@/components/ui";

const DEFAULT_PROJECT_STATUSES = [
  "Quotation",
  "Approved",
  "Installation",
  "Testing",
  "Commissioning",
  "Completed",
  "On Hold",
  "Cancelled",
];
const SUB_STATUSES = [...PROJECT_SUB_STATUSES];

const fmtDate = (value?: string | null) =>
  value
    ? new Date(value).toLocaleDateString("en-PH", {
        year: "numeric",
        month: "short",
        day: "numeric",
      })
    : "—";

function subStatusColor(value?: string | null): "green" | "red" | "yellow" | "blue" | "gray" {
  if (!value) return "gray";
  if (value === "Completed" || value === "Passed") return "green";
  if (value === "Failed" || value === "Deficiencies") return "red";
  if (value === "In Progress") return "yellow";
  return "blue";
}

export default function ProjectDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const caps = useCapabilities();
  const canViewCost = caps.has("cost.view");
  const [project, setProject] = useState<Project | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [activeTab, setActiveTab] = useState("details");
  const [statuses, setStatuses] = useState<string[]>(DEFAULT_PROJECT_STATUSES);
  const [form, setForm] = useState({
    projectName: "",
    projectLocation: "",
    projectType: "",
    status: "Approved",
    assignedTo: "",
    startDate: "",
    targetCompletion: "",
    actualCompletion: "",
    installationStatus: "",
    testingStatus: "",
    commissioningStatus: "",
    remarks: "",
  });

  const load = useCallback(async () => {
    try {
      setError("");
      const res = await fetch(`/api/projects/${id}`);
      if (!res.ok) {
        setError("Project not found");
        return;
      }
      setProject((await res.json()) as Project);
    } catch {
      setError("Failed to load project");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  useCrmSync(["project", "opportunity", "quotation", "activity", "company", "status"], load);

  const advanceProjectStage = async (nextStatus: string) => {
    if (!project || nextStatus === project.status || saving) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/projects/${project.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: nextStatus,
          ...(project.version !== undefined ? { version: project.version } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || "Failed to update project status");
        if (res.status === 409) await load();
        return;
      }
      toast.success(`Project moved to ${nextStatus}`);
      notifyCrmMutation(["project", "opportunity", "company", "dashboard"]);
      await load();
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    fetch("/api/status-definitions?type=project")
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => {
        if (Array.isArray(d) && d.length > 0) {
          setStatuses(d.map((s: { name: string }) => s.name));
        }
      })
      .catch(() => {});
  }, []);

  const openEdit = () => {
    if (!project) return;
    setFormError("");
    setForm({
      projectName: project.projectName,
      projectLocation: project.projectLocation || "",
      projectType: project.projectType || "",
      status: project.status,
      assignedTo: project.assignedTo || "",
      startDate: project.startDate ? String(project.startDate).slice(0, 10) : "",
      targetCompletion: project.targetCompletion ? String(project.targetCompletion).slice(0, 10) : "",
      actualCompletion: project.actualCompletion ? String(project.actualCompletion).slice(0, 10) : "",
      installationStatus: project.installationStatus || "",
      testingStatus: project.testingStatus || "",
      commissioningStatus: project.commissioningStatus || "",
      remarks: project.remarks || "",
    });
    setEditOpen(true);
  };

  const saveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!project) return;
    setSaving(true);
    setFormError("");
    try {
      const res = await fetch(`/api/projects/${project.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          startDate: form.startDate || null,
          targetCompletion: form.targetCompletion || null,
          actualCompletion: form.actualCompletion || null,
          installationStatus: form.installationStatus || null,
          testingStatus: form.testingStatus || null,
          commissioningStatus: form.commissioningStatus || null,
          ...(project.version !== undefined ? { version: project.version } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFormError(data.error || "Failed to update project");
        if (res.status === 409) await load();
        return;
      }
      toast.success("Project updated");
      notifyCrmMutation(["project", "opportunity", "company", "dashboard"]);
      setEditOpen(false);
      await load();
    } finally {
      setSaving(false);
    }
  };

  const deleteProject = async () => {
    if (!project) return;
    setDeleteOpen(false);
    const res = await fetch(`/api/projects/${project.id}`, { method: "DELETE" });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      toast.error(data.error || "Failed to delete project");
      return;
    }
    toast.success("Project deleted");
    router.push("/projects");
  };

  if (loading) {
    return (
      <div className="page page-center">
        <LoadingState message="Loading project…" />
      </div>
    );
  }

  if (error || !project) {
    return (
      <div className="page page-center">
        <ErrorBanner message={error || "Project not found"}>
          <Link href="/projects" className="btn btn-secondary btn-sm">
            Back to Projects
          </Link>
        </ErrorBanner>
      </div>
    );
  }

  const companyName = project.company?.name || "—";
  const contactName = project.contact
    ? `${project.contact.firstName} ${project.contact.lastName || ""}`.trim()
    : "—";

  return (
    <div className="page !pt-0">
      <RecordHeader
        backHref="/projects"
        backLabel="Projects"
        title={project.projectName}
        subtitle={companyName}
        statusBadge={<Badge color="blue">{project.status}</Badge>}
        primaryAction={
          <Button variant="primary" size="sm" onClick={openEdit}>
            <Pencil size={13} /> Edit Project
          </Button>
        }
        secondaryActions={
          <>
            <Link
              href={`/projects/schedule?projectId=${encodeURIComponent(project.id)}`}
              className="btn btn-secondary btn-sm"
            >
              Schedule
            </Link>
            <Link
              href={`/projects/billing?projectId=${encodeURIComponent(project.id)}`}
              className="btn btn-secondary btn-sm"
            >
              Billing &amp; Collections
            </Link>
            <Link
              href={`/companies/${project.company.id}`}
              className="btn btn-secondary btn-sm"
            >
              <Building2 size={13} /> Company
            </Link>
            <Button
              variant="ghost"
              size="sm"
              className="text-danger"
              onClick={() => setDeleteOpen(true)}
            >
              <Trash2 size={13} /> Delete
            </Button>
          </>
        }
      />

      <div className="page-scroll pt-4">
        <ErrorBanner message={error} />

        <HighlightsPanel
          items={[
            { label: "Status", value: project.status },
            { label: "Location", value: project.projectLocation || "—" },
            { label: "Project type", value: project.projectType || "—" },
            { label: "Target completion", value: fmtDate(project.targetCompletion) },
            { label: "Assigned to", value: project.assignedTo || "Unassigned" },
          ]}
        />

        <div className="mt-3">
          <RecordPath
            title="Delivery path"
            stages={statuses.map((name) => ({ key: name, label: name }))}
            currentStageKey={project.status}
            terminalBadge={
              project.status === "Cancelled" || project.status === "On Hold"
                ? { label: project.status, color: project.status === "Cancelled" ? "red" : "yellow" }
                : null
            }
            onStageClick={!saving ? (stageKey) => void advanceProjectStage(stageKey) : undefined}
          />
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="overflow-hidden rounded-lg border border-line bg-white shadow-[0_1px_2px_rgba(17,24,39,0.03)] lg:col-span-2">
            <RecordTabs
              tabs={[
                { id: "details", label: "Details & 360" },
                { id: "activity", label: "Activity & Tasks", count: project.activities?.length ?? 0 },
                { id: "documents", label: "Documents", count: project.documents?.length ?? 0 },
                { id: "fields", label: "Custom Fields" },
              ]}
              activeTab={activeTab}
              onChange={setActiveTab}
            />

            <div className="space-y-5 p-4">
              {activeTab === "details" && (
                <>
                  <dl className="grid grid-cols-1 gap-x-6 gap-y-3.5 text-[13px] sm:grid-cols-2">
                    <div>
                      <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                        Company
                      </dt>
                      <dd className="mt-0.5 flex items-center gap-2 font-medium text-ink">
                        <Building2 size={14} className="shrink-0 text-ink-muted" />
                        <Link
                          href={`/companies/${project.company.id}`}
                          className="text-brand hover:underline"
                        >
                          {companyName}
                        </Link>
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                        Contact
                      </dt>
                      <dd className="mt-0.5 flex items-center gap-2 font-medium text-ink">
                        <User size={14} className="shrink-0 text-ink-muted" />
                        {project.contact ? (
                          <Link
                            href={`/contacts/${project.contact.id}`}
                            className="text-brand hover:underline"
                          >
                            {contactName}
                          </Link>
                        ) : (
                          <span>{contactName}</span>
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                        Location
                      </dt>
                      <dd className="mt-0.5 flex items-center gap-2 font-medium text-ink">
                        <MapPin size={14} className="shrink-0 text-ink-muted" />
                        <span>{project.projectLocation || "—"}</span>
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                        Project type
                      </dt>
                      <dd className="mt-0.5 font-medium text-ink">{project.projectType || "—"}</dd>
                    </div>
                    <div>
                      <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                        Assigned to
                      </dt>
                      <dd className="mt-0.5 font-medium text-ink">{project.assignedTo || "—"}</dd>
                    </div>
                    {project.opportunity && (
                      <div>
                        <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                          Source Opportunity
                        </dt>
                        <dd className="mt-0.5 font-medium">
                          <Link href={`/opportunities/${project.opportunity.id}`} className="text-brand hover:underline">
                            {LEAD_TYPE_LABELS[project.opportunity.type] || project.opportunity.type} ({project.opportunity.status})
                          </Link>
                        </dd>
                      </div>
                    )}
                    {project.quotation && (
                      <div>
                        <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                          Accepted Quotation
                        </dt>
                        <dd className="mt-0.5 font-medium">
                          <Link href={`/quotations/${project.quotation.id}`} className="font-mono text-[#1e3a8a] hover:underline">
                            {project.quotation.quoteNumber} — {project.quotation.title}
                          </Link>
                        </dd>
                      </div>
                    )}
                    <div>
                      <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                        Source
                      </dt>
                      <dd className="mt-0.5 font-medium text-ink">{project.source || "—"}</dd>
                    </div>
                    <div>
                      <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                        Quotation date
                      </dt>
                      <dd className="mt-0.5 flex items-center gap-2 font-medium text-ink tabular-nums">
                        <CalendarClock size={14} className="shrink-0 text-ink-muted" />
                        <span>{fmtDate(project.quotationDate)}</span>
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                        Start date
                      </dt>
                      <dd className="mt-0.5 font-medium text-ink tabular-nums">{fmtDate(project.startDate)}</dd>
                    </div>
                    <div>
                      <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                        Target completion
                      </dt>
                      <dd className="mt-0.5 font-medium text-ink tabular-nums">
                        {fmtDate(project.targetCompletion)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                        Actual completion
                      </dt>
                      <dd className="mt-0.5 font-medium text-ink tabular-nums">
                        {fmtDate(project.actualCompletion)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                        Created
                      </dt>
                      <dd className="mt-0.5 font-medium text-ink tabular-nums">{fmtDate(project.createdAt)}</dd>
                    </div>
                    <div className="sm:col-span-2">
                      <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                        Remarks
                      </dt>
                      <dd className="mt-1 whitespace-pre-wrap text-[13px] leading-relaxed text-ink">
                        {project.remarks || "No remarks yet."}
                      </dd>
                    </div>
                  </dl>

                  {project.summary360 && (
                    <section className="border-t border-line pt-4">
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <h2 className="text-[13px] font-semibold text-ink">Execution 360 Summary</h2>
                        <span className="text-[11px] text-ink-muted">Live Billing, Procurement, WBS &amp; Service</span>
                      </div>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <Link
                          href={`/projects/billing?projectId=${encodeURIComponent(project.id)}`}
                          className="rounded-lg border border-line bg-canvas p-3 transition-colors hover:border-[#1e3a8a]/50"
                        >
                          <div className="text-[11px] font-semibold uppercase tracking-[0.05em] text-ink-muted">Billing &amp; Collections</div>
                          <div className="mt-1 text-[14px] font-semibold text-ink tabular-nums">{fmtMoney(project.summary360.collectedTotal)} collected</div>
                          <div className="text-[11.5px] text-ink-muted tabular-nums">
                            of {fmtMoney(project.summary360.invoicedTotal)} invoiced ({project.summary360.milestonesInvoiced}/{project.summary360.milestonesTotal} milestones)
                          </div>
                        </Link>
                        <Link
                          href="/purchasing/purchase-orders"
                          className="rounded-lg border border-line bg-canvas p-3 transition-colors hover:border-[#1e3a8a]/50"
                        >
                          <div className="text-[11px] font-semibold uppercase tracking-[0.05em] text-ink-muted">Purchase Orders</div>
                          <div className="mt-1 text-[14px] font-semibold text-ink tabular-nums">{project.summary360.openPoCount} open PO(s)</div>
                          <div className="text-[11.5px] text-ink-muted tabular-nums">
                            {canViewCost && project.summary360.poTotalAmount !== undefined && project.summary360.poTotalAmount !== null
                              ? `Committed: ${fmtMoney(project.summary360.poTotalAmount)}`
                              : "Procurement tracking"}
                          </div>
                        </Link>
                        <Link
                          href={`/projects/schedule?projectId=${encodeURIComponent(project.id)}`}
                          className="rounded-lg border border-line bg-canvas p-3 transition-colors hover:border-[#1e3a8a]/50"
                        >
                          <div className="text-[11px] font-semibold uppercase tracking-[0.05em] text-ink-muted">WBS Schedule</div>
                          <div className="mt-1 text-[14px] font-semibold text-ink tabular-nums">{project.summary360.avgTaskProgress}% avg progress</div>
                          <div className="text-[11.5px] text-ink-muted tabular-nums">
                            {project.summary360.tasksCompleted}/{project.summary360.tasksTotal} tasks completed
                          </div>
                        </Link>
                        <Link
                          href="/operations/service"
                          className="rounded-lg border border-line bg-canvas p-3 transition-colors hover:border-[#1e3a8a]/50"
                        >
                          <div className="text-[11px] font-semibold uppercase tracking-[0.05em] text-ink-muted">Warranty &amp; Service</div>
                          <div className="mt-1 text-[14px] font-semibold text-ink tabular-nums">{project.summary360.openTicketCount} open ticket(s)</div>
                          <div className="text-[11.5px] text-ink-muted">PMS &amp; dispatch queue</div>
                        </Link>
                      </div>
                    </section>
                  )}
                </>
              )}

              {activeTab === "activity" && (
                <ActivityFeed
                  projectId={project.id}
                  companyId={project.companyId || project.company.id}
                  activities={project.activities ?? []}
                  onCreated={load}
                  emptyMessage="No activities logged for this project yet."
                />
              )}

              {activeTab === "documents" && (
                <DocumentsPanel
                  documents={project.documents ?? []}
                  filters={{ projectId: project.id }}
                  onChanged={load}
                  defaultCategory="Other"
                  emptyMessage="No documents attached to this project yet."
                />
              )}

              {activeTab === "fields" && (
                <CustomFieldsPanel entity="project" recordId={project.id} />
              )}
            </div>
          </div>

          <aside className="space-y-4">
            <section className="rounded-lg border border-line bg-white p-4 shadow-[0_1px_2px_rgba(17,24,39,0.03)]">
              <h2 className="mb-3 flex items-center gap-1.5 text-[13px] font-semibold text-ink">
                <FolderKanban size={14} className="text-[#1e3a8a]" /> Delivery status
              </h2>
              <dl className="space-y-3 text-[13px]">
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-ink-muted">Installation</dt>
                  <dd>
                    {project.installationStatus ? (
                      <Badge color={subStatusColor(project.installationStatus)}>
                        {project.installationStatus}
                      </Badge>
                    ) : (
                      "—"
                    )}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-ink-muted">Testing</dt>
                  <dd>
                    {project.testingStatus ? (
                      <Badge color={subStatusColor(project.testingStatus)}>
                        {project.testingStatus}
                      </Badge>
                    ) : (
                      "—"
                    )}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-ink-muted">Commissioning</dt>
                  <dd>
                    {project.commissioningStatus ? (
                      <Badge color={subStatusColor(project.commissioningStatus)}>
                        {project.commissioningStatus}
                      </Badge>
                    ) : (
                      "—"
                    )}
                  </dd>
                </div>
              </dl>
              <div className="mt-4 border-t border-line pt-3">
                <Button variant="secondary" size="sm" onClick={openEdit}>
                  <Pencil size={12} /> Update delivery status
                </Button>
              </div>
            </section>
          </aside>
        </div>
      </div>

      <Drawer
        open={editOpen}
        title="Edit Project"
        onClose={() => setEditOpen(false)}
        width={580}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setEditOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="project-edit-form" variant="primary" busy={saving}>
              Save Project
            </Button>
          </div>
        }
      >
        <form id="project-edit-form" onSubmit={saveEdit} className="space-y-3">
          <ErrorBanner message={formError} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="Project Name" required span={2}>
              <input
                required
                className="w-full"
                value={form.projectName}
                onChange={(e) => setForm({ ...form, projectName: e.target.value })}
              />
            </FormField>
            <FormField label="Status">
              <select
                className="w-full"
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
              >
                {statuses.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Project Type">
              <input
                className="w-full"
                value={form.projectType}
                onChange={(e) => setForm({ ...form, projectType: e.target.value })}
              />
            </FormField>
            <FormField label="Location">
              <input
                className="w-full"
                value={form.projectLocation}
                onChange={(e) => setForm({ ...form, projectLocation: e.target.value })}
              />
            </FormField>
            <FormField label="Assigned To">
              <input
                className="w-full"
                value={form.assignedTo}
                onChange={(e) => setForm({ ...form, assignedTo: e.target.value })}
              />
            </FormField>
            <FormField label="Start Date">
              <input
                type="date"
                className="w-full"
                value={form.startDate}
                onChange={(e) => setForm({ ...form, startDate: e.target.value })}
              />
            </FormField>
            <FormField label="Target Completion">
              <input
                type="date"
                className="w-full"
                value={form.targetCompletion}
                onChange={(e) => setForm({ ...form, targetCompletion: e.target.value })}
              />
            </FormField>
            <FormField label="Actual Completion">
              <input
                type="date"
                className="w-full"
                value={form.actualCompletion}
                onChange={(e) => setForm({ ...form, actualCompletion: e.target.value })}
              />
            </FormField>
            <FormField label="Installation Status">
              <select
                className="w-full"
                value={form.installationStatus}
                onChange={(e) => setForm({ ...form, installationStatus: e.target.value })}
              >
                <option value="">Not set</option>
                {SUB_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Testing Status">
              <select
                className="w-full"
                value={form.testingStatus}
                onChange={(e) => setForm({ ...form, testingStatus: e.target.value })}
              >
                <option value="">Not set</option>
                {SUB_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Commissioning Status">
              <select
                className="w-full"
                value={form.commissioningStatus}
                onChange={(e) => setForm({ ...form, commissioningStatus: e.target.value })}
              >
                <option value="">Not set</option>
                {SUB_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Remarks" span={2}>
              <textarea
                rows={3}
                className="w-full"
                value={form.remarks}
                onChange={(e) => setForm({ ...form, remarks: e.target.value })}
              />
            </FormField>
          </div>
        </form>
      </Drawer>

      <ConfirmDialog
        open={deleteOpen}
        title="Delete project"
        message={`Delete "${project.projectName}"? This cannot be undone.`}
        onCancel={() => setDeleteOpen(false)}
        onConfirm={deleteProject}
      />
    </div>
  );
}
