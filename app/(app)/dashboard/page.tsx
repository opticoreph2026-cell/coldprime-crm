"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import {
  Activity,
  AlertTriangle,
  Bell,
  Briefcase,
  Building2,
  CalendarClock,
  CheckCircle2,
  Circle,
  FileCheck2,
  FileText,
  FolderKanban,
  Mail,
  MapPin,
  Phone,
  Pin,
  RotateCcw,
  Target,
  TrendingUp,
  Users,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { DashboardStats } from "@/lib/types";
import { fmtMoney } from "@/lib/format-number";
import { useCrmSync } from "@/lib/crm-sync";
import { Badge, Button, Card, EmptyState, PageHeader } from "@/components/ui";

const peso = (v: number) => fmtMoney(v);

const fmtDate = (d: string) =>
  new Date(d).toLocaleDateString("en-PH", { month: "short", day: "numeric" });

const TYPE_ICON: Record<string, React.ComponentType<{ size?: number; className?: string }>> = {
  CALL: Phone,
  "Phone Call": Phone,
  EMAIL: Mail,
  Email: Mail,
  MEETING: Users,
  Meeting: Users,
  SITE_VISIT: MapPin,
  "Site Visit": MapPin,
  FOLLOW_UP: Bell,
  "Follow-Up": Bell,
  QUOTATION: FileText,
  "Quotation Sent": FileText,
  PROPOSAL: Briefcase,
};

const CARD_STYLES: Record<string, { border: string; value: string; sub: string; iconBg: string }> = {
  pipeline: { border: "border-t-[#1e3a8a]", value: "text-[#1e3a8a]", sub: "text-[#4f46e5]", iconBg: "bg-[#eef2ff] text-[#1e3a8a]" },
  followups: { border: "border-t-warning", value: "text-[#92400e]", sub: "text-warning", iconBg: "bg-[#fef3c7] text-[#b45309]" },
  accreditations: { border: "border-t-[#4f46e5]", value: "text-[#3730a3]", sub: "text-[#4f46e5]", iconBg: "bg-[#eef2ff] text-[#4f46e5]" },
  upcoming: { border: "border-t-success", value: "text-[#065f46]", sub: "text-success", iconBg: "bg-[#ecfdf5] text-[#059669]" },
  week: { border: "border-t-[#1e3a8a]", value: "text-[#1e3a8a]", sub: "text-ink-muted", iconBg: "bg-[#eef2ff] text-[#1e3a8a]" },
  default: { border: "border-t-line-strong", value: "text-ink", sub: "text-ink-muted", iconBg: "bg-canvas text-ink-muted" },
};

const CHART_COLORS = ["#1e3a8a", "#4f46e5", "#059669", "#d97706", "#0284c7", "#64748b"];

function SetupChecklist({ stats }: { stats: DashboardStats }) {
  const [ready, setReady] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  useEffect(() => {
    setDismissed(localStorage.getItem("cp_setup_dismissed") === "1");
    setReady(true);
  }, []);
  if (!ready || dismissed) return null;

  const steps = [
    { label: "Add your first company", href: "/companies", done: stats.totalCompanies > 0 },
    { label: "Add contacts to your companies", href: "/contacts", done: stats.totalContacts > 0 },
    { label: "Create an opportunity to start your pipeline", href: "/opportunities", done: (stats.totalOpportunities ?? stats.totalLeads) > 0 },
    { label: "Log an activity or follow-up", href: "/activities", done: stats.totalActivities > 0 },
    { label: "Add an HVAC/IAQ vendor", href: "/vendors", done: stats.totalVendors > 0 },
  ];
  const doneCount = steps.filter((s) => s.done).length;
  if (doneCount === steps.length) return null;

  const dismiss = () => {
    localStorage.setItem("cp_setup_dismissed", "1");
    setDismissed(true);
  };

  return (
    <Card padding={16} className="mb-4">
      <div className="mb-1 flex items-center justify-between gap-2">
        <h2 className="text-[13px] font-semibold text-ink">
          Get started — {doneCount}/{steps.length} complete
        </h2>
        <Button variant="ghost" size="sm" onClick={dismiss}>
          Dismiss
        </Button>
      </div>
      <p className="mb-3 text-[12px] text-ink-muted">
        Finish these steps to unlock the full Coldprime workflow.
      </p>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {steps.map((s) => (
          <Link
            key={s.label}
            href={s.href}
            className={`flex items-center gap-2 rounded border px-3 py-2 text-[12px] no-underline transition-colors ${
              s.done
                ? "border-[#b7e1ba] bg-[#ebf7e6] text-[#1d6b34]"
                : "border-line bg-white text-ink hover:bg-shell"
            }`}
          >
            {s.done ? (
              <CheckCircle2 size={15} className="shrink-0 text-success" />
            ) : (
              <Circle size={15} className="shrink-0 text-ink-muted" />
            )}
            <span className={s.done ? "line-through" : ""}>{s.label}</span>
          </Link>
        ))}
      </div>
    </Card>
  );
}

