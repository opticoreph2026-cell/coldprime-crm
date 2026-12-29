import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@/lib/prisma/client/client";
import { getBranchFilter, resolveBranchForParents } from "@/lib/branch";
import { parseOr400, readJson } from "@/lib/validations";
import { activityCreateSchema } from "@/lib/validations/activity";
import { expandRecurrenceDates } from "@/lib/activities/recurrence";
import { ACTIVITY_CLOSED_STATUSES } from "@/lib/enums";
import { logAudit } from "@/lib/audit";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";
import { notifyRecordUpdate } from "@/lib/notifications";
import { onActivityLogged } from "@/lib/sales-automation";

export async function GET(request: Request) {
  try {
    await requireRouteAccess(request, "GET");
    const branchFilter = await getBranchFilter();

    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search") || "";
    const type = searchParams.get("type") || "";
    const category = searchParams.get("category") || "";
    const status = searchParams.get("status") || "";
    const companyId = searchParams.get("companyId") || "";
    const projectId = searchParams.get("projectId") || "";
    const contactId = searchParams.get("contactId") || "";
    const opportunityId = searchParams.get("opportunityId") || "";
    const leadId = searchParams.get("leadId") || "";
    const assigneeId = searchParams.get("assigneeId") || "";
    const from = searchParams.get("from") || "";
    const to = searchParams.get("to") || "";
    const upcoming = searchParams.get("upcoming") === "true";
    const overdue = searchParams.get("overdue") === "true";
    const page = Math.max(1, parseInt(searchParams.get("page") || "1") || 1);
    const limit = Math.min(200, Math.max(1, parseInt(searchParams.get("limit") || "50") || 50));
    const offset = (page - 1) * limit;

    const where: Prisma.ActivityWhereInput = { ...branchFilter };

    if (search) {
      where.OR = [
        { contactPerson: { contains: search, mode: Prisma.QueryMode.insensitive } },
        { description: { contains: search, mode: Prisma.QueryMode.insensitive } },
        { notes: { contains: search, mode: Prisma.QueryMode.insensitive } },
        { company: { name: { contains: search, mode: Prisma.QueryMode.insensitive } } },
      ];
    }
    if (type) where.type = type;
    if (category) where.category = category;
    if (status) where.status = status;
    if (companyId) where.companyId = companyId;
    if (projectId) where.projectId = projectId;
    if (contactId) where.contactId = contactId;
    if (opportunityId) where.opportunityId = opportunityId;
    if (leadId) where.leadId = leadId;
    if (assigneeId) where.assigneeId = assigneeId;

    if (upcoming) {
      where.AND = [
        ...(Array.isArray(where.AND) ? where.AND : where.AND ? [where.AND] : []),
        {
          OR: [
            { nextFollowUp: { gte: new Date() } },
            { dueDate: { gte: new Date() } },
          ],
        },
      ];
    }
    if (overdue) {
      where.AND = [
        ...(Array.isArray(where.AND) ? where.AND : where.AND ? [where.AND] : []),
        {
          dueDate: { lt: new Date() },
          status: { notIn: [...ACTIVITY_CLOSED_STATUSES] },
        },
      ];
    }

    if (from || to) {
      // Calendar range: an activity falls in the window when either its logged
      // date or its task/event due date is inside the range.
      const range: Prisma.DateTimeFilter = {};
      if (from) range.gte = new Date(from);
      if (to) range.lte = new Date(to);
      where.AND = [
        ...(Array.isArray(where.AND) ? where.AND : where.AND ? [where.AND] : []),
        { OR: [{ date: range }, { dueDate: range }] },
      ];
    }

    const [activities, total] = await Promise.all([
      prisma.activity.findMany({
        where,
        include: {
          company: { select: { id: true, name: true } },
          project: { select: { id: true, projectName: true } },
          contact: { select: { id: true, firstName: true, lastName: true } },
          opportunity: { select: { id: true, status: true, companyId: true } },
          lead: { select: { id: true, title: true, companyName: true, status: true } },
          accreditation: { select: { id: true, status: true, companyId: true } },
          performedByUser: { select: { id: true, name: true } },
          assignee: { select: { id: true, name: true } },
        },
        orderBy: [{ dueDate: "asc" }, { date: "desc" }],
        skip: offset,
        take: limit,
      }),
      prisma.activity.count({ where }),
    ]);

    return NextResponse.json({
      data: activities,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error fetching activities:", error);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireRouteAccess(request, "POST");
    const parsed = parseOr400(activityCreateSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    if (!body.type) {
      return NextResponse.json({ error: "Activity type is required" }, { status: 400 });
    }

    const [c, p, ct, opp, lead, accreditation] = await Promise.all([
      body.companyId ? prisma.company.findFirst({ where: { id: body.companyId, deletedAt: null }, select: { id: true, name: true, branchId: true } }) : Promise.resolve(null),
      body.projectId ? prisma.project.findFirst({ where: { id: body.projectId, deletedAt: null }, select: { id: true, branchId: true } }) : Promise.resolve(null),
      body.contactId ? prisma.contact.findFirst({ where: { id: body.contactId, deletedAt: null }, select: { id: true, branchId: true } }) : Promise.resolve(null),
      body.opportunityId ? prisma.opportunity.findFirst({ where: { id: body.opportunityId, deletedAt: null }, select: { id: true, branchId: true } }) : Promise.resolve(null),
      body.leadId ? prisma.lead.findFirst({ where: { id: body.leadId, deletedAt: null }, select: { id: true, branchId: true } }) : Promise.resolve(null),
      body.accreditationId ? prisma.accreditation.findFirst({ where: { id: body.accreditationId, deletedAt: null }, select: { id: true, branchId: true } }) : Promise.resolve(null),
    ]);
    if (body.companyId && !c) return NextResponse.json({ error: "Company not found" }, { status: 404 });
    if (body.projectId && !p) return NextResponse.json({ error: "Project not found" }, { status: 404 });
    if (body.contactId && !ct) return NextResponse.json({ error: "Contact not found" }, { status: 404 });
    if (body.opportunityId && !opp) return NextResponse.json({ error: "Opportunity not found" }, { status: 404 });
    if (body.leadId && !lead) return NextResponse.json({ error: "Lead not found" }, { status: 404 });
    if (body.accreditationId && !accreditation) return NextResponse.json({ error: "Accreditation not found" }, { status: 404 });

    const branchId = await resolveBranchForParents(session, [
      c?.branchId,
      p?.branchId,
      ct?.branchId,
      opp?.branchId,
      lead?.branchId,
      accreditation?.branchId,
    ]);
    const companyName: string | null = c?.name ?? null;

    if (body.assigneeId) {
      const assignee = await prisma.user.findFirst({ where: { id: body.assigneeId, isActive: true }, select: { id: true } });
      if (!assignee) return NextResponse.json({ error: "Assignee not found" }, { status: 404 });
    }

    const category = body.category || "call";
    const isTaskLike = category === "task" || category === "event";
    const status = body.status || (isTaskLike ? "Open" : "Completed");
    const baseDate = body.date ? new Date(body.date) : new Date();
    const dueDate = body.dueDate ? new Date(body.dueDate) : null;
    const endDate = body.endDate ? new Date(body.endDate) : null;
    const completedAt =
      body.completedAt !== undefined
        ? body.completedAt
          ? new Date(body.completedAt)
          : null
        : status === "Completed"
          ? new Date()
          : null;

    const recurrenceStart = dueDate ?? baseDate;
    const occurrences = expandRecurrenceDates({
      start: recurrenceStart,
      rule: body.recurrenceRule || null,
      interval: body.recurrenceInterval ?? null,
      until: body.recurrenceUntil ? new Date(body.recurrenceUntil) : null,
    });
    const seriesId = occurrences.length > 1 ? randomUUID() : null;
    const endOffsetMs = endDate ? endDate.getTime() - recurrenceStart.getTime() : null;

    const baseData = {
      branchId,
      companyId: body.companyId || null,
      projectId: body.projectId || null,
      contactId: body.contactId || null,
      opportunityId: body.opportunityId || null,
      leadId: body.leadId || null,
      accreditationId: body.accreditationId || null,
      type: body.type,
      category,
      status,
      time: body.time?.trim() || null,
      performedBy: body.performedBy?.trim() || session.name || null,
      performedById: session.id,
      assigneeId: body.assigneeId || null,
      contactPerson: body.contactPerson?.trim() || null,
      description: body.description?.trim() || null,
      result: body.result?.trim() || null,
      nextAction: body.nextAction?.trim() || null,
      nextFollowUp: body.nextFollowUp ? new Date(body.nextFollowUp) : null,
      allDay: body.allDay ?? false,
      completedAt,
      recurrenceRule: body.recurrenceRule || null,
      recurrenceUntil: body.recurrenceUntil ? new Date(body.recurrenceUntil) : null,
      recurrenceInterval: body.recurrenceRule ? body.recurrenceInterval ?? 1 : null,
      seriesId,
      notes: body.notes?.trim() || null,
    };

    // Recurring occurrences + automated CRM stage/touch sync run atomically
    const { rows, automation } = await prisma.$transaction(async (tx) => {
      const createdRows = [];
      for (const occurrence of occurrences) {
        const isFirst = occurrence.getTime() === recurrenceStart.getTime();
        createdRows.push(
          await tx.activity.create({
            data: {
              ...baseData,
              date: isFirst ? baseDate : occurrence,
              dueDate: dueDate ? occurrence : null,
              endDate: endDate ? new Date(occurrence.getTime() + (endOffsetMs ?? 0)) : null,
            },
          })
        );
      }

      const first = createdRows[0];
      const autoRes = await onActivityLogged({
        tx,
        branchId,
        actorId: session.id,
        activity: {
          category,
          date: first.date,
          nextFollowUp: first.nextFollowUp,
          opportunityId: first.opportunityId,
          leadId: first.leadId,
        },
      });

      return { rows: createdRows, automation: autoRes };
    });

    const activity = rows[0];
    await logAudit({
      userId: session.id,
      branchId,
      action: "CREATE",
      entity: "activity",
      entityId: activity.id,
      details: {
        companyId: body.companyId || null,
        companyName,
        label: body.type,
        category,
        ...(seriesId && { seriesId, occurrences: rows.length }),
      },
    });

    if (body.assigneeId && body.assigneeId !== session.id) {
      await notifyRecordUpdate({
        branchId,
        actorId: session.id,
        actorName: session.name,
        recipientIds: [body.assigneeId],
        includeBranchAdminsFallback: false,
        type: "ACTIVITY_ASSIGNED",
        severity: "info",
        recordName: companyName ? `${body.type} — ${companyName}` : body.type,
        changeSummary: `Assigned ${rows.length > 1 ? `${rows.length} recurring tasks` : "activity"} to you`,
        recordUrl: "/activities",
        dueAt: dueDate ?? activity.nextFollowUp,
      });
    }

    return NextResponse.json(
      seriesId
        ? { ...activity, seriesId, seriesCount: rows.length, automation }
        : { ...activity, automation },
      { status: 201 }
    );
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error creating activity:", error);
    return NextResponse.json({ error: "Failed to create activity" }, { status: 500 });
  }
}
