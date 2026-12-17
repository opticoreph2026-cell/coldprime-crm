import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { Prisma, CompanyType, AccreditationStatus } from "@/lib/prisma/client/client";
import { getBranchFilter, requireBranchId } from "@/lib/branch";
import { logAudit } from "@/lib/audit";
import { isValidStatus } from "@/lib/status";
import { isCompanyType, isAccreditationStatus } from "@/lib/enums";
import { findCompanyDuplicates } from "@/lib/duplicates";
import { parseOr400, readJson } from "@/lib/validations";
import { companyCreateRequestSchema } from "@/lib/validations/company";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";

export async function GET(request: Request) {
  try {
    await requireRouteAccess(request, "GET");
    const branchFilter = await getBranchFilter();

    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search") || "";
    const status = searchParams.get("status") || "";
    const outreach = searchParams.get("outreach") || "";
    const industry = searchParams.get("industry") || "";
    const source = searchParams.get("source") || "";
    const type = searchParams.get("type") || "";
    const accreditation = searchParams.get("accreditation") || "";
    const page = parseInt(searchParams.get("page") || "1");
    const limit = parseInt(searchParams.get("limit") || "50");
    const offset = (page - 1) * limit;

    const where: Prisma.CompanyWhereInput = { ...branchFilter, deletedAt: null };

    if (search) {
      where.OR = [
        { name: { contains: search, mode: Prisma.QueryMode.insensitive } },
        { registeredName: { contains: search, mode: Prisma.QueryMode.insensitive } },
        { tin: { contains: search, mode: Prisma.QueryMode.insensitive } },
        { email: { contains: search, mode: Prisma.QueryMode.insensitive } },
        { mobile1: { contains: search } },
        { mobile2: { contains: search } },
        { mobile3: { contains: search } },
        { landline1: { contains: search } },
        { landline2: { contains: search } },
        { landline3: { contains: search } },
        { address: { contains: search, mode: Prisma.QueryMode.insensitive } },
        { city: { contains: search, mode: Prisma.QueryMode.insensitive } },
        { province: { contains: search, mode: Prisma.QueryMode.insensitive } },
      ];
    }

    if (status) where.status = status;
    if (outreach === "NONE") where.outreachStatus = null;
    else if (outreach) where.outreachStatus = outreach;
    if (industry) where.industry = industry;
    if (source) where.source = source;
    if (type && isCompanyType(type)) where.type = type as CompanyType;
    if (accreditation && isAccreditationStatus(accreditation)) where.accreditationStatus = accreditation as AccreditationStatus;

    const [companies, total] = await Promise.all([
      prisma.company.findMany({
        where,
        include: {
          contacts: { where: { deletedAt: null }, select: { id: true } },
          projects: { where: { deletedAt: null }, select: { id: true, status: true } },
          _count: {
            select: {
              activities: true,
              opportunities: { where: { deletedAt: null } },
              leads: { where: { deletedAt: null } },
            },
          },
        },
        orderBy: { name: "asc" },
        skip: offset,
        take: limit,
      }),
      prisma.company.count({ where }),
    ]);

    return NextResponse.json({
      data: companies,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error fetching companies:", error);
    return NextResponse.json({ error: "Failed to fetch companies" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireRouteAccess(request, "POST");
    const branchId = await requireBranchId();

    const parsed = parseOr400(companyCreateRequestSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;
    const {
      name, registeredName, tin, parentCompanyId, industry, type, accreditationStatus,
      barangay, city, province, address, website, email, mobile1, mobile2, mobile3,
      landline1, landline2, landline3, status, notes, source, confirmDuplicate,
    } = body;

    if (type !== undefined && !isCompanyType(type)) {
      return NextResponse.json({ error: `Invalid company type: ${type}` }, { status: 400 });
    }
    if (accreditationStatus !== undefined && !isAccreditationStatus(accreditationStatus)) {
      return NextResponse.json({ error: `Invalid accreditation status: ${accreditationStatus}` }, { status: 400 });
    }

    if (status && !(await isValidStatus(branchId, "company", status))) {
      return NextResponse.json({ error: `Invalid status: ${status}` }, { status: 400 });
    }
    if (industry && !(await isValidStatus(branchId, "industry", industry))) {
      return NextResponse.json({ error: `Invalid industry: ${industry}` }, { status: 400 });
    }
    if (parentCompanyId) {
      const parent = await prisma.company.findFirst({
        where: { id: parentCompanyId, branchId, deletedAt: null },
        select: { id: true },
      });
      if (!parent) return NextResponse.json({ error: "Parent company not found in your branch" }, { status: 400 });
    }

    const phones = [mobile1, mobile2, mobile3, landline1, landline2, landline3]
      .filter((p): p is string => Boolean(p))
      .map((p) => p.trim());

    const duplicates = await findCompanyDuplicates(branchId, {
      name: name.trim(),
      registeredName: registeredName?.trim() || undefined,
      tin: tin?.trim() || undefined,
      email: email?.trim() || undefined,
      phones,
    });

    if (duplicates.length > 0 && !confirmDuplicate) {
      return NextResponse.json(
        {
          error: "Possible duplicate found",
          duplicate: duplicates[0],
          duplicates,
        },
        { status: 409 }
      );
    }

    const company = await prisma.company.create({
      data: {
        branchId,
        name: name.trim(),
        registeredName: registeredName?.trim() || null,
        tin: tin?.trim() || null,
        parentCompanyId: parentCompanyId || null,
        ...(type && { type: type as CompanyType }),
        industry: industry || "Other",
        barangay: barangay?.trim() || null,
        city: city?.trim() || null,
        province: province?.trim() || null,
        address: address?.trim() || null,
        website: website?.trim() || null,
        email: email?.trim() || null,
        mobile1: mobile1?.trim() || null,
        mobile2: mobile2?.trim() || null,
        mobile3: mobile3?.trim() || null,
        landline1: landline1?.trim() || null,
        landline2: landline2?.trim() || null,
        landline3: landline3?.trim() || null,
        status: status || "Active",
        ...(accreditationStatus && { accreditationStatus: accreditationStatus as AccreditationStatus }),
        notes: notes?.trim() || null,
        source: source?.trim() || null,
      },
    });

    await logAudit({
      userId: session.id,
      branchId,
      action: "CREATE",
      entity: "company",
      entityId: company.id,
      details: {
        companyId: company.id,
        companyName: company.name,
        label: company.name,
        ...(confirmDuplicate && duplicates.length > 0 && { confirmedDuplicate: true, duplicateIds: duplicates.map((d) => d.id) }),
      },
    });

    return NextResponse.json(company, { status: 201 });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error creating company:", error);
    return NextResponse.json({ error: "Failed to create company" }, { status: 500 });
  }
}