function DashboardSkeleton({ branchName }: { branchName: string }) {
  return (
    <div className="page" aria-busy="true">
      <PageHeader
        title="Dashboard"
        subtitle={`Coldprime Enterprises Corporation - ${branchName}`}
      />
      <div className="page-scroll">
        <p role="status" className="sr-only">
          Loading dashboard
        </p>
        <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 8 }, (_, index) => (
            <Card key={index} padding={16} className="h-[106px] border-t-[3px] border-t-line">
              <div className="flex items-start justify-between gap-2">
                <div className="h-2.5 w-24 animate-pulse rounded bg-[#ecebea]" />
                <div className="h-7 w-7 animate-pulse rounded bg-[#ecebea]" />
              </div>
              <div className="mt-3 h-6 w-28 animate-pulse rounded bg-[#ecebea]" />
              <div className="mt-2 h-2.5 w-20 animate-pulse rounded bg-[#f3f3f3]" />
            </Card>
          ))}
        </div>
        <div className="mb-4 grid grid-cols-1 gap-3 lg:grid-cols-[2fr_1fr]">
          <Card padding={16} className="h-[300px]">
            <div className="h-full animate-pulse rounded bg-[#f7f7f6]" />
          </Card>
          <Card padding={16} className="h-[300px]">
            <div className="h-full animate-pulse rounded bg-[#f7f7f6]" />
          </Card>
        </div>
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const { data: session } = useSession();
  const router = useRouter();
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [error, setError] = useState("");
  const [activeBranchLabel, setActiveBranchLabel] = useState<string>("");

  const isHeadAdmin = session?.user?.role === "HEAD_ADMIN";
  const activeBranchId = session?.user?.activeBranchId ?? null;
  const branchName = activeBranchId
    ? activeBranchLabel || session?.user?.branchName || "Branch"
    : isHeadAdmin
      ? "All Branches"
      : session?.user?.branchName || "All Branches";

  useEffect(() => {
    if (!activeBranchId) {
      setActiveBranchLabel("");
      return;
    }
    fetch("/api/branches")
      .then((r) => (r.ok ? r.json() : null))
      .then((res) => {
        const matched = Array.isArray(res?.data)
          ? res.data.find((b: { id: string; name: string }) => b.id === activeBranchId)
          : null;
        if (matched?.name) setActiveBranchLabel(matched.name);
      })
      .catch(() => {});
  }, [activeBranchId]);

  const loadDashboard = useCallback(async () => {
    setError("");
    try {
      const response = await fetch("/api/dashboard", { cache: "no-store" });
      if (response.status === 401) {
        router.push("/login");
        return;
      }
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        const serverMessage =
          data && typeof data.error === "string" ? data.error.trim() : "";
        throw new Error(
          serverMessage && serverMessage !== "Failed"
            ? serverMessage
            : "The dashboard service is temporarily unavailable. Your data is safe - please try again."
        );
      }
      setStats(data as DashboardStats);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "The dashboard service is temporarily unavailable. Your data is safe - please try again."
      );
    }
  }, [router]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  useCrmSync(
    ["dashboard", "opportunity", "lead", "company", "quotation", "accreditation", "activity", "project", "status"],
    loadDashboard
  );

  if (error) {
    return (
      <div className="page">
        <PageHeader
          title="Dashboard"
          subtitle={`Coldprime Enterprises Corporation - ${branchName}`}
        />
        <div className="page-scroll">
          <Card padding={24} className="mx-auto mt-6 max-w-lg text-center">
            <span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[#fdecec] text-danger">
              <AlertTriangle size={24} />
            </span>
            <h2 className="m-0 text-lg font-bold text-ink">
              We could not load your dashboard
            </h2>
            <p className="mt-2 text-[13px] leading-relaxed text-ink-muted">{error}</p>
            <p className="mt-2 text-[11px] text-ink-muted">
              If this keeps happening, sign out and back in, then contact your
              administrator with the time you saw this message.
            </p>
            <div className="mt-5 flex justify-center">
              <Button variant="primary" onClick={loadDashboard}>
                <RotateCcw size={14} /> Retry
              </Button>
            </div>
          </Card>
        </div>
      </div>
    );
  }

  if (!stats) {
    return <DashboardSkeleton branchName={branchName} />;
  }

  const cards = [
    {
      key: "pipeline",
      label: "Pipeline Value",
      value: peso(stats.pipelineTotal),
      sub: `${stats.activeOpportunities ?? stats.activeLeads} open opportunities`,
      href: "/opportunities",
      icon: TrendingUp,
    },
    {
      key: "followups",
      label: "Follow-Ups Due Today",
      value: stats.followUpsDueToday.toLocaleString(),
      sub: stats.overdueFollowUps > 0 ? `${stats.overdueFollowUps} overdue` : "on track",
      href: "/activities",
      icon: CalendarClock,
    },
    {
      key: "accreditations",
      label: "Accreditations Pending",
      value: stats.accreditationsPending.toLocaleString(),
      sub: "docs submitted / under review",
      href: "/accreditations?status=UNDER_REVIEW",
      icon: FileCheck2,
    },
    {
      key: "upcoming",
      label: "Upcoming Follow-Ups",
      value: stats.upcomingFollowUps.toLocaleString(),
      sub: "next 7 days",
      href: "/activities",
      icon: Bell,
    },
    {
      key: "week",
      label: "This Week",
      value: stats.activitiesThisWeek.toLocaleString(),
      sub: `${stats.newOpportunitiesThisWeek ?? stats.newLeadsThisWeek} new opportunities since Monday`,
      href: "/reports",
      icon: Activity,
    },
    {
      key: "companies",
      label: "Total Companies",
      value: stats.totalCompanies.toLocaleString(),
      sub: "client accounts",
      href: "/companies",
      icon: Building2,
    },
    {
      key: "contacts",
      label: "Total Contacts",
      value: stats.totalContacts.toLocaleString(),
      sub: "saved contacts",
      href: "/contacts",
      icon: Users,
    },
    {
      key: "projects",
      label: "Active Projects",
      value: stats.activeProjects.toLocaleString(),
      sub: `${stats.totalProjects} total projects`,
      href: "/projects",
      icon: FolderKanban,
    },
  ];

  const totalProjectsCount = stats.projectsByStatus.reduce((sum, p) => sum + p.count, 0) || 1;

  return (
    <div className="page">
      <PageHeader
        title="Dashboard"
        subtitle={`Coldprime Enterprises Corporation — ${branchName}`}
        actions={
          <div className="flex flex-wrap items-center gap-2 text-[12px] text-ink-muted">
            <span className="hidden tabular-nums md:inline">
              This month: <strong className="text-ink">{stats.activitiesThisMonth}</strong> activities ·{" "}
              <strong className="text-ink">{stats.newOpportunitiesThisMonth ?? stats.newLeadsThisMonth}</strong> new opportunities
            </span>
            <Link href="/leads?new=1" className="btn btn-primary btn-sm">
              + New Lead
            </Link>
            <Link href="/opportunities?new=1" className="btn btn-secondary btn-sm">
              + Opportunity
            </Link>
            <Link href="/reports" className="btn btn-secondary btn-sm">
              <FileText size={13} /> Weekly Report
            </Link>
          </div>
        }
      />

      <div className="page-scroll">
        <SetupChecklist stats={stats} />

        <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {cards.map((card) => {
            const theme = CARD_STYLES[card.key] ?? CARD_STYLES.default;
            const Icon = card.icon;
            return (
              <Link key={card.key} href={card.href} className="block no-underline">
                <Card
                  padding={16}
                  className={`h-full border-t-[3px] transition-shadow hover:shadow-md ${theme.border}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                      {card.label}
                    </div>
                    <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md ${theme.iconBg}`}>
                      <Icon size={14} />
                    </span>
                  </div>
                  <div className={`mt-1.5 text-[21px] font-bold tracking-tight tabular-nums ${theme.value}`}>
                    {card.value}
                  </div>
                  {card.sub && <div className={`mt-0.5 text-[12px] tabular-nums ${theme.sub}`}>{card.sub}</div>}
                </Card>
              </Link>
            );
          })}
        </div>

        <div className="mb-4 grid grid-cols-1 gap-3 lg:grid-cols-[2fr_1fr]">
          <Card padding={16}>
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <div className="flex items-baseline gap-2">
                <h2 className="text-[13px] font-semibold text-ink">Pipeline Value by Status</h2>
                <span className="text-[11px] text-ink-muted">open opportunities, excl. Won / Lost</span>
              </div>
              <Link href="/opportunities" className="text-[12px] text-brand hover:underline">
                View opportunities →
              </Link>
            </div>
            {stats.pipelineByStatus.length === 0 ? (
              <EmptyState
                message="No open opportunities with estimated values yet."
                action={
                  <Link href="/opportunities?new=1" className="btn btn-secondary btn-sm">
                    <Target size={13} /> New Opportunity
                  </Link>
                }
              />
            ) : (
              <div className="h-[220px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={stats.pipelineByStatus}
                    margin={{ top: 8, right: 12, left: 4, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" vertical={false} />
                    <XAxis dataKey="status" tick={{ fontSize: 11, fill: "#6b7280" }} />
                    <YAxis
                      tick={{ fontSize: 11, fill: "#6b7280" }}
                      tickFormatter={(v: number) =>
                        v >= 1_000_000
                          ? `₱${(v / 1_000_000).toFixed(1)}M`
                          : v >= 1_000
                            ? `₱${Math.round(v / 1_000)}k`
                            : `₱${v}`
                      }
                    />
                    <Tooltip
                      formatter={(value) => [peso(Number(value || 0)), "Value"]}
                      contentStyle={{
                        fontSize: 12,
                        borderRadius: 8,
                        borderColor: "#e5e7eb",
                      }}
                    />
                    <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                      {stats.pipelineByStatus.map((entry, idx) => (
                        <Cell key={entry.status} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>

          <Card padding={16}>
            <div className="mb-3 flex items-baseline justify-between gap-2">
              <h2 className="text-[13px] font-semibold text-ink">Projects by Status</h2>
              <Link href="/projects" className="text-[12px] text-brand hover:underline">
                View all →
              </Link>
            </div>
            {stats.projectsByStatus.length === 0 ? (
              <EmptyState
                message="No projects yet."
                action={
                  <Link href="/projects?new=1" className="btn btn-secondary btn-sm">
                    <FolderKanban size={13} /> New Project
                  </Link>
                }
              />
            ) : (
              <div className="space-y-2.5">
                {stats.projectsByStatus.map((p) => (
                  <div key={p.status}>
                    <div className="mb-1 flex justify-between text-[12px]">
                      <span className="font-medium text-ink">{p.status}</span>
                      <span className="font-semibold text-ink-muted tabular-nums">{p.count}</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-canvas">
                      <div
                        className="h-full rounded-full bg-[#1e3a8a]"
                        style={{ width: `${Math.max(4, (p.count / totalProjectsCount) * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>

        <Card padding={16}>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-[13px] font-semibold text-ink">Recent Activity</h2>
            <Link href="/activities" className="text-[12px] text-brand hover:underline">
              View all →
            </Link>
          </div>
          {stats.recentActivities.length === 0 ? (
            <EmptyState
              message="No activities logged yet."
              action={
                <Link href="/activities?new=1" className="btn btn-secondary btn-sm">
                  Log Activity
                </Link>
              }
            />
          ) : (
            <div className="flex flex-col">
              {stats.recentActivities.map((a, i) => {
                const overdue = a.nextFollowUp && new Date(a.nextFollowUp) < new Date();
                const Icon = TYPE_ICON[a.type] || Pin;
                return (
                  <div
                    key={a.id}
                    className={`flex flex-wrap items-center gap-2.5 py-2.5 ${
                      i > 0 ? "border-t border-[#ecebea]" : ""
                    }`}
                  >
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded bg-shell text-ink-muted">
                      <Icon size={14} />
                    </span>
                    <span className="w-14 shrink-0 whitespace-nowrap text-[11px] text-ink-muted">
                      {fmtDate(a.date)}
                    </span>
                    <Badge color="gray" title={a.type}>
                      {a.type.replace(/_/g, " ")}
                    </Badge>
                    <span className="min-w-0 flex-1 truncate text-[13px] text-ink">
                      {a.description || "—"}
                      {a.company && (
                        <>
                          {" · "}
                          <Link
                            href={`/companies/${a.company.id}`}
                            className="text-brand hover:underline"
                          >
                            {a.company.name}
                          </Link>
                        </>
                      )}
                      {!a.company && a.project && (
                        <span className="text-ink-muted"> · {a.project.projectName}</span>
                      )}
                    </span>
                    {a.nextFollowUp && (
                      <span
                        className={`ml-auto whitespace-nowrap text-[12px] ${
                          overdue ? "font-semibold text-danger" : "font-medium text-[#0b827c]"
                        }`}
                      >
                        {overdue ? "overdue " : "next "}
                        {fmtDate(a.nextFollowUp)}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
