import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@/lib/prisma/client/client";
import { getBranchFilter, resolveBranchForParents } from "@/lib/branch";
import { parseOr400, readJson } from "@/lib/validations";
import { contactCreateSchema } from "@/lib/validations/contact";
import { logAudit } from "@/lib/audit";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";

export async function GET(request: Request) {
  try {
    await requireRouteAccess(request, "GET");
    const branchFilter = await getBranchFilter();

    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search") || "";
    const companyId = searchParams.get("companyId") || "";
    const status = searchParams.get("status") || "";
    const page = Math.max(1, parseInt(searchParams.get("page") || "1") || 1);
    const limit = Math.min(1000, Math.max(1, parseInt(searchParams.get("limit") || "50") || 50));
    const offset = (page - 1) * limit;

    const where: Prisma.ContactWhereInput = { ...branchFilter, deletedAt: null };

    if (search) {
      where.OR = [
        { firstName: { contains: search, mode: Prisma.QueryMode.insensitive } },
        { lastName: { contains: search, mode: Prisma.QueryMode.insensitive } },
        { email: { contains: search, mode: Prisma.QueryMode.insensitive } },
        { mobile: { contains: search } },
      ];
    }

    if (companyId) where.companyId = companyId;
    if (status) where.status = status;

    const [contacts, total] = await Promise.all([
      prisma.contact.findMany({
        where,
        include: { company: { select: { id: true, name: true } } },
        orderBy: { firstName: "asc" },
        skip: offset,
        take: limit,
      }),
      prisma.contact.count({ where }),
    ]);

    return NextResponse.json({
      data: contacts,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error fetching contacts:", error);
    return NextResponse.json({ error: "Failed to fetch contacts" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireRouteAccess(request, "POST");
    const parsed = parseOr400(contactCreateSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;
    const { companyId, firstName, lastName, position, email, mobile, landline, contactPreference, notes } = body;

    if (!firstName?.trim() || !companyId) {
      return NextResponse.json({ error: "First name and company are required" }, { status: 400 });
    }

    const company = await prisma.company.findFirst({
      where: { id: companyId, deletedAt: null },
      select: { id: true, name: true, branchId: true },
    });
    if (!company) {
      return NextResponse.json({ error: "Company not found" }, { status: 404 });
    }

    const branchId = await resolveBranchForParents(session, [company.branchId]);

    const contact = await prisma.contact.create({
      data: {
        branchId,
        companyId,
        firstName: firstName.trim(),
        lastName: lastName?.trim() || null,
        position: position?.trim() || null,
        email: email?.trim() || null,
        mobile: mobile?.trim() || null,
        landline: landline?.trim() || null,
        contactPreference: contactPreference || null,
        notes: notes?.trim() || null,
      },
    });

    const label = `${contact.firstName}${contact.lastName ? " " + contact.lastName : ""}`;
    await logAudit({ userId: session.id, branchId, action: "CREATE", entity: "contact", entityId: contact.id, details: { companyId, companyName: company.name, label } });

    return NextResponse.json(contact, { status: 201 });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error creating contact:", error);
    return NextResponse.json({ error: "Failed to create contact" }, { status: 500 });
  }
}