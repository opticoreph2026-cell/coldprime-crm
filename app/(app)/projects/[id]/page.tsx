"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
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
import { HighlightsPanel } from "@/components/crm/highlights-panel";
import { ActivityFeed } from "@/components/crm/activity-feed";
import { DocumentsPanel } from "@/components/crm/documents-panel";
import {
  Badge,
  Button,
  ConfirmDialog,
  ErrorBanner,
  LoadingState,
  PageHeader,
} from "@/components/ui";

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
  const [project, setProject] = useState<Project | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [deleteOpen, setDeleteOpen] = useState(false);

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
    <div className="page">
      <div className="mb-2">
        <Link
          href="/projects"
          className="inline-flex items-center gap-1 text-[12px] text-brand hover:underline"
        >
          <ArrowLeft size={13} /> Projects
        </Link>
      </div>

      <PageHeader
        title={project.projectName}
        subtitle={`${companyName} · ${project.status}`}
        actions={
          <>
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

      <ErrorBanner message={error} />

      <HighlightsPanel
        items={[
          { label: "Status", value: project.status },
          { label: "Location", value: project.projectLocation || "—" },
          { label: "Project type", value: project.projectType || "—" },
          { label: "Target completion", value: fmtDate(project.targetCompletion) },
        ]}
      />

      <div className="page-scroll mt-4">
        <div className="mb-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
          <section className="rounded-md border border-line bg-white p-4 lg:col-span-2">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-1.5 text-[13px] font-semibold text-ink">
                <FolderKanban size={14} className="text-brand" /> Project details
              </h2>
              <Badge color="blue">{project.status}</Badge>
            </div>
            <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-[13px] sm:grid-cols-2">
              <div>
                <dt className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">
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
                <dt className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">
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
                <dt className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                  Location
                </dt>
                <dd className="mt-0.5 flex items-center gap-2 font-medium text-ink">
                  <MapPin size={14} className="shrink-0 text-ink-muted" />
                  <span>{project.projectLocation || "—"}</span>
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                  Project type
                </dt>
                <dd className="mt-0.5 font-medium text-ink">{project.projectType || "—"}</dd>
              </div>
              <div>
                <dt className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                  Assigned to
                </dt>
                <dd className="mt-0.5 font-medium text-ink">{project.assignedTo || "—"}</dd>
              </div>
              <div>
                <dt className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                  Source
                </dt>
                <dd className="mt-0.5 font-medium text-ink">{project.source || "—"}</dd>
              </div>
              <div>
                <dt className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                  Quotation date
                </dt>
                <dd className="mt-0.5 flex items-center gap-2 font-medium text-ink">
                  <CalendarClock size={14} className="shrink-0 text-ink-muted" />
                  <span>{fmtDate(project.quotationDate)}</span>
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                  Start date
                </dt>
                <dd className="mt-0.5 font-medium text-ink">{fmtDate(project.startDate)}</dd>
              </div>
              <div>
                <dt className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                  Target completion
                </dt>
                <dd className="mt-0.5 font-medium text-ink">
                  {fmtDate(project.targetCompletion)}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                  Actual completion
                </dt>
                <dd className="mt-0.5 font-medium text-ink">
                  {fmtDate(project.actualCompletion)}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                  Created
                </dt>
                <dd className="mt-0.5 font-medium text-ink">{fmtDate(project.createdAt)}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                  Remarks
                </dt>
                <dd className="mt-1 whitespace-pre-wrap text-[13px] leading-relaxed text-ink">
                  {project.remarks || "No remarks yet."}
                </dd>
              </div>
            </dl>
          </section>

          <section className="rounded-md border border-line bg-white p-4">
            <h2 className="mb-3 text-[13px] font-semibold text-ink">Delivery status</h2>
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
              <Link
                href="/projects"
                className="inline-flex items-center gap-1 text-[12px] text-brand hover:underline"
              >
                <Pencil size={12} /> Edit from Projects list
              </Link>
            </div>
          </section>
        </div>

        <section className="mb-4 rounded-md border border-line bg-white p-4">
          <h2 className="mb-3 text-[13px] font-semibold text-ink">Activity timeline</h2>
          <ActivityFeed
            projectId={project.id}
            companyId={project.companyId || project.company.id}
            activities={project.activities ?? []}
            onCreated={load}
            emptyMessage="No activities logged for this project yet."
          />
        </section>

        <DocumentsPanel
          documents={project.documents ?? []}
          filters={{ projectId: project.id }}
          onChanged={load}
          defaultCategory="Other"
          emptyMessage="No documents attached to this project yet."
        />
      </div>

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
