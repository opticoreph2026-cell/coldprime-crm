import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@/lib/prisma/client/client";
import { getBranchFilter } from "@/lib/branch";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";

export interface SearchResultItem {
  id: string;
  entity: "company" | "contact" | "opportunity" | "project" | "vendor";
  title: string;
  subtitle: string;
  href: string;
}

export async function GET(request: Request) {
  try {
    await requireRouteAccess(request, "GET");
    const branchFilter = await getBranchFilter();
    const { searchParams } = new URL(request.url);
    const q = (searchParams.get("q") || "").trim().slice(0, 80);

    if (q.length < 2) {
      return NextResponse.json({ results: [] });
    }

    const ci = (field: string) => ({
      [field]: { contains: q, mode: Prisma.QueryMode.insensitive },
    });

    const [companies, contacts, leads, projects, vendors] = await Promise.all([
      prisma.company.findMany({
        where: {
          ...branchFilter,
          deletedAt: null,
          OR: [ci("name"), ci("email"), ci("industry")],
        },
        select: { id: true, name: true, industry: true, status: true },
        orderBy: { name: "asc" },
        take: 5,
      }),
      prisma.contact.findMany({
        where: {
          ...branchFilter,
          deletedAt: null,
          OR: [ci("firstName"), ci("lastName"), ci("email"), ci("position")],
        },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          position: true,
          company: { select: { id: true, name: true } },
        },
        orderBy: { firstName: "asc" },
        take: 5,
      }),
      prisma.lead.findMany({
        where: {
          ...branchFilter,
          deletedAt: null,
          OR: [
            ci("source"),
            ci("industry"),
            ci("status"),
            { company: { name: { contains: q, mode: Prisma.QueryMode.insensitive } } },
          ],
        },
        select: {
          id: true,
          status: true,
          type: true,
          company: { select: { name: true } },
        },
        orderBy: { updatedAt: "desc" },
        take: 5,
      }),
      prisma.project.findMany({
        where: {
          ...branchFilter,
          deletedAt: null,
          OR: [
            ci("projectName"),
            ci("projectLocation"),
            { company: { name: { contains: q, mode: Prisma.QueryMode.insensitive } } },
          ],
        },
        select: {
          id: true,
          projectName: true,
          status: true,
          company: { select: { name: true } },
        },
        orderBy: { updatedAt: "desc" },
        take: 5,
      }),
      prisma.vendor.findMany({
        where: {
          ...branchFilter,
          OR: [ci("name"), ci("category")],
        },
        select: { id: true, name: true, category: true, status: true },
        orderBy: { name: "asc" },
        take: 5,
      }),
    ]);

    const results: SearchResultItem[] = [
      ...companies.map((c) => ({
        id: `company-${c.id}`,
        entity: "company" as const,
        title: c.name,
        subtitle: `${c.industry} · ${c.status}`,
        href: `/companies/${c.id}`,
      })),
      ...contacts.map((c) => ({
        id: `contact-${c.id}`,
        entity: "contact" as const,
        title: `${c.firstName} ${c.lastName || ""}`.trim(),
        subtitle: [c.position, c.company?.name].filter(Boolean).join(" · ") || "Contact",
        href: `/contacts/${c.id}`,
      })),
      ...leads.map((l) => ({
        id: `opportunity-${l.id}`,
        entity: "opportunity" as const,
        title: l.company?.name || "Walk-in Opportunity",
        subtitle: `${l.type.replace(/_/g, " ")} · ${l.status}`,
        href: `/opportunities/${l.id}`,
      })),
      ...projects.map((p) => ({
        id: `project-${p.id}`,
        entity: "project" as const,
        title: p.projectName,
        subtitle: `${p.company.name} · ${p.status}`,
        href: "/projects",
      })),
      ...vendors.map((v) => ({
        id: `vendor-${v.id}`,
        entity: "vendor" as const,
        title: v.name,
        subtitle: `${v.category || "Vendor"} · ${v.status}`,
        href: `/vendors/${v.id}`,
      })),
    ];

    return NextResponse.json({ results });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Search error:", error);
    return NextResponse.json({ error: "Search failed" }, { status: 500 });
  }
}
