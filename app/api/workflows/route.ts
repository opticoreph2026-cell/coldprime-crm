import { NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@/lib/prisma/client/client";
import { prisma } from "@/lib/prisma";
import { getBranchFilter, requireBranchId } from "@/lib/branch";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";
import { parseOr400, readJson } from "@/lib/validations";
import { logAudit } from "@/lib/audit";

const workflowCreateSchema = z.object({
  name: z.string().trim().min(1).max(160),
  entity: z.enum(["opportunity", "lead", "quotation", "project", "invoice", "service_ticket"]),
  triggerEvent: z.enum(["STATUS_CHANGE", "CREATED", "OVERDUE"]),
  conditionJson: z.record(z.string(), z.unknown()).optional().default({}),
  actionType: z.enum(["NOTIFY_MANAGERS", "CREATE_TASK", "PROMOTE_COMPANY", "WEBHOOK_OUTBOX"]),
  actionConfig: z.record(z.string(), z.unknown()).optional().default({}),
});

const workflowToggleSchema = z.object({
  id: z.string().min(1),
  isActive: z.boolean(),
});

export async function GET(request: Request) {
  try {
    await requireRouteAccess(request, "GET");
    const branchFilter = await getBranchFilter();
    const rules = await prisma.workflowRule.findMany({
      where: branchFilter,
      orderBy: [{ entity: "asc" }, { createdAt: "desc" }],
    });
    return NextResponse.json({ data: rules });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    return NextResponse.json({ error: "Failed to load workflow rules" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireRouteAccess(request, "POST");
    const branchId = await requireBranchId();
    const parsed = parseOr400(workflowCreateSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    const created = await prisma.workflowRule.create({
      data: {
        branchId,
        name: body.name,
        entity: body.entity,
        triggerEvent: body.triggerEvent,
        conditionJson: body.conditionJson as unknown as Prisma.InputJsonValue,
        actionType: body.actionType,
        actionConfig: body.actionConfig as unknown as Prisma.InputJsonValue,
      },
    });
    await logAudit({
      userId: session.id,
      branchId,
      action: "CREATE",
      entity: "workflow_rule",
      entityId: created.id,
      details: { name: created.name, entity: created.entity, triggerEvent: created.triggerEvent },
    });
    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    return NextResponse.json({ error: "Failed to create workflow rule" }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    await requireRouteAccess(request, "PUT");
    const branchFilter = await getBranchFilter();
    const parsed = parseOr400(workflowToggleSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;

    const existing = await prisma.workflowRule.findFirst({
      where: { id: parsed.data.id, ...branchFilter },
    });
    if (!existing) return NextResponse.json({ error: "Rule not found" }, { status: 404 });

    const updated = await prisma.workflowRule.update({
      where: { id: existing.id },
      data: { isActive: parsed.data.isActive },
    });
    return NextResponse.json(updated);
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    return NextResponse.json({ error: "Failed to update workflow rule" }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    await requireRouteAccess(request, "DELETE");
    const branchFilter = await getBranchFilter();
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id") || "";
    const existing = await prisma.workflowRule.findFirst({
      where: { id, ...branchFilter },
    });
    if (!existing) return NextResponse.json({ error: "Rule not found" }, { status: 404 });
    await prisma.workflowRule.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    return NextResponse.json({ error: "Failed to delete workflow rule" }, { status: 500 });
  }
}
