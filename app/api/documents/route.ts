import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@/lib/prisma/client/client";
import { getBranchFilter, requireBranchId } from "@/lib/branch";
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

// Verify an optional parent reference exists in the caller's branch
async function verifyParent(
  branchId: string,
  field: DocumentParentField,
  id: string
) {
  if (field === "vendorId") {
    const rec = await prisma.vendor.findUnique({
      where: { id },
      select: { branchId: true },
    });
    return rec && rec.branchId === branchId;
  }
  if (field === "serviceTicketId") {
    const rec = await prisma.serviceTicket.findUnique({
      where: { id },
      select: { branchId: true },
    });
    return rec && rec.branchId === branchId;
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
  return rec && rec.branchId === branchId;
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
    const page = parseInt(searchParams.get("page") || "1");
    const limit = parseInt(searchParams.get("limit") || "50");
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
    await requireRouteAccess(request, "POST");
    const branchId = await requireBranchId();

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

    if (companyId && !(await verifyParent(branchId, "companyId", companyId))) {
      return NextResponse.json({ error: "Company not found in your branch" }, { status: 400 });
    }
    if (opportunityId && !(await verifyParent(branchId, "opportunityId", opportunityId))) {
      return NextResponse.json({ error: "Opportunity not found in your branch" }, { status: 400 });
    }
    if (projectId && !(await verifyParent(branchId, "projectId", projectId))) {
      return NextResponse.json({ error: "Project not found in your branch" }, { status: 400 });
    }
    if (accreditationId && !(await verifyParent(branchId, "accreditationId", accreditationId))) {
      return NextResponse.json({ error: "Accreditation not found in your branch" }, { status: 400 });
    }
    if (vendorId && !(await verifyParent(branchId, "vendorId", vendorId))) {
      return NextResponse.json({ error: "Vendor not found in your branch" }, { status: 400 });
    }
    if (quotationId && !(await verifyParent(branchId, "quotationId", quotationId))) {
      return NextResponse.json({ error: "Quotation not found in your branch" }, { status: 400 });
    }
    if (designRequestId && !(await verifyParent(branchId, "designRequestId", designRequestId))) {
      return NextResponse.json({ error: "Design Request not found in your branch" }, { status: 400 });
    }
    if (invoiceId && !(await verifyParent(branchId, "invoiceId", invoiceId))) {
      return NextResponse.json({ error: "Invoice not found in your branch" }, { status: 400 });
    }
    if (serviceTicketId && !(await verifyParent(branchId, "serviceTicketId", serviceTicketId))) {
      return NextResponse.json({ error: "Service Ticket not found in your branch" }, { status: 400 });
    }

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
