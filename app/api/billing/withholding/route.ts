import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getBranchFilter } from "@/lib/branch";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";
import { parseOr400, readJson } from "@/lib/validations";
import { withholdingCreateSchema } from "@/lib/validations/phase6";
import { deriveInvoiceCollectionStatus } from "@/lib/billing/calculations";
import { toDateOrNull } from "@/lib/opportunities/util";
import { logAudit } from "@/lib/audit";

export async function GET(request: Request) {
  try {
    await requireRouteAccess(request, "GET");
    const branchFilter = await getBranchFilter();
    const { searchParams } = new URL(request.url);
    const invoiceId = searchParams.get("invoiceId") || undefined;
    const projectId = searchParams.get("projectId") || undefined;

    const rows = await prisma.withholdingTaxRecord.findMany({
      where: {
        ...branchFilter,
        ...(invoiceId ? { invoiceId } : {}),
        ...(projectId ? { invoice: { projectId, deletedAt: null } } : {}),
      },
      include: {
        invoice: { select: { id: true, invoiceNumber: true, projectId: true } },
        company: { select: { id: true, name: true, tin: true } },
      },
      orderBy: [{ createdAt: "desc" }],
      take: 200,
    });

    return NextResponse.json({
      data: rows.map((r) => ({
        ...r,
        taxBase: Number(r.taxBase),
        taxWithheld: Number(r.taxWithheld),
      })),
    });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error fetching 2307 CWT records:", error);
    return NextResponse.json({ error: "Failed to load 2307 records" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireRouteAccess(request, "POST");
    const branchFilter = await getBranchFilter();

    const parsed = parseOr400(withholdingCreateSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    const invoice = await prisma.invoice.findFirst({
      where: { id: body.invoiceId, ...branchFilter, deletedAt: null },
    });
    if (!invoice) {
      return NextResponse.json({ error: "Invoice not found" }, { status: 404 });
    }
    if (invoice.status === "VOID") {
      return NextResponse.json({ error: "Cannot attach CWT 2307 to a VOID invoice." }, { status: 409 });
    }

    const taxWithheld = Number(body.taxWithheld);
    const taxBase = body.taxBase ? Number(body.taxBase) : Number(invoice.subtotalNet);

    const result = await prisma.$transaction(async (tx) => {
      const cwtRow = await tx.withholdingTaxRecord.create({
        data: {
          branchId: invoice.branchId,
          invoiceId: invoice.id,
          companyId: invoice.companyId,
          certificateNumber: body.certificateNumber?.trim() || null,
          atcCode: body.atcCode,
          rateBps: body.rateBps,
          taxBase,
          taxWithheld,
          periodFrom: body.periodFrom ? toDateOrNull(body.periodFrom) : null,
          periodTo: body.periodTo ? toDateOrNull(body.periodTo) : null,
          receivedDate: body.receivedDate ? toDateOrNull(body.receivedDate) : new Date(),
          status: body.status,
          notes: body.notes?.trim() || null,
        },
      });

      const nextCwtCollected = Number(invoice.cwtCollected) + taxWithheld;
      const derived = deriveInvoiceCollectionStatus({
        currentStatus: invoice.status,
        grossAmount: Number(invoice.grossAmount),
        amountCollected: Number(invoice.amountCollected),
        cwtCollected: nextCwtCollected,
      });

      const updatedInvoice = await tx.invoice.update({
        where: { id: invoice.id },
        data: {
          cwtCollected: nextCwtCollected,
          status: derived.nextStatus,
          version: { increment: 1 },
        },
      });

      if (derived.nextStatus === "PAID" && invoice.milestoneId) {
        await tx.billingMilestone.update({
          where: { id: invoice.milestoneId },
          data: { status: "PAID" },
        });
      }

      return { cwtRow, updatedInvoice };
    });

    await logAudit({
      userId: session.id,
      branchId: invoice.branchId,
      action: "CREATE",
      entity: "withholding_tax_record",
      entityId: result.cwtRow.id,
      details: {
        invoiceNumber: invoice.invoiceNumber,
        certificateNumber: result.cwtRow.certificateNumber,
        atcCode: result.cwtRow.atcCode,
        taxWithheld,
      },
    });

    return NextResponse.json(
      {
        ...result.cwtRow,
        taxBase: Number(result.cwtRow.taxBase),
        taxWithheld: Number(result.cwtRow.taxWithheld),
        invoiceStatus: result.updatedInvoice.status,
      },
      { status: 201 }
    );
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error recording 2307 CWT:", error);
    return NextResponse.json({ error: "Failed to record Form 2307 CWT" }, { status: 500 });
  }
}
