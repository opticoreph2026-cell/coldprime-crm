import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getBranchFilter } from "@/lib/branch";
import { parseOr400, readJson } from "@/lib/validations";
import { opportunityContactRoleSchema } from "@/lib/validations/opportunity";
import { logAudit } from "@/lib/audit";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";

async function loadOpportunity(id: string, branchFilter: { branchId?: string }) {
  return prisma.opportunity.findFirst({
    where: { id, ...branchFilter, deletedAt: null },
    select: { id: true, branchId: true, companyId: true },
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
    const opportunity = await loadOpportunity(id, branchFilter);
    if (!opportunity) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const roles = await prisma.opportunityContactRole.findMany({
      where: { opportunityId: id },
      orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }],
      include: {
        contact: {
          select: { id: true, firstName: true, lastName: true, email: true, mobile: true, position: true },
        },
      },
    });
    return NextResponse.json({ data: roles });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error fetching opportunity contacts:", error);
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
    const opportunity = await loadOpportunity(id, branchFilter);
    if (!opportunity) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const parsed = parseOr400(opportunityContactRoleSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    const contact = await prisma.contact.findFirst({
      where: { id: body.contactId, deletedAt: null },
      select: { id: true, branchId: true, companyId: true },
    });
    if (!contact || contact.branchId !== opportunity.branchId) {
      return NextResponse.json({ error: "Contact not found in your branch" }, { status: 400 });
    }
    if (opportunity.companyId && contact.companyId !== opportunity.companyId) {
      return NextResponse.json({ error: "Contact does not belong to the opportunity's account" }, { status: 400 });
    }

    const existing = await prisma.opportunityContactRole.findUnique({
      where: {
        opportunityId_contactId_role: {
          opportunityId: id,
          contactId: body.contactId,
          role: body.role.trim(),
        },
      },
    });
    if (existing) {
      return NextResponse.json({ error: "Contact already has this role on the opportunity" }, { status: 409 });
    }

    const role = await prisma.$transaction(async (tx) => {
      if (body.isPrimary) {
        await tx.opportunityContactRole.updateMany({
          where: { opportunityId: id, isPrimary: true },
          data: { isPrimary: false },
        });
      }
      const created = await tx.opportunityContactRole.create({
        data: {
          branchId: opportunity.branchId,
          opportunityId: id,
          contactId: body.contactId,
          role: body.role.trim(),
          isPrimary: body.isPrimary ?? false,
        },
        include: {
          contact: { select: { id: true, firstName: true, lastName: true, email: true } },
        },
      });
      return created;
    });

    await logAudit({
      userId: session.id,
      branchId: opportunity.branchId,
      action: "ADD_CONTACT_ROLE",
      entity: "opportunity",
      entityId: id,
      details: { contactId: body.contactId, role: role.role, isPrimary: role.isPrimary },
    });

    return NextResponse.json(role, { status: 201 });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error adding opportunity contact:", error);
    return NextResponse.json({ error: "Failed to add contact role" }, { status: 500 });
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
    const opportunity = await loadOpportunity(id, branchFilter);
    if (!opportunity) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const { searchParams } = new URL(request.url);
    const roleId = searchParams.get("roleId") || "";
    if (!roleId) return NextResponse.json({ error: "roleId is required" }, { status: 400 });

    const role = await prisma.opportunityContactRole.findFirst({
      where: { id: roleId, opportunityId: id, branchId: opportunity.branchId },
    });
    if (!role) return NextResponse.json({ error: "Contact role not found" }, { status: 404 });

    await prisma.opportunityContactRole.delete({ where: { id: role.id } });
    await logAudit({
      userId: session.id,
      branchId: opportunity.branchId,
      action: "REMOVE_CONTACT_ROLE",
      entity: "opportunity",
      entityId: id,
      details: { contactId: role.contactId, role: role.role },
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error removing opportunity contact:", error);
    return NextResponse.json({ error: "Failed to remove contact role" }, { status: 500 });
  }
}
