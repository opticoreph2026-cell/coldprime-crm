import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getBranchFilter } from "@/lib/branch";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";
import { parseOr400, readJson } from "@/lib/validations";
import { collectionCreateSchema } from "@/lib/validations/phase6";
import { deriveInvoiceCollectionStatus } from "@/lib/billing/calculations";
import { toDateOrNull } from "@/lib/opportunities/util";
import { logAudit } from "@/lib/audit";

export async function GET(request: Request) {
  try {
    await requireRouteAccess(request, "GET");
    const branchFilter = await getBranchFilter();
    const { searchParams } = new URL(request.url);
    const projectId = searchParams.get("projectId") || undefined;
    const invoiceId = searchParams.get("invoiceId") || undefined;

    const rows = await prisma.collectionReceipt.findMany({
      where: {
        ...branchFilter,
        ...(projectId ? { projectId } : {}),
        ...(invoiceId ? { invoiceId } : {}),
      },
      include: {
        invoice: { select: { id: true, invoiceNumber: true } },
        project: { select: { id: true, projectName: true } },
        company: { select: { id: true, name: true } },
        recordedBy: { select: { id: true, name: true } },
      },
      orderBy: [{ collectedDate: "desc" }, { createdAt: "desc" }],
      take: 200,
    });

    return NextResponse.json({
      data: rows.map((r) => ({
        ...r,
        amountPaid: Number(r.amountPaid),
      })),
    });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error fetching collections:", error);
    return NextResponse.json({ error: "Failed to load collections" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireRouteAccess(request, "POST");
    const branchFilter = await getBranchFilter();

    const parsed = parseOr400(collectionCreateSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    const invoice = await prisma.invoice.findFirst({
      where: { id: body.invoiceId, ...branchFilter, deletedAt: null },
    });
    if (!invoice) {
      return NextResponse.json({ error: "Invoice not found" }, { status: 404 });
    }
    if (invoice.status === "VOID") {
      return NextResponse.json({ error: "Cannot record payment on a VOID invoice." }, { status: 409 });
    }

    const amountPaid = Number(body.amountPaid);

    const result = await prisma.$transaction(async (tx) => {
      const receipt = await tx.collectionReceipt.create({
        data: {
          branchId: invoice.branchId,
          invoiceId: invoice.id,
          projectId: invoice.projectId,
          companyId: invoice.companyId,
          receiptNumber: body.receiptNumber.trim(),
          paymentMethod: body.paymentMethod,
          referenceNo: body.referenceNo?.trim() || null,
          amountPaid,
          collectedDate: body.collectedDate ? toDateOrNull(body.collectedDate) ?? new Date() : new Date(),
          recordedById: session.id,
          notes: body.notes?.trim() || null,
        },
      });

      const nextCollected = Number(invoice.amountCollected) + amountPaid;
      const derived = deriveInvoiceCollectionStatus({
        currentStatus: invoice.status,
        grossAmount: Number(invoice.grossAmount),
        amountCollected: nextCollected,
        cwtCollected: Number(invoice.cwtCollected),
      });

      const updatedInvoice = await tx.invoice.update({
        where: { id: invoice.id },
        data: {
          amountCollected: nextCollected,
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

      return { receipt, updatedInvoice };
    });

    await logAudit({
      userId: session.id,
      branchId: invoice.branchId,
      action: "CREATE",
      entity: "collection_receipt",
      entityId: result.receipt.id,
      details: {
        invoiceNumber: invoice.invoiceNumber,
        receiptNumber: result.receipt.receiptNumber,
        amountPaid,
        invoiceStatus: result.updatedInvoice.status,
      },
    });

    return NextResponse.json(
      {
        ...result.receipt,
        amountPaid: Number(result.receipt.amountPaid),
        invoiceStatus: result.updatedInvoice.status,
      },
      { status: 201 }
    );
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error recording collection:", error);
    return NextResponse.json({ error: "Failed to record collection" }, { status: 500 });
  }
}
