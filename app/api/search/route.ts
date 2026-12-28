import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@/lib/prisma/client/client";
import { getBranchFilter } from "@/lib/branch";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";

export interface SearchResultItem {
  id: string;
  entity:
    | "company"
    | "contact"
    | "opportunity"
    | "lead"
    | "quotation"
    | "accreditation"
    | "project"
    | "vendor"
    | "item_master"
    | "competitor"
    | "invoice"
    | "purchase_order"
    | "design_request"
    | "service_ticket";
  title: string;
  subtitle: string;
  href: string;
}

export async function GET(request: Request) {
  try {
    const viewer = await requireRouteAccess(request, "GET");
    const canViewCost = viewer.capabilities.has("cost.view");
    const branchFilter = await getBranchFilter();
    const { searchParams } = new URL(request.url);
    const q = (searchParams.get("q") || "").trim().slice(0, 80);

    if (q.length < 2) {
      return NextResponse.json({ results: [] });
    }

    const ci = (field: string) => ({
      [field]: { contains: q, mode: Prisma.QueryMode.insensitive },
    });

    const [companies, contacts, opportunities, leads, quotations, accreditations, projects, vendors, itemMasters, competitors, invoices, purchaseOrders, designRequests, serviceTickets] = await Promise.all([
      prisma.company.findMany({
        where: {
          ...branchFilter,
          deletedAt: null,
          OR: [ci("name"), ci("registeredName"), ci("tin"), ci("email"), ci("industry")],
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
      prisma.opportunity.findMany({
        where: {
          ...branchFilter,
          deletedAt: null,
          OR: [
            ci("source"),
            ci("industry"),
            ci("status"),
            ci("nextStep"),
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
      prisma.lead.findMany({
        where: {
          ...branchFilter,
          deletedAt: null,
          OR: [
            ci("title"),
            ci("companyName"),
            ci("contactName"),
            ci("email"),
            ci("phone"),
            ci("status"),
          ],
        },
        select: {
          id: true,
          title: true,
          companyName: true,
          contactName: true,
          status: true,
        },
        orderBy: { updatedAt: "desc" },
        take: 5,
      }),
      prisma.quotation.findMany({
        where: {
          ...branchFilter,
          deletedAt: null,
          OR: [
            ci("quoteNumber"),
            ci("title"),
            { company: { name: { contains: q, mode: Prisma.QueryMode.insensitive } } },
          ],
        },
        select: {
          id: true,
          quoteNumber: true,
          title: true,
          status: true,
          company: { select: { name: true } },
        },
        orderBy: { updatedAt: "desc" },
        take: 5,
      }),
      prisma.accreditation.findMany({
        where: {
          ...branchFilter,
          deletedAt: null,
          OR: [
            { company: { name: { contains: q, mode: Prisma.QueryMode.insensitive } } },
            { company: { registeredName: { contains: q, mode: Prisma.QueryMode.insensitive } } },
            ci("notes"),
          ],
        },
        select: {
          id: true,
          status: true,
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
      prisma.itemMaster.findMany({
        where: {
          ...branchFilter,
          deletedAt: null,
          OR: [ci("sku"), ci("name"), ci("brand"), ci("model"), ci("category")],
        },
        select: { id: true, sku: true, name: true, brand: true, category: true },
        orderBy: { name: "asc" },
        take: 5,
      }),
      prisma.competitor.findMany({
        where: {
          ...branchFilter,
          deletedAt: null,
          OR: [ci("name"), ci("brandsCarried")],
        },
        select: { id: true, name: true, brandsCarried: true },
        orderBy: { name: "asc" },
        take: 5,
      }),
      prisma.invoice.findMany({
        where: {
          ...branchFilter,
          deletedAt: null,
          OR: [
            ci("invoiceNumber"),
            { company: { name: { contains: q, mode: Prisma.QueryMode.insensitive } } },
            { project: { projectName: { contains: q, mode: Prisma.QueryMode.insensitive } } },
          ],
        },
        select: {
          id: true,
          invoiceNumber: true,
          status: true,
          projectId: true,
          company: { select: { name: true } },
        },
        orderBy: { issueDate: "desc" },
        take: 5,
      }),
      canViewCost
        ? prisma.purchaseOrder.findMany({
            where: {
              ...branchFilter,
              deletedAt: null,
              OR: [
                ci("poNumber"),
                ci("title"),
                { vendor: { name: { contains: q, mode: Prisma.QueryMode.insensitive } } },
              ],
            },
            select: {
              id: true,
              poNumber: true,
              title: true,
              status: true,
              vendor: { select: { name: true } },
            },
            orderBy: { createdAt: "desc" },
            take: 5,
          })
        : Promise.resolve([]),
      prisma.designRequest.findMany({
        where: {
          ...branchFilter,
          deletedAt: null,
          OR: [ci("requestNumber"), ci("title"), ci("systemType")],
        },
        select: {
          id: true,
          requestNumber: true,
          title: true,
          status: true,
        },
        orderBy: { createdAt: "desc" },
        take: 5,
      }),
      prisma.serviceTicket.findMany({
        where: {
          ...branchFilter,
          OR: [
            ci("ticketNumber"),
            ci("title"),
            { company: { name: { contains: q, mode: Prisma.QueryMode.insensitive } } },
          ],
        },
        select: {
          id: true,
          ticketNumber: true,
          title: true,
          status: true,
          company: { select: { name: true } },
        },
        orderBy: { reportedAt: "desc" },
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
      ...opportunities.map((o) => ({
        id: `opportunity-${o.id}`,
        entity: "opportunity" as const,
        title: o.company?.name || "Walk-in Opportunity",
        subtitle: `${o.type.replace(/_/g, " ")} · ${o.status}`,
        href: `/opportunities/${o.id}`,
      })),
      ...leads.map((l) => ({
        id: `lead-${l.id}`,
        entity: "lead" as const,
        title: l.title || l.companyName || l.contactName || "Lead inquiry",
        subtitle: `Lead · ${l.status}`,
        href: `/leads/${l.id}`,
      })),
      ...quotations.map((qt) => ({
        id: `quotation-${qt.id}`,
        entity: "quotation" as const,
        title: `${qt.quoteNumber} · ${qt.title}`,
        subtitle: [qt.company?.name, qt.status].filter(Boolean).join(" · "),
        href: `/quotations/${qt.id}`,
      })),
      ...accreditations.map((a) => ({
        id: `accreditation-${a.id}`,
        entity: "accreditation" as const,
        title: a.company.name,
        subtitle: `Accreditation · ${a.status.replace(/_/g, " ")}`,
        href: `/accreditations/${a.id}`,
      })),
      ...projects.map((p) => ({
        id: `project-${p.id}`,
        entity: "project" as const,
        title: p.projectName,
        subtitle: `${p.company.name} · ${p.status}`,
        href: `/projects/${p.id}`,
      })),
      ...vendors.map((v) => ({
        id: `vendor-${v.id}`,
        entity: "vendor" as const,
        title: v.name,
        subtitle: `${v.category || "Vendor"} · ${v.status}`,
        href: `/vendors/${v.id}`,
      })),
      ...itemMasters.map((item) => ({
        id: `item-${item.id}`,
        entity: "item_master" as const,
        title: item.sku ? `${item.sku} · ${item.name}` : item.name,
        subtitle: [item.brand, item.category].filter(Boolean).join(" · ") || "Item Master",
        href: "/item-master",
      })),
      ...competitors.map((c) => ({
        id: `competitor-${c.id}`,
        entity: "competitor" as const,
        title: c.name,
        subtitle: c.brandsCarried || "Competitor",
        href: `/competitors/${c.id}`,
      })),
      ...invoices.map((inv) => ({
        id: `invoice-${inv.id}`,
        entity: "invoice" as const,
        title: inv.invoiceNumber,
        subtitle: `${inv.company.name} · ${inv.status}`,
        href: `/projects/billing?projectId=${inv.projectId}`,
      })),
      ...purchaseOrders.map((po) => ({
        id: `po-${po.id}`,
        entity: "purchase_order" as const,
        title: `${po.poNumber} · ${po.title}`,
        subtitle: `${po.vendor.name} · ${po.status}`,
        href: "/purchasing/purchase-orders",
      })),
      ...designRequests.map((dr) => ({
        id: `design-${dr.id}`,
        entity: "design_request" as const,
        title: `${dr.requestNumber} · ${dr.title}`,
        subtitle: `Design · ${dr.status}`,
        href: "/design/drawings",
      })),
      ...serviceTickets.map((st) => ({
        id: `ticket-${st.id}`,
        entity: "service_ticket" as const,
        title: `${st.ticketNumber} · ${st.title}`,
        subtitle: `${st.company.name} · ${st.status}`,
        href: "/operations/service",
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
