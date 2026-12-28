import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getBranchFilter } from "@/lib/branch";
import { addDaysISO, currentWeekRange, mondayOf, startOfDayPH, todayPH } from "@/lib/dates";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";
import { getStatusDefinitionsForScope, resolveStatusSemantic, statusProbability } from "@/lib/status";
import type { StatusLike } from "@/lib/status";
import { getQuoteSourcesByOpportunityIds } from "@/lib/opportunities/quote-link";
import { ACTIVITY_CLOSED_STATUSES, TERMINAL_SEMANTICS } from "@/lib/enums";

const TERMINAL_SET = new Set<string>(TERMINAL_SEMANTICS);

function groupDefinitions(definitions: Array<StatusLike & { branchId: string }>) {
  const map = new Map<string, StatusLike[]>();
  for (const definition of definitions) {
    const list = map.get(definition.branchId) ?? [];
    list.push(definition);
    map.set(definition.branchId, list);
  }
  return map;
}

export async function GET(request: Request) {
  try {
    await requireRouteAccess(request, "GET");
    const branchFilter = await getBranchFilter();

    // Manila calendar boundaries (never mutate a shared Date - lib/dates helpers).
    const today = todayPH();
    const startOfToday = startOfDayPH(today);
    const startOfTomorrow = startOfDayPH(addDaysISO(today, 1));
    const startOfMonth = startOfDayPH(`${today.slice(0, 7)}-01`);
    const weekStart = startOfDayPH(currentWeekRange().from);
    const nextWeekStart = startOfDayPH(addDaysISO(mondayOf(today), 7));

    const [
      totalCompanies,
      totalContacts,
      totalProjects,
      allOpportunities,
      allLeads,
      activeProjects,
      upcomingFollowUps,
      overdueFollowUps,
      followUpsDueToday,
      activitiesThisMonth,
      activitiesThisWeek,
      projectsByStatus,
      accreditationsPending,
      totalActivities,
      totalVendors,
      recentActivities,
      opportunityDefinitions,
      leadDefinitions,
    ] = await Promise.all([
      prisma.company.count({ where: { ...branchFilter, deletedAt: null } }),
      prisma.contact.count({ where: { ...branchFilter, deletedAt: null } }),
      prisma.project.count({ where: { ...branchFilter, deletedAt: null } }),
      prisma.opportunity.findMany({
        where: { ...branchFilter, deletedAt: null },
        select: { id: true, branchId: true, status: true, estimatedValue: true, legacyAmount: true, dateAdded: true, createdAt: true },
      }),
      prisma.lead.findMany({
        where: { ...branchFilter, deletedAt: null },
        select: { branchId: true, status: true, dateAdded: true, createdAt: true, convertedAt: true },
      }),
      prisma.project.count({ where: { ...branchFilter, deletedAt: null, status: { notIn: ["Completed", "Cancelled"] } } }),
      prisma.activity.count({
        where: {
          ...branchFilter,
          status: { notIn: [...ACTIVITY_CLOSED_STATUSES] },
          nextFollowUp: { gte: new Date(), lte: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) },
        },
      }),
      prisma.activity.count({
        where: {
          ...branchFilter,
          status: { notIn: [...ACTIVITY_CLOSED_STATUSES] },
          nextFollowUp: { lt: new Date() },
        },
      }),
      prisma.activity.count({
        where: {
          ...branchFilter,
          status: { notIn: [...ACTIVITY_CLOSED_STATUSES] },
          nextFollowUp: { gte: startOfToday, lt: startOfTomorrow },
        },
      }),
      prisma.activity.count({ where: { ...branchFilter, date: { gte: startOfMonth } } }),
      prisma.activity.count({ where: { ...branchFilter, date: { gte: weekStart, lt: nextWeekStart } } }),
      prisma.project.groupBy({
        by: ["status"],
        where: { ...branchFilter, deletedAt: null },
        _count: true,
        orderBy: { _count: { status: "desc" } },
      }),
      prisma.accreditation.count({
        where: { ...branchFilter, deletedAt: null, status: { in: ["DOCUMENTS_SUBMITTED", "UNDER_REVIEW"] } },
      }),
      prisma.activity.count({ where: branchFilter }),
      prisma.vendor.count({ where: branchFilter }),
      prisma.activity.findMany({
        where: branchFilter,
        orderBy: { date: "desc" },
        take: 6,
        select: {
          id: true, type: true, date: true, time: true, description: true,
          nextFollowUp: true,
          company: { select: { id: true, name: true } },
          project: { select: { id: true, projectName: true } },
        },
      }),
      getStatusDefinitionsForScope(branchFilter, "opportunity"),
      getStatusDefinitionsForScope(branchFilter, "lead"),
    ]);

    const oppDefsByBranch = groupDefinitions(
      opportunityDefinitions.map((d) => ({
        branchId: d.branchId,
        name: d.name,
        semantic: d.semantic,
        probability: d.probability,
      }))
    );
    const leadDefsByBranch = groupDefinitions(
      leadDefinitions.map((d) => ({
        branchId: d.branchId,
        name: d.name,
        semantic: d.semantic,
        probability: d.probability,
      }))
    );

    const quoteSources = await getQuoteSourcesByOpportunityIds(allOpportunities.map((o) => o.id));

    const pipelineMap = new Map<string, { status: string; count: number; value: number; weightedValue: number; probability: number }>();
    let pipelineTotal = 0;
    let weightedPipeline = 0;
    let activeOpportunities = 0;
    let newOpportunitiesThisMonth = 0;
    let newOpportunitiesThisWeek = 0;

    for (const opportunity of allOpportunities) {
      const defs = oppDefsByBranch.get(opportunity.branchId) ?? [];
      const semantic = resolveStatusSemantic(opportunity.status, defs);
      const probability = statusProbability(opportunity.status, defs);
      const added = opportunity.dateAdded || opportunity.createdAt;
      if (added >= startOfMonth) newOpportunitiesThisMonth++;
      if (added >= weekStart && added < nextWeekStart) newOpportunitiesThisWeek++;

      const linkedQuote = quoteSources.get(opportunity.id);
      const value = linkedQuote
        ? Number(linkedQuote.grossInclusive)
        : Number(opportunity.estimatedValue ?? opportunity.legacyAmount ?? 0);
      if (TERMINAL_SET.has(semantic)) continue;
      activeOpportunities++;
      pipelineTotal += value;
      const weighted = value * (probability / 100);
      weightedPipeline += weighted;
      const entry = pipelineMap.get(opportunity.status) ?? {
        status: opportunity.status,
        count: 0,
        value: 0,
        weightedValue: 0,
        probability,
      };
      entry.count += 1;
      entry.value += value;
      entry.weightedValue += weighted;
      pipelineMap.set(opportunity.status, entry);
    }

    let activeLeads = 0;
    let newInquiriesThisMonth = 0;
    let newInquiriesThisWeek = 0;
    for (const lead of allLeads) {
      const defs = leadDefsByBranch.get(lead.branchId) ?? [];
      const semantic = resolveStatusSemantic(lead.status, defs);
      const added = lead.dateAdded || lead.createdAt;
      if (added >= startOfMonth) newInquiriesThisMonth++;
      if (added >= weekStart && added < nextWeekStart) newInquiriesThisWeek++;
      if (!lead.convertedAt && !TERMINAL_SET.has(semantic)) activeLeads++;
    }

    return NextResponse.json({
      totalCompanies,
      totalContacts,
      totalProjects,
      // Opportunities (deal spine)
      totalOpportunities: allOpportunities.length,
      activeOpportunities,
      totalLeads: allOpportunities.length,
      activeLeads: activeOpportunities,
      newLeadsThisMonth: newOpportunitiesThisMonth,
      newLeadsThisWeek: newOpportunitiesThisWeek,
      newOpportunitiesThisMonth,
      newOpportunitiesThisWeek,
      // True Lead (Inquiry) object
      totalInquiries: allLeads.length,
      activeInquiries: activeLeads,
      newInquiriesThisMonth,
      newInquiriesThisWeek,
      activeProjects,
      upcomingFollowUps,
      overdueFollowUps,
      followUpsDueToday,
      activitiesThisMonth,
      activitiesThisWeek,
      accreditationsPending,
      totalActivities,
      totalVendors,
      pipelineTotal,
      weightedPipeline,
      pipelineByStatus: [...pipelineMap.values()].sort((a, b) => b.value - a.value),
      recentActivities,
      projectsByStatus: projectsByStatus.map((p) => ({
        status: p.status,
        count: p._count,
      })),
    });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error fetching dashboard stats:", error);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}
