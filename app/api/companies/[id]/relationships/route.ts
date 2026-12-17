import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getBranchFilter } from "@/lib/branch";
import { parseOr400, readJson } from "@/lib/validations";
import { accountRelationshipCreateSchema } from "@/lib/validations/company";
import { logAudit } from "@/lib/audit";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";

async function loadCompany(id: string, branchFilter: { branchId?: string }) {
  return prisma.company.findFirst({
    where: { id, ...branchFilter, deletedAt: null },
    select: { id: true, branchId: true, name: true },
  });
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requireRouteAccess(request, "GET");
    const branchFilter = await getBranchFilter();
    const { id } = await params;
    const company = await loadCompany(id, branchFilter);
    if (!company) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const relationships = await prisma.accountRelationship.findMany({
      where: {
        branchId: company.branchId,
        OR: [{ fromCompanyId: id }, { toCompanyId: id }],
      },
      include: {
        fromCompany: { select: { id: true, name: true } },
        toCompany: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json({ data: relationships });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error fetching account relationships:", error);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireRouteAccess(request, "POST");
    const branchFilter = await getBranchFilter();
    const { id } = await params;
    const company = await loadCompany(id, branchFilter);
    if (!company) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const parsed = parseOr400(accountRelationshipCreateSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    if (body.toCompanyId === id) {
      return NextResponse.json({ error: "An account cannot be related to itself" }, { status: 400 });
    }
    const related = await prisma.company.findFirst({
      where: { id: body.toCompanyId, branchId: company.branchId, deletedAt: null },
      select: { id: true, name: true },
    });
    if (!related) {
      return NextResponse.json({ error: "Related account not found in your branch" }, { status: 400 });
    }

    const existing = await prisma.accountRelationship.findUnique({
      where: {
        fromCompanyId_toCompanyId_role: {
          fromCompanyId: id,
          toCompanyId: body.toCompanyId,
          role: body.role.trim(),
        },
      },
    });
    if (existing) {
      return NextResponse.json({ error: "This relationship already exists" }, { status: 409 });
    }

    const relationship = await prisma.accountRelationship.create({
      data: {
        branchId: company.branchId,
        fromCompanyId: id,
        toCompanyId: body.toCompanyId,
        role: body.role.trim(),
        notes: body.notes?.trim() || null,
      },
      include: {
        fromCompany: { select: { id: true, name: true } },
        toCompany: { select: { id: true, name: true } },
      },
    });

    await logAudit({
      userId: session.id,
      branchId: company.branchId,
      action: "ADD_RELATIONSHIP",
      entity: "company",
      entityId: id,
      details: { companyId: id, companyName: company.name, label: company.name, toCompanyId: related.id, toCompanyName: related.name, role: relationship.role },
    });

    return NextResponse.json(relationship, { status: 201 });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error creating account relationship:", error);
    return NextResponse.json({ error: "Failed to create relationship" }, { status: 500 });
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
    const company = await loadCompany(id, branchFilter);
    if (!company) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const { searchParams } = new URL(request.url);
    const relationshipId = searchParams.get("relationshipId") || "";
    if (!relationshipId) return NextResponse.json({ error: "relationshipId is required" }, { status: 400 });

    const relationship = await prisma.accountRelationship.findFirst({
      where: {
        id: relationshipId,
        branchId: company.branchId,
        OR: [{ fromCompanyId: id }, { toCompanyId: id }],
      },
    });
    if (!relationship) return NextResponse.json({ error: "Relationship not found" }, { status: 404 });

    await prisma.accountRelationship.delete({ where: { id: relationship.id } });
    await logAudit({
      userId: session.id,
      branchId: company.branchId,
      action: "REMOVE_RELATIONSHIP",
      entity: "company",
      entityId: id,
      details: { companyId: id, companyName: company.name, label: company.name, relationshipId, role: relationship.role },
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error deleting account relationship:", error);
    return NextResponse.json({ error: "Failed to remove relationship" }, { status: 500 });
  }
}
