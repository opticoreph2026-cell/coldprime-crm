import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getBranchFilter } from "@/lib/branch";
import { findCompanyDuplicates } from "@/lib/duplicates";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";

/**
 * Find possible duplicate accounts for a company using the shared matching
 * rules (name / registered name / TIN / email / phone). Used by the account
 * merge UI (S13).
 */
export async function GET(request: Request) {
  try {
    await requireRouteAccess(request, "GET");
    const branchFilter = await getBranchFilter();
    const { searchParams } = new URL(request.url);
    const companyId = searchParams.get("companyId") || "";
    if (!companyId) {
      return NextResponse.json({ error: "companyId is required" }, { status: 400 });
    }

    const company = await prisma.company.findFirst({
      where: { id: companyId, ...branchFilter, deletedAt: null },
      select: {
        id: true,
        branchId: true,
        name: true,
        registeredName: true,
        tin: true,
        email: true,
        mobile1: true,
        mobile2: true,
        mobile3: true,
        landline1: true,
        landline2: true,
        landline3: true,
        contacts: { where: { deletedAt: null }, select: { mobile: true, email: true } },
      },
    });
    if (!company) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const matches = await findCompanyDuplicates(
      company.branchId,
      {
        name: company.name,
        registeredName: company.registeredName,
        tin: company.tin,
        email: company.email,
        phones: [
          company.mobile1,
          company.mobile2,
          company.mobile3,
          company.landline1,
          company.landline2,
          company.landline3,
          ...company.contacts.map((contact) => contact.mobile),
        ],
      },
      { excludeCompanyId: company.id }
    );

    return NextResponse.json({ data: matches });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error finding duplicate accounts:", error);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}
