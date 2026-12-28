import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getBranchFilter } from "@/lib/branch";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";
import { parseOr400, readJson } from "@/lib/validations";
import { invoiceCreateSchema } from "@/lib/validations/phase6";
import { allocateDocumentNumber } from "@/lib/sequence";
import { computeInvoiceTaxSplit } from "@/lib/billing/calculations";
import { toDateOrNull } from "@/lib/opportunities/util";
import { logAudit } from "@/lib/audit";
import { triggerWorkflowsSafe } from "@/lib/workflow-engine";

export async function GET(request: Request) {
  try {
    await requireRouteAccess(request, "GET");
    const branchFilter = await getBranchFilter();
    const { searchParams } = new URL(request.url);
    const projectId = searchParams.get("projectId") || undefined;
    const status = searchParams.get("status") || undefined;

    const rows = await prisma.invoice.findMany({
      where: {
        ...branchFilter,
        deletedAt: null,
        ...(projectId ? { projectId } : {}),
        ...(status ? { status } : {}),
      },
      include: {
        project: { select: { id: true, projectName: true } },
        company: { select: { id: true, name: true, tin: true } },
        milestone: { select: { id: true, name: true } },
        collections: {
          orderBy: [{ collectedDate: "desc" }],
        },
        withholdingRecords: {
          orderBy: [{ createdAt: "desc" }],
        },
      },
      orderBy: [{ issueDate: "desc" }, { createdAt: "desc" }],
      take: 200,
    });

    return NextResponse.json({
      data: rows.map((inv) => ({
        ...inv,
        subtotalNet: Number(inv.subtotalNet),
        vatAmount: Number(inv.vatAmount),
        grossAmount: Number(inv.grossAmount),
        cwtExpected: Number(inv.cwtExpected),
        amountCollected: Number(inv.amountCollected),
        cwtCollected: Number(inv.cwtCollected),
        collections: inv.collections.map((c) => ({ ...c, amountPaid: Number(c.amountPaid) })),
        withholdingRecords: inv.withholdingRecords.map((w) => ({
          ...w,
          taxBase: Number(w.taxBase),
          taxWithheld: Number(w.taxWithheld),
        })),
      })),
    });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error fetching invoices:", error);
    return NextResponse.json({ error: "Failed to load invoices" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireRouteAccess(request, "POST");
    const branchFilter = await getBranchFilter();

    const parsed = parseOr400(invoiceCreateSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    const project = await prisma.project.findFirst({
      where: { id: body.projectId, ...branchFilter, deletedAt: null },
      select: { id: true, branchId: true, companyId: true, projectName: true },
    });
    if (!project) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }

    if (body.milestoneId) {
      const milestone = await prisma.billingMilestone.findFirst({
        where: { id: body.milestoneId, projectId: project.id },
        select: { id: true },
      });
      if (!milestone) {
        return NextResponse.json({ error: "Milestone not found for this project" }, { status: 400 });
      }
    }

    const split = computeInvoiceTaxSplit({
      amount: Number(body.grossAmount),
      vatRateBps: body.vatRateBps,
      vatInclusive: body.vatInclusive,
    });

    const branchProfile = await prisma.branchProfile.findUnique({
      where: { branchId: project.branchId },
      select: { eInvoicingEnabled: true },
    });

    const created = await prisma.$transaction(async (tx) => {
      const invoiceNumber =
        body.invoiceNumber?.trim().toUpperCase() ||
        (await allocateDocumentNumber("inv:SI", tx)).number;

      const dup = await tx.invoice.findUnique({
        where: { invoiceNumber },
        select: { id: true },
      });
      if (dup) {
        throw new Error(`DUPLICATE_INVOICE:${invoiceNumber}`);
      }

      const row = await tx.invoice.create({
        data: {
          branchId: project.branchId,
          projectId: project.id,
          companyId: project.companyId,
          milestoneId: body.milestoneId || null,
          invoiceNumber,
          invoiceType: body.invoiceType,
          status: "ISSUED",
          issueDate: body.issueDate ? toDateOrNull(body.issueDate) ?? new Date() : new Date(),
          dueDate: body.dueDate ? toDateOrNull(body.dueDate) : null,
          subtotalNet: split.subtotalNet,
          vatAmount: split.vatAmount,
          grossAmount: split.grossAmount,
          cwtExpected: body.cwtExpected ? Number(body.cwtExpected) : 0,
          eInvoiceStatus: branchProfile?.eInvoicingEnabled ? "PENDING_SUBMISSION" : "NOT_APPLICABLE",
          notes: body.notes?.trim() || null,
        },
        include: {
          project: { select: { id: true, projectName: true } },
          company: { select: { id: true, name: true } },
          milestone: { select: { id: true, name: true } },
        },
      });

      if (body.milestoneId) {
        await tx.billingMilestone.update({
          where: { id: body.milestoneId },
          data: { status: "INVOICED" },
        });
      }

      return row;
    });

    await logAudit({
      userId: session.id,
      branchId: project.branchId,
      action: "CREATE",
      entity: "invoice",
      entityId: created.id,
      details: {
        invoiceNumber: created.invoiceNumber,
        projectId: project.id,
        grossAmount: Number(created.grossAmount),
      },
    });

    await triggerWorkflowsSafe({
      branchId: project.branchId,
      entity: "invoice",
      triggerEvent: "CREATED",
      recordId: created.id,
      recordLabel: created.invoiceNumber,
      recordUrl: `/projects/billing?projectId=${project.id}`,
      actorId: session.id,
      actorName: session.name,
      toStatus: created.status,
      value: Number(created.grossAmount),
      companyId: project.companyId,
      projectId: project.id,
      dueDate: created.dueDate,
    });

    return NextResponse.json(
      {
        ...created,
        subtotalNet: Number(created.subtotalNet),
        vatAmount: Number(created.vatAmount),
        grossAmount: Number(created.grossAmount),
        cwtExpected: Number(created.cwtExpected),
        amountCollected: Number(created.amountCollected),
        cwtCollected: Number(created.cwtCollected),
      },
      { status: 201 }
    );
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    const msg = error instanceof Error ? error.message : "";
    if (msg.startsWith("DUPLICATE_INVOICE:")) {
      return NextResponse.json(
        { error: `Invoice number "${msg.split(":")[1]}" already exists.` },
        { status: 409 }
      );
    }
    console.error("Error creating invoice:", error);
    return NextResponse.json({ error: "Failed to create invoice" }, { status: 500 });
  }
}
