import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getBranchFilter, resolveBranchForParents } from "@/lib/branch";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";
import { parseOr400, readJson } from "@/lib/validations";
import { purchaseOrderCreateSchema } from "@/lib/validations/phase7_8";
import { allocateDocumentNumber } from "@/lib/sequence";
import { toDateOrNull } from "@/lib/opportunities/util";
import { logAudit } from "@/lib/audit";
import { notifyRecordUpdate } from "@/lib/notifications";

function round2(n: number) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export async function GET(request: Request) {
  try {
    await requireRouteAccess(request, "GET");
    const branchFilter = await getBranchFilter();

    const pos = await prisma.purchaseOrder.findMany({
      where: { ...branchFilter, deletedAt: null },
      include: {
        vendor: { select: { id: true, name: true } },
        project: { select: { id: true, projectName: true } },
        quotation: {
          select: {
            id: true,
            quoteNumber: true,
            title: true,
            currentRevisionNumber: true,
            revisions: {
              select: { revisionNumber: true, internalCost: true },
            },
          },
        },
        approvedBy: { select: { id: true, name: true } },
        lines: { orderBy: [{ sortOrder: "asc" }] },
      },
      orderBy: [{ updatedAt: "desc" }],
      take: 150,
    });

    // Compute L-11 Procurement-vs-BOQ tie-out per PO when linked to a Quotation
    return NextResponse.json({
      data: pos.map((po) => {
        const rev = po.quotation?.revisions.find(
          (r) => r.revisionNumber === po.quotation?.currentRevisionNumber
        );
        const boqInternalBudget = rev ? Number(rev.internalCost) : null;
        const subtotalNet = Number(po.subtotalNet);
        return {
          ...po,
          subtotalNet,
          vatAmount: Number(po.vatAmount),
          totalAmount: Number(po.totalAmount),
          boqInternalBudget,
          exceedsBoqBudget: boqInternalBudget !== null && subtotalNet > boqInternalBudget,
          lines: po.lines.map((l) => ({
            ...l,
            qtyOrdered: Number(l.qtyOrdered),
            qtyReceived: Number(l.qtyReceived),
            unitCost: Number(l.unitCost),
            lineTotal: Number(l.lineTotal),
          })),
        };
      }),
    });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error fetching purchase orders:", error);
    return NextResponse.json({ error: "Failed to load purchase orders" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireRouteAccess(request, "POST");

    const parsed = parseOr400(purchaseOrderCreateSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    const [vendor, project, quotation] = await Promise.all([
      prisma.vendor.findFirst({
        where: { id: body.vendorId },
        select: { id: true, branchId: true, name: true },
      }),
      body.projectId
        ? prisma.project.findFirst({
            where: { id: body.projectId, deletedAt: null },
            select: { id: true, branchId: true },
          })
        : Promise.resolve(null),
      body.quotationId
        ? prisma.quotation.findFirst({
            where: { id: body.quotationId, deletedAt: null },
            select: { id: true, branchId: true },
          })
        : Promise.resolve(null),
    ]);
    if (!vendor) {
      return NextResponse.json({ error: "Vendor not found" }, { status: 404 });
    }
    if (body.projectId && !project) {
      return NextResponse.json({ error: "Project not found" }, { status: 400 });
    }
    if (body.quotationId && !quotation) {
      return NextResponse.json({ error: "Quotation not found" }, { status: 400 });
    }

    const branchId = await resolveBranchForParents(session, [
      vendor.branchId,
      project?.branchId,
      quotation?.branchId,
    ]);

    const lineValues = body.lines.map((l) => {
      const qty = Number(l.qtyOrdered);
      const cost = Number(l.unitCost);
      return {
        ...l,
        qty,
        cost,
        lineTotal: round2(qty * cost),
      };
    });

    const rawSum = round2(lineValues.reduce((acc, l) => acc + l.lineTotal, 0));
    const subtotalNet = body.vatInclusive ? round2(rawSum / 1.12) : rawSum;
    const vatAmount = body.vatInclusive ? round2(rawSum - subtotalNet) : round2(subtotalNet * 0.12);
    const totalAmount = body.vatInclusive ? rawSum : round2(subtotalNet + vatAmount);

    const bp = await prisma.branchProfile.findUnique({
      where: { branchId },
      select: { poApprovalThreshold: true, discountApprovalEnabled: true },
    });
    const threshold = bp ? Number(bp.poApprovalThreshold) : 500000;
    const approvalRequired = totalAmount > threshold;

    const created = await prisma.$transaction(async (tx) => {
      const alloc = await allocateDocumentNumber("po:PO", tx);
      return tx.purchaseOrder.create({
        data: {
          branchId,
          poNumber: alloc.number,
          title: body.title.trim(),
          vendorId: vendor.id,
          projectId: body.projectId || null,
          quotationId: body.quotationId || null,
          status: approvalRequired ? "PENDING_APPROVAL" : "DRAFT",
          issueDate: body.issueDate ? toDateOrNull(body.issueDate) : new Date(),
          expectedDelivery: body.expectedDelivery ? toDateOrNull(body.expectedDelivery) : null,
          subtotalNet,
          vatAmount,
          totalAmount,
          paymentTerms: body.paymentTerms?.trim() || null,
          approvalRequired,
          notes: body.notes?.trim() || null,
          lines: {
            create: lineValues.map((l, idx) => ({
              itemMasterId: l.itemMasterId || null,
              description: l.description.trim(),
              unit: l.unit,
              qtyOrdered: l.qty,
              qtyReceived: 0,
              unitCost: l.cost,
              lineTotal: l.lineTotal,
              sortOrder: idx,
            })),
          },
        },
        include: {
          vendor: { select: { id: true, name: true } },
          lines: true,
        },
      });
    });

    if (approvalRequired) {
      await notifyRecordUpdate({
        branchId,
        actorId: session.id,
        actorName: session.name,
        includeBranchAdminsFallback: true,
        type: "PURCHASE_ORDER_APPROVAL_REQUIRED",
        severity: "warning",
        recordName: `${created.poNumber} — ${created.title}`,
        changeSummary: `created PO ${created.poNumber} totaling PHP ${totalAmount.toLocaleString("en-PH")} (exceeds PHP ${threshold.toLocaleString("en-PH")} threshold)`,
        recordUrl: "/purchasing/purchase-orders",
      });
    }

    await logAudit({
      userId: session.id,
      branchId,
      action: "CREATE",
      entity: "purchase_order",
      entityId: created.id,
      details: { poNumber: created.poNumber, vendor: vendor.name, totalAmount, approvalRequired },
    });

    return NextResponse.json(
      {
        ...created,
        subtotalNet: Number(created.subtotalNet),
        vatAmount: Number(created.vatAmount),
        totalAmount: Number(created.totalAmount),
      },
      { status: 201 }
    );
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error creating purchase order:", error);
    return NextResponse.json({ error: "Failed to create purchase order" }, { status: 500 });
  }
}
