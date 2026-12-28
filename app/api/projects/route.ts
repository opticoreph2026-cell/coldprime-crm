import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@/lib/prisma/client/client";
import { getBranchFilter, requireBranchId } from "@/lib/branch";
import { parseOr400, readJson } from "@/lib/validations";
import { projectCreateSchema } from "@/lib/validations/project";
import { logAudit } from "@/lib/audit";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";
import { defaultStatusName, isValidStatus } from "@/lib/status";
import { triggerWorkflowsSafe } from "@/lib/workflow-engine";

export async function GET(request: Request) {
  try {
    await requireRouteAccess(request, "GET");
    const branchFilter = await getBranchFilter();

    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search") || "";
    const status = searchParams.get("status") || "";
    const companyId = searchParams.get("companyId") || "";
    const page = parseInt(searchParams.get("page") || "1");
    const limit = parseInt(searchParams.get("limit") || "50");
    const offset = (page - 1) * limit;

    const where: Prisma.ProjectWhereInput = { ...branchFilter, deletedAt: null };
    if (search) {
      where.OR = [
        { projectName: { contains: search, mode: Prisma.QueryMode.insensitive } },
        { company: { name: { contains: search, mode: Prisma.QueryMode.insensitive } } },
        { projectLocation: { contains: search, mode: Prisma.QueryMode.insensitive } },
      ];
    }
    if (status) where.status = status;
    if (companyId) where.companyId = companyId;

    const [projects, total] = await Promise.all([
      prisma.project.findMany({
        where,
        include: {
          company: { select: { id: true, name: true } },
          contact: { select: { id: true, firstName: true, lastName: true } },
        },
        orderBy: { createdAt: "desc" },
        skip: offset,
        take: limit,
      }),
      prisma.project.count({ where }),
    ]);

    return NextResponse.json({
      data: projects,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error fetching projects:", error);
    return NextResponse.json({ error: "Failed to fetch projects" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireRouteAccess(request, "POST");
    const branchId = await requireBranchId();

    const parsed = parseOr400(projectCreateSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;
    const {
      companyId, projectName, projectLocation, projectType, status,
      contactId, opportunityId, quotationId, assignedTo, source, quotationDate, startDate, targetCompletion,
      installationStatus, testingStatus, commissioningStatus, remarks,
    } = body;

    if (!companyId || !projectName?.trim()) {
      return NextResponse.json({ error: "Company and project name are required" }, { status: 400 });
    }

    // Verify company belongs to same branch
    const company = await prisma.company.findFirst({
      where: { id: companyId, deletedAt: null },
      select: { branchId: true, name: true },
    });
    if (!company || company.branchId !== branchId) {
      return NextResponse.json({ error: "Company not found in your branch" }, { status: 400 });
    }

    // Verify contact belongs to same branch (if provided)
    if (contactId) {
      const contact = await prisma.contact.findFirst({
        where: { id: contactId, deletedAt: null },
        select: { branchId: true },
      });
      if (!contact || contact.branchId !== branchId) {
        return NextResponse.json({ error: "Contact not found in your branch" }, { status: 400 });
      }
    }
    if (opportunityId) {
      const opp = await prisma.opportunity.findFirst({
        where: { id: opportunityId, branchId, deletedAt: null },
        select: { id: true },
      });
      if (!opp) {
        return NextResponse.json({ error: "Opportunity not found in your branch" }, { status: 400 });
      }
    }
    if (quotationId) {
      const quote = await prisma.quotation.findFirst({
        where: { id: quotationId, branchId, deletedAt: null },
        select: { id: true },
      });
      if (!quote) {
        return NextResponse.json({ error: "Quotation not found in your branch" }, { status: 400 });
      }
    }

    let resolvedStatus = status?.trim() || "";
    if (resolvedStatus) {
      if (!(await isValidStatus(branchId, "project", resolvedStatus))) {
        return NextResponse.json({ error: `Invalid project status: ${resolvedStatus}` }, { status: 400 });
      }
    } else {
      resolvedStatus = (await defaultStatusName(branchId, "project")) || "Approved";
    }

    const project = await prisma.project.create({
      data: {
        branchId,
        companyId,
        projectName: projectName.trim(),
        projectLocation: projectLocation?.trim() || null,
        projectType: projectType?.trim() || null,
        status: resolvedStatus,
        contactId: contactId || null,
        opportunityId: opportunityId || null,
        quotationId: quotationId || null,
        assignedTo: assignedTo?.trim() || null,
        source: source?.trim() || null,
        quotationDate: quotationDate ? new Date(quotationDate) : null,
        startDate: startDate ? new Date(startDate) : null,
        targetCompletion: targetCompletion ? new Date(targetCompletion) : null,
        installationStatus: installationStatus || null,
        testingStatus: testingStatus || null,
        commissioningStatus: commissioningStatus || null,
        remarks: remarks?.trim() || null,
      },
      include: {
        company: { select: { id: true, name: true } },
      },
    });

    await logAudit({ userId: session.id, branchId, action: "CREATE", entity: "project", entityId: project.id, details: { companyId, companyName: company.name, label: project.projectName } });

    await triggerWorkflowsSafe({
      branchId,
      entity: "project",
      triggerEvent: "CREATED",
      recordId: project.id,
      recordLabel: project.projectName,
      recordUrl: `/projects/${project.id}`,
      actorId: session.id,
      actorName: session.name,
      toStatus: project.status,
      companyId: project.companyId,
      opportunityId: project.opportunityId,
      projectId: project.id,
      assignedTo: project.assignedTo,
      dueDate: project.targetCompletion,
    });

    return NextResponse.json(project, { status: 201 });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error creating project:", error);
    return NextResponse.json({ error: "Failed to create project" }, { status: 500 });
  }
}
