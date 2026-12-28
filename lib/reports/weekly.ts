// Weekly accomplishment report builder (master instructions 1.5, Phase 2 deal spine).
// Combines Activities (performedById), the AuditLog event ledger and
// WeeklyReportNotes into a Monday-Sunday week-by-week structure.
// Status semantics (won / lost) are resolved from StatusDefinition, never by
// matching literal status names.

import { prisma } from "@/lib/prisma";
import {
  startOfDayPH,
  endOfDayPH,
  splitIntoWeeks,
  currentWeekRange,
  validateRange,
  addDaysISO,
  sundayOf,
  WeekSlice,
} from "@/lib/dates";
import { isStatusSemantic, resolveStatusSemantic } from "@/lib/status";
import type { StatusLike } from "@/lib/status";
import type { StatusSemantic } from "@/lib/enums";
import {
  ActivityKpiKey,
  Kpis,
  emptyKpis,
  addKpis,
  kpiForActivityType,
  ACCREDITATION_SUBMITTED,
  ACCREDITATION_APPROVED,
} from "./kpi-map";

export interface ReportInput {
  branchFilter: { branchId?: string };
  /** When set (STAFF or admin person filter), activities/records are theirs only. */
  userId?: string | null;
  /** The signed-in user (used for the editable weekly note, even when viewing Everyone). */
  viewerUserId?: string | null;
  /** YYYY-MM-DD, inclusive. Defaults to the current Manila week. */
  from?: string;
  to?: string;
}

export interface ActivityRow {
  id: string;
  date: Date;
  type: string;
  kpi: ActivityKpiKey;
  description: string | null;
  companyName: string | null;
  projectName: string | null;
  performedBy: string | null;
  nextFollowUp: Date | null;
}

export interface PipelineMove {
  entity: string;
  label: string;
  from: string;
  to: string;
  at: Date;
  userName: string | null;
  /** Semantic of the target status for opportunity/lead moves (if known). */
  semantic?: StatusSemantic;
}

export interface EntityRow {
  id: string;
  name: string;
  sub: string | null;
  at: Date;
  userName: string | null;
}

export interface PlanRow {
  kind: "activity" | "opportunity";
  id: string;
  label: string;
  due: Date;
}

export interface WeeklyNote {
  weekStart: Date;
  highlights: string | null;
  blockers: string | null;
  userName: string | null;
}

export interface WeekReport {
  label: string;
  weekStart: Date;
  weekEnd: Date;
  kpis: Kpis;
  activities: ActivityRow[];
  pipelineMoves: PipelineMove[];
  newCompanies: EntityRow[];
  newContacts: EntityRow[];
  /** Newly created opportunities (deal spine; KPI "newLeads" kept for compatibility). */
  newLeads: EntityRow[];
  /** Newly created Lead (Inquiry) records. */
  newInquiries: EntityRow[];
  projectsAdvanced: PipelineMove[];
  serviceTickets: unknown[];
  nextWeekPlan: PlanRow[];
  note: WeeklyNote | null;
}

export interface WeeklyReport {
  range: { from: string; to: string };
  generatedAt: Date;
  scope: { branchName: string; userName: string | null };
  totals: Kpis;
  weeks: WeekReport[];
  /** The signed-in user's own note (what the note box edits). */
  myNote: WeeklyNote | null;
  limitations: string[];
}

export const REPORT_LIMITATIONS = [
  "Events before audit logging was deployed are not in the ledger; for older data, new companies/contacts/opportunities/leads fall back to record creation dates (branch-wide, not per-person).",
  "Pipeline moves, won/lost opportunities and accreditation changes only appear from the moment audit logging went live; won/lost counts are resolved from status semantics.",
  "Service ticket columns stay at zero until the service ticket module exists.",
];

function detailString(details: unknown, key: string): string | null {
  if (details && typeof details === "object" && key in details) {
    const v = (details as Record<string, unknown>)[key];
    if (typeof v === "string") return v;
    if (v === null || v === undefined) return null;
    return String(v);
  }
  return null;
}

interface StatusDefinitionRow extends StatusLike {
  branchId: string;
  type: string;
}

function makeDefsResolver(definitions: StatusDefinitionRow[]) {
  const byBranchType = new Map<string, StatusLike[]>();
  const byType = new Map<string, StatusLike[]>();
  for (const definition of definitions) {
    const like: StatusLike = {
      name: definition.name,
      semantic: definition.semantic,
      probability: definition.probability,
    };
    const branchKey = `${definition.branchId}:${definition.type}`;
    const branchList = byBranchType.get(branchKey) ?? [];
    branchList.push(like);
    byBranchType.set(branchKey, branchList);
    const typeList = byType.get(definition.type) ?? [];
    typeList.push(like);
    byType.set(definition.type, typeList);
  }
  return (branchId: string | null | undefined, type: "opportunity" | "lead"): StatusLike[] =>
    (branchId ? byBranchType.get(`${branchId}:${type}`) : undefined) ?? byType.get(type) ?? [];
}

