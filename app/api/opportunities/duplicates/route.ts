import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@/lib/prisma/client/client";
import { getBranchFilter } from "@/lib/branch";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";

/**
 * Find possible duplicate opportunities for the same account, contact or
 * opportunity type. Used by the opportunity create form and merge flow.
 */
export async function GET(request: Request) {
  try {
    await requireRouteAccess(request, "GET");
    const branchFilter = await getBranchFilter();
    const { searchParams } = new URL(request.url);
    const companyId = searchParams.get("companyId") || "";
    const companyName = searchParams.get("companyName")?.trim() || "";
    const contactId = searchParams.get("contactId") || "";
    const excludeId = searchParams.get("excludeId") || "";

    const where: Prisma.OpportunityWhereInput = { ...branchFilter, deletedAt: null };
    if (excludeId) where.id = { not: excludeId };
    if (companyId) where.companyId = companyId;
    else if (companyName) {
      where.company = { name: { equals: companyName, mode: Prisma.QueryMode.insensitive } };
    } else if (contactId) {
      where.contactId = contactId;
    } else {
      return NextResponse.json({ data: [] });
    }

    const matches = await prisma.opportunity.findMany({
      where,
      select: {
        id: true,
        type: true,
        status: true,
        priority: true,
        createdAt: true,
        companyId: true,
        contactId: true,
        company: { select: { id: true, name: true } },
        contact: { select: { id: true, firstName: true, lastName: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 25,
    });

    return NextResponse.json({
      data: matches.map((row) => ({
        ...row,
        reasons: [
          ...(companyId || companyName ? ["company"] : []),
          ...(contactId ? ["contact"] : []),
        ],
      })),
    });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error finding duplicate opportunities:", error);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}
