import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getBranchFilter } from "@/lib/branch";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";
import { parseOr400, readJson } from "@/lib/validations";
import { toDateOrNull } from "@/lib/opportunities/util";

const taskCreateSchema = z.object({
  projectId: z.string().min(1),
  phase: z.string().trim().min(1).max(120),
  title: z.string().trim().min(1).max(200),
  startDate: z.string().nullable().optional(),
  dueDate: z.string().nullable().optional(),
  progressPct: z.number().int().min(0).max(100).optional().default(0),
  status: z.enum(["NOT_STARTED", "IN_PROGRESS", "BLOCKED", "COMPLETED"]).optional().default("NOT_STARTED"),
  assigneeId: z.string().nullable().optional(),
});

const taskUpdateSchema = z.object({
  id: z.string().min(1),
  status: z.enum(["NOT_STARTED", "IN_PROGRESS", "BLOCKED", "COMPLETED"]).optional(),
  progressPct: z.number().int().min(0).max(100).optional(),
  dueDate: z.string().nullable().optional(),
});

export async function GET(request: Request) {
  try {
    await requireRouteAccess(request, "GET");
    const branchFilter = await getBranchFilter();
    const { searchParams } = new URL(request.url);
    const projectId = searchParams.get("projectId") || undefined;

    const rows = await prisma.projectTask.findMany({
      where: {
        ...branchFilter,
        ...(projectId ? { projectId } : {}),
        project: { deletedAt: null },
      },
      include: {
        project: { select: { id: true, projectName: true, status: true } },
        assignee: { select: { id: true, name: true } },
      },
      orderBy: [{ sortOrder: "asc" }, { startDate: "asc" }],
      take: 300,
    });
    return NextResponse.json({ data: rows });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    return NextResponse.json({ error: "Failed to load project tasks" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    await requireRouteAccess(request, "POST");
    const branchFilter = await getBranchFilter();
    const parsed = parseOr400(taskCreateSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    const proj = await prisma.project.findFirst({
      where: { id: body.projectId, ...branchFilter, deletedAt: null },
      select: { id: true, branchId: true },
    });
    if (!proj) return NextResponse.json({ error: "Project not found" }, { status: 404 });

    const created = await prisma.projectTask.create({
      data: {
        branchId: proj.branchId,
        projectId: proj.id,
        phase: body.phase.trim(),
        title: body.title.trim(),
        startDate: body.startDate ? toDateOrNull(body.startDate) : null,
        dueDate: body.dueDate ? toDateOrNull(body.dueDate) : null,
        progressPct: body.progressPct,
        status: body.status,
        assigneeId: body.assigneeId || null,
      },
      include: {
        project: { select: { id: true, projectName: true } },
        assignee: { select: { id: true, name: true } },
      },
    });
    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    return NextResponse.json({ error: "Failed to create project task" }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    await requireRouteAccess(request, "PUT");
    const branchFilter = await getBranchFilter();
    const parsed = parseOr400(taskUpdateSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const existing = await prisma.projectTask.findFirst({
      where: { id: parsed.data.id, ...branchFilter },
    });
    if (!existing) return NextResponse.json({ error: "Task not found" }, { status: 404 });

    const nextStatus = parsed.data.status ?? existing.status;
    const nextPct =
      parsed.data.progressPct !== undefined
        ? parsed.data.progressPct
        : nextStatus === "COMPLETED"
          ? 100
          : existing.progressPct;

    const updated = await prisma.projectTask.update({
      where: { id: existing.id },
      data: {
        status: nextStatus,
        progressPct: nextPct,
        ...(parsed.data.dueDate !== undefined && {
          dueDate: parsed.data.dueDate ? toDateOrNull(parsed.data.dueDate) : null,
        }),
      },
    });
    return NextResponse.json(updated);
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    return NextResponse.json({ error: "Failed to update project task" }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    await requireRouteAccess(request, "DELETE");
    const branchFilter = await getBranchFilter();
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id") || "";
    const existing = await prisma.projectTask.findFirst({
      where: { id, ...branchFilter },
    });
    if (!existing) return NextResponse.json({ error: "Task not found" }, { status: 404 });
    await prisma.projectTask.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    return NextResponse.json({ error: "Failed to delete task" }, { status: 500 });
  }
}