export async function buildWeeklyReport({
  branchFilter,
  userId,
  viewerUserId,
  from,
  to,
}: ReportInput): Promise<WeeklyReport> {
  const range = { from: from || currentWeekRange().from, to: to || currentWeekRange().to };
  const err = validateRange(range.from, range.to);
  if (err) throw new RangeError(err);

  const weeks = splitIntoWeeks(range.from, range.to);
  const rangeStart = startOfDayPH(range.from);
  const rangeEnd = endOfDayPH(range.to);

  // "Next week plan" = the week after the LAST selected week (Mon-Sun).
  const planFromISO = addDaysISO(sundayOf(range.to), 1);
  const planToISO = addDaysISO(planFromISO, 6);
  const planStart = startOfDayPH(planFromISO);
  const planEnd = endOfDayPH(planToISO);

  const uid = userId || undefined;
  const dateFilter = { gte: rangeStart, lte: rangeEnd };

  const [
    activities,
    audits,
    notes,
    companies,
    contacts,
    opportunities,
    inquiries,
    planActivities,
    planOpportunities,
    statusDefinitions,
    serviceTickets,
    branchRow,
    userRow,
    myNotes,
  ] = await Promise.all([
    prisma.activity.findMany({
      where: { ...branchFilter, date: dateFilter, ...(uid ? { performedById: uid } : {}) },
      include: {
        company: { select: { name: true } },
        project: { select: { projectName: true } },
        performedByUser: { select: { name: true } },
      },
      orderBy: { date: "asc" },
    }),
    prisma.auditLog.findMany({
      where: {
        ...branchFilter,
        createdAt: dateFilter,
        action: { in: ["CREATE", "STATUS_CHANGE"] },
        // "lead" remains in the list for historical audit rows written before
        // the physical Lead -> Opportunity rename.
        entity: { in: ["company", "contact", "opportunity", "lead", "project", "accreditation"] },
      },
      include: { user: { select: { name: true } } },
      orderBy: { createdAt: "asc" },
    }),
    prisma.weeklyReportNote.findMany({
      where: {
        ...branchFilter,
        weekStart: { gte: weeks[0].weekStart, lte: weeks[weeks.length - 1].weekEnd },
        ...(uid ? { userId: uid } : {}),
      },
      include: { user: { select: { name: true } } },
    }),
    prisma.company.findMany({
      where: { ...branchFilter, createdAt: dateFilter },
      select: { id: true, name: true, industry: true, status: true, createdAt: true },
    }),
    prisma.contact.findMany({
      where: { ...branchFilter, createdAt: dateFilter },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        createdAt: true,
        company: { select: { name: true } },
      },
    }),
    prisma.opportunity.findMany({
      where: { ...branchFilter, createdAt: dateFilter },
      select: { id: true, status: true, createdAt: true, company: { select: { name: true } } },
    }),
    prisma.lead.findMany({
      where: { ...branchFilter, createdAt: dateFilter },
      select: {
        id: true,
        title: true,
        companyName: true,
        contactName: true,
        status: true,
        createdAt: true,
      },
    }),
    prisma.activity.findMany({
      where: {
        ...branchFilter,
        nextFollowUp: { gte: planStart, lte: planEnd },
        ...(uid ? { performedById: uid } : {}),
      },
      select: {
        id: true,
        nextFollowUp: true,
        type: true,
        description: true,
        company: { select: { name: true } },
      },
    }),
    prisma.opportunity.findMany({
      where: {
        ...branchFilter,
        deletedAt: null,
        nextFollowUp: { gte: planStart, lte: planEnd },
      },
      select: { id: true, nextFollowUp: true, status: true, company: { select: { name: true } } },
    }),
    prisma.statusDefinition.findMany({
      where: { ...branchFilter, type: { in: ["opportunity", "lead"] }, isActive: true },
      select: { branchId: true, type: true, name: true, semantic: true, probability: true },
    }),
    prisma.serviceTicket
      ? prisma.serviceTicket.findMany({
          where: {
            ...branchFilter,
            OR: [{ reportedAt: dateFilter }, { resolvedAt: dateFilter }],
          },
          select: {
            id: true,
            ticketNumber: true,
            title: true,
            status: true,
            reportedAt: true,
            resolvedAt: true,
          },
        })
      : Promise.resolve([]),
    branchFilter.branchId
      ? prisma.branch.findUnique({ where: { id: branchFilter.branchId }, select: { name: true } })
      : Promise.resolve(null),
    uid ? prisma.user.findUnique({ where: { id: uid }, select: { name: true } }) : Promise.resolve(null),
    viewerUserId
      ? prisma.weeklyReportNote.findMany({
          where: { userId: viewerUserId, weekStart: { gte: weeks[0].weekStart, lte: weeks[weeks.length - 1].weekEnd } },
          include: { user: { select: { name: true } } },
        })
      : Promise.resolve([]),
  ]);

  const defsFor = makeDefsResolver(statusDefinitions);

  // ---- attribution -------------------------------------------------------
  // CREATE audit rows tell us who created each record. Records with no audit
  // row predate audit logging and count branch-wide (see REPORT_LIMITATIONS).
  const creatorByEntity = new Map<string, { userId: string | null; userName: string | null }>();
  for (const a of audits) {
    if (a.action === "CREATE" && a.entityId) {
      creatorByEntity.set(`${a.entity}:${a.entityId}`, { userId: a.userId, userName: a.user?.name || null });
    }
  }

  const includeRecord = (entity: string, id: string): string | null => {
    // Opportunities created before the rename were audited under entity "lead".
    const creator =
      creatorByEntity.get(`${entity}:${id}`) ??
      (entity === "opportunity" ? creatorByEntity.get(`lead:${id}`) : undefined);
    if (!uid) return creator?.userName || null;
    if (!creator) return null; // unaudited = branch-wide fallback, shown to everyone
    return creator.userId === uid ? creator.userName : "EXCLUDE";
  };

  const inWeek = (w: WeekSlice, d: Date) => d >= w.rangeStart && d <= w.rangeEnd;

  const activityRows: ActivityRow[] = activities.map((a) => ({
    id: a.id,
    date: a.date,
    type: a.type,
    kpi: kpiForActivityType(a.type),
    description: a.description,
    companyName: a.company?.name || null,
    projectName: a.project?.projectName || null,
    performedBy: a.performedBy || a.performedByUser?.name || null,
    nextFollowUp: a.nextFollowUp,
  }));

  const companyRows: EntityRow[] = companies
    .map((c) => ({ id: c.id, name: c.name, sub: c.industry, at: c.createdAt, userName: includeRecord("company", c.id) }))
    .filter((r) => r.userName !== "EXCLUDE");
  const contactRows: EntityRow[] = contacts
    .map((c) => ({
      id: c.id,
      name: [c.firstName, c.lastName].filter(Boolean).join(" "),
      sub: c.company?.name || null,
      at: c.createdAt,
      userName: includeRecord("contact", c.id),
    }))
    .filter((r) => r.userName !== "EXCLUDE");
  const opportunityRows: EntityRow[] = opportunities
    .map((o) => ({
      id: o.id,
      name: o.company?.name || "Opportunity",
      sub: o.status,
      at: o.createdAt,
      userName: includeRecord("opportunity", o.id),
    }))
    .filter((r) => r.userName !== "EXCLUDE");
  const inquiryRows: EntityRow[] = inquiries
    .map((l) => ({
      id: l.id,
      name: l.title || l.companyName || l.contactName || "Lead inquiry",
      sub: l.status,
      at: l.createdAt,
      userName: includeRecord("lead", l.id),
    }))
    .filter((r) => r.userName !== "EXCLUDE");

  const semanticForAudit = (a: (typeof audits)[number]): StatusSemantic | undefined => {
    if (a.entity !== "opportunity" && a.entity !== "lead") return undefined;
    const explicit = detailString(a.details, "semantic");
    if (explicit && isStatusSemantic(explicit)) return explicit;
    // New Inquiry rows tag their audit rows with statusType "lead"; legacy
    // "lead" audit rows were opportunity status changes before the rename.
    const statusType = detailString(a.details, "statusType") === "lead" ? "lead" : "opportunity";
    const to = detailString(a.details, "to") || "";
    return resolveStatusSemantic(to, defsFor(a.branchId, statusType));
  };

  const allMoves: PipelineMove[] = audits
    .filter(
      (a) =>
        a.action === "STATUS_CHANGE" &&
        (a.entity === "opportunity" ||
          a.entity === "lead" ||
          a.entity === "project" ||
          a.entity === "company" ||
          a.entity === "accreditation") &&
        (!uid || a.userId === uid),
    )
    .map((a) => ({
      entity: a.entity,
      label: detailString(a.details, "label") || detailString(a.details, "companyName") || a.entityId || a.entity,
      from: detailString(a.details, "from") || "?",
      to: detailString(a.details, "to") || "?",
      at: a.createdAt,
      userName: a.user?.name || null,
      semantic: semanticForAudit(a),
    }));

  const planRows: PlanRow[] = [
    ...planActivities.map((a) => ({
      kind: "activity" as const,
      id: a.id,
      label: `${a.type}${a.description ? `: ${a.description}` : a.company ? ` (${a.company.name})` : ""}`,
      due: a.nextFollowUp!,
    })),
    ...planOpportunities.map((o) => ({
      kind: "opportunity" as const,
      id: o.id,
      label: `Follow up: ${o.company?.name || "Opportunity"} [${o.status}]`,
      due: o.nextFollowUp!,
    })),
  ].sort((a, b) => a.due.getTime() - b.due.getTime());

  // ---- per-week assembly -------------------------------------------------
  const weekReports: WeekReport[] = weeks.map((w) => {
    const kpis = emptyKpis();

    const weekActivities = activityRows.filter((a) => inWeek(w, a.date));
    for (const a of weekActivities) kpis[a.kpi] += 1;

    const weekCompanies = companyRows.filter((r) => inWeek(w, r.at));
    const weekContacts = contactRows.filter((r) => inWeek(w, r.at));
    const weekOpportunities = opportunityRows.filter((r) => inWeek(w, r.at));
    const weekInquiries = inquiryRows.filter((r) => inWeek(w, r.at));
    kpis.newCompanies = weekCompanies.length;
    kpis.newContacts = weekContacts.length;
    kpis.newLeads = weekOpportunities.length;

    const weekMoves = allMoves.filter((m) => inWeek(w, m.at));
    kpis.pipelineMoves = weekMoves.length;
    for (const m of weekMoves) {
      if (m.entity === "opportunity" || m.entity === "lead") {
        if (m.semantic === "won") kpis.leadsWon += 1;
        if (m.semantic === "lost") kpis.leadsLost += 1;
      }
      if (m.entity === "accreditation" && ACCREDITATION_SUBMITTED.includes(m.to)) kpis.accreditationsSubmitted += 1;
      if (m.entity === "accreditation" && ACCREDITATION_APPROVED.includes(m.to)) kpis.accreditationsApproved += 1;
    }
    const weekProjectsAdvanced = weekMoves.filter((m) => m.entity === "project");
    kpis.projectsAdvanced = weekProjectsAdvanced.length;

    const weekTicketsOpened = serviceTickets.filter((t) => inWeek(w, t.reportedAt));
    const weekTicketsResolved = serviceTickets.filter((t) => t.resolvedAt && inWeek(w, t.resolvedAt));
    kpis.serviceTicketsOpened = weekTicketsOpened.length;
    kpis.serviceTicketsResolved = weekTicketsResolved.length;

    const weekNote = notes.find((n) => n.weekStart >= w.weekStart && n.weekStart <= w.weekEnd);

    return {
      label: w.label,
      weekStart: w.weekStart,
      weekEnd: w.weekEnd,
      kpis,
      activities: weekActivities,
      pipelineMoves: weekMoves,
      newCompanies: weekCompanies,
      newContacts: weekContacts,
      newLeads: weekOpportunities,
      newInquiries: weekInquiries,
      projectsAdvanced: weekProjectsAdvanced,
      serviceTickets: weekTicketsOpened.map((t) => ({
        id: t.id,
        name: `${t.ticketNumber}: ${t.title}`,
        sub: t.status,
        at: t.reportedAt,
        userName: null,
      })),
      nextWeekPlan: planRows,
      note: weekNote
        ? { weekStart: weekNote.weekStart, highlights: weekNote.highlights, blockers: weekNote.blockers, userName: weekNote.user?.name || null }
        : null,
    };
  });

  const totals = emptyKpis();
  for (const w of weekReports) addKpis(totals, w.kpis);

  return {
    range,
    generatedAt: new Date(),
    scope: {
      branchName: branchRow?.name || "All Branches",
      userName: userRow?.name || null,
    },
    totals,
    weeks: weekReports,
    myNote: myNotes.length > 0
      ? { weekStart: myNotes[0].weekStart, highlights: myNotes[0].highlights, blockers: myNotes[0].blockers, userName: myNotes[0].user?.name || null }
      : null,
    limitations: REPORT_LIMITATIONS,
  };
}
