import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getBranchFilter } from "@/lib/branch";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";

export async function GET(request: Request) {
  try {
    await requireRouteAccess(request, "GET");
    const branchFilter = await getBranchFilter();
    const { searchParams } = new URL(request.url);
    const companyId = searchParams.get("companyId") || "";
    const search = searchParams.get("search") || "";

    const where: Record<string, unknown> = { ...branchFilter, deletedAt: null };
    if (companyId) where.companyId = companyId;
    if (search) {
      where.OR = [
        { firstName: { contains: search, mode: "insensitive" } },
        { lastName: { contains: search, mode: "insensitive" } },
        { email: { contains: search } },
      ];
    }
    where.email = { not: null };

    const contacts = await prisma.contact.findMany({
      where,
      include: { company: { select: { id: true, name: true, industry: true } } },
    });

    const companies = await prisma.company.findMany({
      where: { ...branchFilter, deletedAt: null, email: { not: null } },
      select: { id: true, name: true, email: true, industry: true },
    });

    return NextResponse.json({ contacts, companies });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    const msg = error instanceof Error ? error.message : "Unknown error";
    if (msg === "No branch assigned") return NextResponse.json({ error: "No branch assigned" }, { status: 400 });
    console.error("Error fetching recipients:", error);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}
