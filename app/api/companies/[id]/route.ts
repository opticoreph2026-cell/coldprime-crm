import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { CompanyType, Prisma } from "@/lib/prisma/client/client";
import { getBranchFilter } from "@/lib/branch";
import { isValidStatus } from "@/lib/status";
import { isCompanyType } from "@/lib/enums";
import { parseOr400, readJson } from "@/lib/validations";
import { companyUpdateSchema } from "@/lib/validations/company";
import { conflictResponse } from "@/lib/concurrency";
import { logAudit } from "@/lib/audit";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requireRouteAccess(request, "GET");
    const branchFilter = await getBranchFilter();

    const { id } = await params;
    const company = await prisma.company.findFirst({
      where: { id, ...branchFilter, deletedAt: null },
      include: {
        contacts: { where: { deletedAt: null }, orderBy: { firstName: "asc" } },
        projects: { where: { deletedAt: null }, orderBy: { createdAt: "desc" } },
        activities: { orderBy: { date: "desc" }, take: 50 },
        opportunities: { where: { deletedAt: null }, orderBy: { createdAt: "desc" } },
        leads: { where: { deletedAt: null }, orderBy: { createdAt: "desc" } },
        accountRelationshipsFrom: {
          include: { toCompany: { select: { id: true, name: true } } },
          orderBy: { createdAt: "desc" },
        },
        accountRelationshipsTo: {
          include: { fromCompany: { select: { id: true, name: true } } },
          orderBy: { createdAt: "desc" },
        },
        parentCompany: { select: { id: true, name: true } },
        childCompanies: { where: { deletedAt: null }, select: { id: true, name: true } },
        accreditations: { where: { deletedAt: null }, orderBy: { createdAt: "desc" } },
        quotations: {
          where: { deletedAt: null },
          orderBy: { updatedAt: "desc" },
          select: {
            id: true,
            quoteNumber: true,
            title: true,
            status: true,
            validUntil: true,
            updatedAt: true,
            currentRevisionNumber: true,
          },
        },
        documents: { orderBy: { createdAt: "desc" } },
        _count: {
          select: {
            activities: true,
            opportunities: { where: { deletedAt: null } },
            leads: { where: { deletedAt: null } },
            accreditations: { where: { deletedAt: null } },
          },
        },
      },
    });

    if (!company) {
      return NextResponse.json({ error: "Company not found" }, { status: 404 });
    }

    return NextResponse.json(company);
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error fetching company:", error);
    return NextResponse.json({ error: "Failed to fetch company" }, { status: 500 });
  }
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireRouteAccess(request, "PUT");
    const branchFilter = await getBranchFilter();

    const { id } = await params;
    const parsed = parseOr400(companyUpdateSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;
    const {
      name, registeredName, tin, parentCompanyId, industry, type,
      barangay, city, province,
      address, website, email, mobile1, mobile2, mobile3, landline1, landline2, landline3,
      status, notes, source, version,
    } = body;

    const existing = await prisma.company.findFirst({ where: { id, ...branchFilter, deletedAt: null } });
    if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

    if (type !== undefined && !isCompanyType(type)) {
      return NextResponse.json({ error: `Invalid company type: ${type}` }, { status: 400 });
    }
    if (parentCompanyId) {
      if (parentCompanyId === id) {
        return NextResponse.json({ error: "A company cannot be its own parent" }, { status: 400 });
      }
      const parent = await prisma.company.findFirst({
        where: { id: parentCompanyId, branchId: existing.branchId, deletedAt: null },
        select: { id: true },
      });
      if (!parent) return NextResponse.json({ error: "Parent company not found in your branch" }, { status: 400 });
    }

    if (status !== undefined && status && !(await isValidStatus(existing.branchId, "company", status))) {
      return NextResponse.json({ error: `Invalid status: ${status}` }, { status: 400 });
    }
    if (industry !== undefined && industry && !(await isValidStatus(existing.branchId, "industry", industry))) {
      return NextResponse.json({ error: `Invalid industry: ${industry}` }, { status: 400 });
    }

    const updateData: Prisma.CompanyUpdateManyMutationInput = {
      ...(name !== undefined && { name: name.trim() }),
      ...(registeredName !== undefined && { registeredName: registeredName?.trim() || null }),
      ...(tin !== undefined && { tin: tin?.trim() || null }),
      ...(parentCompanyId !== undefined && { parentCompanyId: parentCompanyId || null }),
      ...(type !== undefined && { type: type as CompanyType }),
      ...(industry !== undefined && { industry }),
      ...(barangay !== undefined && { barangay: barangay?.trim() || null }),
      ...(city !== undefined && { city: city?.trim() || null }),
      ...(province !== undefined && { province: province?.trim() || null }),
      ...(address !== undefined && { address: address?.trim() || null }),
      ...(website !== undefined && { website: website?.trim() || null }),
      ...(email !== undefined && { email: email?.trim() || null }),
      ...(mobile1 !== undefined && { mobile1: mobile1?.trim() || null }),
      ...(mobile2 !== undefined && { mobile2: mobile2?.trim() || null }),
      ...(mobile3 !== undefined && { mobile3: mobile3?.trim() || null }),
      ...(landline1 !== undefined && { landline1: landline1?.trim() || null }),
      ...(landline2 !== undefined && { landline2: landline2?.trim() || null }),
      ...(landline3 !== undefined && { landline3: landline3?.trim() || null }),
      ...(status !== undefined && { status }),
      ...(notes !== undefined && { notes: notes?.trim() || null }),
      ...(source !== undefined && { source: source?.trim() || null }),
      version: { increment: 1 },
    };

    if (version !== undefined) {
      const updated = await prisma.company.updateMany({
        where: { id, version, deletedAt: null },
        data: updateData,
      });
      if (updated.count === 0) return conflictResponse("company");
    } else {
      await prisma.company.update({ where: { id }, data: updateData });
    }

    const company = await prisma.company.findUniqueOrThrow({ where: { id } });

    const label = company.name;
    const statusChanged = status !== undefined && status !== existing.status;
    await logAudit({
      userId: session.id,
      branchId: existing.branchId,
      action: statusChanged ? "STATUS_CHANGE" : "UPDATE",
      entity: "company",
      entityId: id,
      details: {
        companyId: id,
        companyName: company.name,
        ...(statusChanged ? { from: existing.status, to: company.status } : {}),
        label,
        version: company.version,
      },
    });

    return NextResponse.json(company);
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error updating company:", error);
    return NextResponse.json({ error: "Failed to update company" }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireRouteAccess(request, "DELETE");
    const branchFilter = await getBranchFilter();

    const { id } = await params;
    const existing = await prisma.company.findFirst({ where: { id, ...branchFilter, deletedAt: null } });
    if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const [acceptedQuotes, activeProjects] = await Promise.all([
      prisma.quotation.count({
        where: { companyId: id, deletedAt: null, status: "ACCEPTED" },
      }),
      prisma.project.count({
        where: {
          companyId: id,
          deletedAt: null,
          status: { notIn: ["Completed", "Cancelled"] },
        },
      }),
    ]);
    if (acceptedQuotes > 0 || activeProjects > 0) {
      return NextResponse.json(
        {
          error: `Cannot delete "${existing.name}" while it has ${acceptedQuotes} accepted quotation(s) or ${activeProjects} active project(s).`,
          code: "COMPANY_HAS_ACTIVE_RECORDS",
        },
        { status: 409 }
      );
    }

    const now = new Date();
    await prisma.$transaction([
      prisma.company.update({ where: { id }, data: { deletedAt: now, version: { increment: 1 } } }),
      prisma.contact.updateMany({ where: { companyId: id, deletedAt: null }, data: { deletedAt: now, version: { increment: 1 } } }),
      prisma.opportunity.updateMany({ where: { companyId: id, deletedAt: null }, data: { deletedAt: now, version: { increment: 1 } } }),
      prisma.lead.updateMany({ where: { companyId: id, deletedAt: null }, data: { deletedAt: now, version: { increment: 1 } } }),
      prisma.quotation.updateMany({ where: { companyId: id, deletedAt: null }, data: { deletedAt: now, version: { increment: 1 } } }),
      prisma.project.updateMany({ where: { companyId: id, deletedAt: null }, data: { deletedAt: now, version: { increment: 1 } } }),
      prisma.accreditation.updateMany({ where: { companyId: id, deletedAt: null }, data: { deletedAt: now, version: { increment: 1 } } }),
    ]);

    await logAudit({ userId: session.id, branchId: existing.branchId, action: "SOFT_DELETE", entity: "company", entityId: id, details: { companyId: id, companyName: existing.name, label: existing.name } });
    return NextResponse.json({ success: true });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error deleting company:", error);
    return NextResponse.json({ error: "Failed to delete company" }, { status: 500 });
  }
}
