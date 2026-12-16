import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@/lib/prisma/client/client";
import { getBranchFilter, requireBranchId } from "@/lib/branch";
import { parseOr400, readJson } from "@/lib/validations";
import { activityCreateSchema } from "@/lib/validations/activity";
import { logAudit } from "@/lib/audit";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";

export async function GET(request: Request) {
  try {
    await requireRouteAccess(request, "GET");
    const branchFilter = await getBranchFilter();

    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search") || "";
    const type = searchParams.get("type") || "";
    const companyId = searchParams.get("companyId") || "";
    const projectId = searchParams.get("projectId") || "";
    const from = searchParams.get("from") || "";
    const to = searchParams.get("to") || "";
    const upcoming = searchParams.get("upcoming") === "true";
    const page = parseInt(searchParams.get("page") || "1");
    const limit = parseInt(searchParams.get("limit") || "50");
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
    if (companyId) where.companyId = companyId;
    if (projectId) where.projectId = projectId;

    if (upcoming) {
      where.nextFollowUp = { gte: new Date() };
    }

    if (from || to) {
      where.date = {};
      if (from) (where.date as Prisma.DateTimeFilter).gte = new Date(from);
      if (to) (where.date as Prisma.DateTimeFilter).lte = new Date(to);
    }

    const [activities, total] = await Promise.all([
      prisma.activity.findMany({
        where,
        include: {
          company: { select: { id: true, name: true } },
          project: { select: { id: true, projectName: true } },
        },
        orderBy: { date: "desc" },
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
    const branchId = await requireBranchId();

    const parsed = parseOr400(activityCreateSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;
    const {
      companyId, projectId, contactId, type, date, time,
      performedBy, contactPerson, description, result,
      nextAction, nextFollowUp, notes,
    } = body;

    if (!type) {
      return NextResponse.json({ error: "Activity type is required" }, { status: 400 });
    }

    // Verify all referenced entities belong to the caller's branch
    let companyName: string | null = null;
    if (companyId) {
      const c = await prisma.company.findFirst({ where: { id: companyId, branchId, deletedAt: null }, select: { id: true, name: true } });
      if (!c) return NextResponse.json({ error: "Company not found" }, { status: 404 });
      companyName = c.name;
    }
    if (projectId) {
      const p = await prisma.project.findFirst({ where: { id: projectId, branchId, deletedAt: null }, select: { id: true } });
      if (!p) return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }
    if (contactId) {
      const ct = await prisma.contact.findFirst({ where: { id: contactId, branchId, deletedAt: null }, select: { id: true } });
      if (!ct) return NextResponse.json({ error: "Contact not found" }, { status: 404 });
    }

    const activity = await prisma.activity.create({
      data: {
        branchId,
        companyId: companyId || null,
        projectId: projectId || null,
        contactId: contactId || null,
        type,
        date: date ? new Date(date) : new Date(),
        time: time?.trim() || null,
        performedBy: performedBy?.trim() || session.name || null,
        performedById: session.id,
        contactPerson: contactPerson?.trim() || null,
        description: description?.trim() || null,
        result: result?.trim() || null,
        nextAction: nextAction?.trim() || null,
        nextFollowUp: nextFollowUp ? new Date(nextFollowUp) : null,
        notes: notes?.trim() || null,
      },
    });

    await logAudit({ userId: session.id, branchId, action: "CREATE", entity: "activity", entityId: activity.id, details: { companyId: companyId || null, companyName, label: type } });

    return NextResponse.json(activity, { status: 201 });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error creating activity:", error);
    return NextResponse.json({ error: "Failed to create activity" }, { status: 500 });
  }
}
