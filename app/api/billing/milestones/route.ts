import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getBranchFilter } from "@/lib/branch";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";
import { parseOr400, readJson } from "@/lib/validations";
import { milestoneCreateSchema } from "@/lib/validations/phase6";
import { toDateOrNull } from "@/lib/opportunities/util";
import { logAudit } from "@/lib/audit";

export async function GET(request: Request) {
  try {
    await requireRouteAccess(request, "GET");
    const branchFilter = await getBranchFilter();
    const { searchParams } = new URL(request.url);
    const projectId = searchParams.get("projectId") || undefined;

    const rows = await prisma.billingMilestone.findMany({
      where: {
        ...branchFilter,
        ...(projectId ? { projectId } : {}),
        project: { deletedAt: null },
      },
      include: {
        project: {
          select: {
            id: true,
            projectName: true,
            company: { select: { id: true, name: true } },
          },
        },
        quotation: { select: { id: true, quoteNumber: true } },
        invoices: {
          where: { deletedAt: null },
          select: { id: true, invoiceNumber: true, status: true, grossAmount: true },
        },
      },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      take: 200,
    });

    return NextResponse.json({
      data: rows.map((r) => ({
        ...r,
        percentage: r.percentage !== null ? Number(r.percentage) : null,
        amount: Number(r.amount),
      })),
    });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error fetching billing milestones:", error);
    return NextResponse.json({ error: "Failed to load billing milestones" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireRouteAccess(request, "POST");
    const branchFilter = await getBranchFilter();

    const parsed = parseOr400(milestoneCreateSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    const project = await prisma.project.findFirst({
      where: { id: body.projectId, ...branchFilter, deletedAt: null },
      select: { id: true, branchId: true, projectName: true, quotationId: true },
    });
    if (!project) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }

    const created = await prisma.billingMilestone.create({
      data: {
        branchId: project.branchId,
        projectId: project.id,
        quotationId: body.quotationId ?? project.quotationId ?? null,
        name: body.name.trim(),
        percentage:
          body.percentage !== undefined && body.percentage !== null
            ? Number(body.percentage)
            : null,
        amount: Number(body.amount),
        dueDate: body.dueDate ? toDateOrNull(body.dueDate) : null,
        sortOrder: body.sortOrder ?? 0,
        notes: body.notes?.trim() || null,
      },
      include: {
        project: { select: { id: true, projectName: true, company: { select: { id: true, name: true } } } },
      },
    });

    await logAudit({
      userId: session.id,
      branchId: project.branchId,
      action: "CREATE",
      entity: "billing_milestone",
      entityId: created.id,
      details: { projectId: project.id, projectName: project.projectName, name: created.name, amount: Number(created.amount) },
    });

    return NextResponse.json(
      {
        ...created,
        percentage: created.percentage !== null ? Number(created.percentage) : null,
        amount: Number(created.amount),
      },
      { status: 201 }
    );
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error creating billing milestone:", error);
    return NextResponse.json({ error: "Failed to create billing milestone" }, { status: 500 });
  }
}
