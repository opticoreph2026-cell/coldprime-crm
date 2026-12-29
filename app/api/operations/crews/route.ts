import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getBranchFilter, resolveBranchForParents } from "@/lib/branch";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";
import { parseOr400, readJson } from "@/lib/validations";
import { toDateOrNull } from "@/lib/opportunities/util";

const crewSchema = z.object({
  projectId: z.string().nullable().optional(),
  crewName: z.string().trim().min(1).max(120),
  leadTechnician: z.string().trim().min(1).max(120),
  membersCount: z.number().int().min(1).max(50).default(2),
  taskSummary: z.string().trim().min(1).max(300),
  startDate: z.string().min(1),
  endDate: z.string().nullable().optional(),
  status: z.enum(["SCHEDULED", "ON_SITE", "COMPLETED", "CANCELLED"]).default("SCHEDULED"),
  notes: z.string().trim().max(1000).nullable().optional(),
});

const crewUpdateSchema = z.object({
  id: z.string().min(1),
  status: z.enum(["SCHEDULED", "ON_SITE", "COMPLETED", "CANCELLED"]),
});

export async function GET(request: Request) {
  try {
    await requireRouteAccess(request, "GET");
    const branchFilter = await getBranchFilter();
    const rows = await prisma.crewAssignment.findMany({
      where: branchFilter,
      include: { project: { select: { id: true, projectName: true } } },
      orderBy: [{ startDate: "asc" }],
      take: 200,
    });
    return NextResponse.json({ data: rows });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    return NextResponse.json({ error: "Failed to load crew schedules" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireRouteAccess(request, "POST");
    const parsed = parseOr400(crewSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    const proj = body.projectId
      ? await prisma.project.findFirst({
          where: { id: body.projectId, deletedAt: null },
          select: { branchId: true },
        })
      : null;
    if (body.projectId && !proj) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }
    const branchId = await resolveBranchForParents(session, [proj?.branchId]);

    const created = await prisma.crewAssignment.create({
      data: {
        branchId,
        projectId: body.projectId || null,
        crewName: body.crewName.trim(),
        leadTechnician: body.leadTechnician.trim(),
        membersCount: body.membersCount,
        taskSummary: body.taskSummary.trim(),
        startDate: toDateOrNull(body.startDate) ?? new Date(),
        endDate: body.endDate ? toDateOrNull(body.endDate) : null,
        status: body.status,
        notes: body.notes?.trim() || null,
      },
      include: { project: { select: { id: true, projectName: true } } },
    });
    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    return NextResponse.json({ error: "Failed to schedule crew" }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    await requireRouteAccess(request, "PUT");
    const branchFilter = await getBranchFilter();
    const parsed = parseOr400(crewUpdateSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const existing = await prisma.crewAssignment.findFirst({
      where: { id: parsed.data.id, ...branchFilter },
    });
    if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const updated = await prisma.crewAssignment.update({
      where: { id: existing.id },
      data: { status: parsed.data.status },
    });
    return NextResponse.json(updated);
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    return NextResponse.json({ error: "Failed to update crew status" }, { status: 500 });
  }
}
