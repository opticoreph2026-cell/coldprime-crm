import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@/lib/prisma/client/client";
import { getBranchFilter, resolveBranchForParents } from "@/lib/branch";
import { logAudit } from "@/lib/audit";
import { parseOr400, readJson } from "@/lib/validations";
import { documentCreateSchema } from "@/lib/validations/document";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";

type DocumentParentField =
  | "companyId"
  | "opportunityId"
  | "projectId"
  | "accreditationId"
  | "vendorId"
  | "quotationId"
  | "designRequestId"
  | "invoiceId"
  | "serviceTicketId";

// Resolve optional parent reference branchId and enforce existence
async function resolveParentBranch(
  field: DocumentParentField,
  id: string
): Promise<string | null> {
  if (field === "vendorId") {
    const rec = await prisma.vendor.findUnique({
      where: { id },
      select: { branchId: true },
    });
    return rec?.branchId ?? null;
  }
  if (field === "serviceTicketId") {
    const rec = await prisma.serviceTicket.findUnique({
      where: { id },
      select: { branchId: true },
    });
    return rec?.branchId ?? null;
  }
  const model = field === "companyId" ? prisma.company
    : field === "opportunityId" ? prisma.opportunity
    : field === "accreditationId" ? prisma.accreditation
    : field === "quotationId" ? prisma.quotation
    : field === "designRequestId" ? prisma.designRequest
    : field === "invoiceId" ? prisma.invoice
    : prisma.project;
  const rec = await (model as { findFirst: (args: object) => Promise<{ branchId: string } | null> }).findFirst({
    where: { id, deletedAt: null },
    select: { branchId: true },
  });
  return rec?.branchId ?? null;
}

export async function GET(request: Request) {
  try {
    await requireRouteAccess(request, "GET");
    const branchFilter = await getBranchFilter();

    const { searchParams } = new URL(request.url);
    const companyId = searchParams.get("companyId") || undefined;
    const opportunityId = searchParams.get("opportunityId") || undefined;
    const projectId = searchParams.get("projectId") || undefined;
    const accreditationId = searchParams.get("accreditationId") || undefined;
    const vendorId = searchParams.get("vendorId") || undefined;
    const quotationId = searchParams.get("quotationId") || undefined;
    const designRequestId = searchParams.get("designRequestId") || undefined;
    const invoiceId = searchParams.get("invoiceId") || undefined;
    const serviceTicketId = searchParams.get("serviceTicketId") || undefined;
    const category = searchParams.get("category") || undefined;
    const page = Math.max(1, parseInt(searchParams.get("page") || "1") || 1);
    const limit = Math.min(200, Math.max(1, parseInt(searchParams.get("limit") || "50") || 50));
    const offset = (page - 1) * limit;

    const where: Prisma.DocumentWhereInput = {
      ...branchFilter,
      ...(companyId && { companyId }),
      ...(opportunityId && { opportunityId }),
      ...(projectId && { projectId }),
      ...(accreditationId && { accreditationId }),
      ...(vendorId && { vendorId }),
      ...(quotationId && { quotationId }),
      ...(designRequestId && { designRequestId }),
      ...(invoiceId && { invoiceId }),
      ...(serviceTicketId && { serviceTicketId }),
      ...(category && { category }),
    };

    const [documents, total] = await Promise.all([
      prisma.document.findMany({
        where,
        include: {
          company: { select: { id: true, name: true } },
          opportunity: { select: { id: true, status: true, companyId: true } },
          project: { select: { id: true, projectName: true } },
          accreditation: { select: { id: true, status: true, companyId: true } },
          vendor: { select: { id: true, name: true } },
          quotation: { select: { id: true, quoteNumber: true, title: true } },
          designRequest: { select: { id: true, requestNumber: true, title: true } },
          invoice: { select: { id: true, invoiceNumber: true } },
          serviceTicket: { select: { id: true, ticketNumber: true, title: true } },
        },
        orderBy: { createdAt: "desc" },
        skip: offset,
        take: limit,
      }),
      prisma.document.count({ where }),
    ]);

    return NextResponse.json({
      data: documents,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error fetching documents:", error);
    return NextResponse.json({ error: "Failed to fetch documents" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireRouteAccess(request, "POST");

    const parsed = parseOr400(documentCreateSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;
    const {
      category,
      fileName,
      fileUrl,
      companyId,
      opportunityId,
      projectId,
      accreditationId,
      vendorId,
      quotationId,
      designRequestId,
      invoiceId,
      serviceTicketId,
    } = body;

    const parentChecks: Array<[DocumentParentField, string | null | undefined, string]> = [
      ["companyId", companyId, "Company not found"],
      ["opportunityId", opportunityId, "Opportunity not found"],
      ["projectId", projectId, "Project not found"],
      ["accreditationId", accreditationId, "Accreditation not found"],
      ["vendorId", vendorId, "Vendor not found"],
      ["quotationId", quotationId, "Quotation not found"],
      ["designRequestId", designRequestId, "Design Request not found"],
      ["invoiceId", invoiceId, "Invoice not found"],
      ["serviceTicketId", serviceTicketId, "Service Ticket not found"],
    ];

    const resolvedBranches: Array<string | null> = [];
    for (const [field, refId, errMsg] of parentChecks) {
      if (!refId) continue;
      const bId = await resolveParentBranch(field, refId);
      if (!bId) {
        return NextResponse.json({ error: errMsg }, { status: 400 });
      }
      resolvedBranches.push(bId);
    }

    const branchId = await resolveBranchForParents(session, resolvedBranches);

    const document = await prisma.document.create({
      data: {
        branchId,
        category,
        fileName: fileName.trim(),
        fileUrl: fileUrl.trim(),
        companyId: companyId || null,
        opportunityId: opportunityId || null,
        projectId: projectId || null,
        accreditationId: accreditationId || null,
        vendorId: vendorId || null,
        quotationId: quotationId || null,
        designRequestId: designRequestId || null,
        invoiceId: invoiceId || null,
        serviceTicketId: serviceTicketId || null,
      },
      include: {
        company: { select: { id: true, name: true } },
        opportunity: { select: { id: true, status: true } },
        project: { select: { id: true, projectName: true } },
        accreditation: { select: { id: true, status: true } },
        vendor: { select: { id: true, name: true } },
        quotation: { select: { id: true, quoteNumber: true, title: true } },
        designRequest: { select: { id: true, requestNumber: true, title: true } },
        invoice: { select: { id: true, invoiceNumber: true } },
        serviceTicket: { select: { id: true, ticketNumber: true, title: true } },
      },
    });

    await logAudit({ branchId, action: "CREATE", entity: "document", entityId: document.id, details: { fileName, category } });

    return NextResponse.json(document, { status: 201 });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error creating document:", error);
    return NextResponse.json({ error: "Failed to create document" }, { status: 500 });
  }
}
