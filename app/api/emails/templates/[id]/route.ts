import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getBranchFilter } from "@/lib/branch";
import { parseOr400, readJson } from "@/lib/validations";
import { emailTemplateUpdateSchema } from "@/lib/validations/email-template";
import { logAudit } from "@/lib/audit";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireRouteAccess(request, "GET");
    const branchFilter = await getBranchFilter();
    const { id } = await params;
    if (!id) return NextResponse.json({ error: "ID required" }, { status: 400 });

    const template = await prisma.emailTemplate.findFirst({
      where: { id, branchId: branchFilter.branchId },
    });
    if (!template) return NextResponse.json({ error: "Template not found" }, { status: 404 });
    return NextResponse.json(template);
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    const msg = error instanceof Error ? error.message : "Unknown error";
    if (msg === "No branch assigned") return NextResponse.json({ error: "No branch assigned" }, { status: 400 });
    console.error("Error fetching template:", error);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireRouteAccess(request, "PUT");
    const branchFilter = await getBranchFilter();
    const { id } = await params;
    const parsed = parseOr400(emailTemplateUpdateSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;
    const { name, subject, body: bodyContent, category } = body;
    if (!id) return NextResponse.json({ error: "ID required" }, { status: 400 });

    await prisma.emailTemplate.updateMany({
      where: { id, branchId: branchFilter.branchId },
      data: { name, subject, body: bodyContent, category, updatedAt: new Date() },
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    const msg = error instanceof Error ? error.message : "Unknown error";
    if ((error as { code?: string })?.code === "P2002" || msg.includes("Unique constraint")) {
      return NextResponse.json(
        { error: "A template with this name already exists in this branch — choose a different name." },
        { status: 409 }
      );
    }
    if (msg === "No branch assigned") return NextResponse.json({ error: "No branch assigned" }, { status: 400 });
    console.error("Error updating template:", error);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireRouteAccess(request, "DELETE");
    const branchFilter = await getBranchFilter();
    const { id } = await params;
    if (!id) return NextResponse.json({ error: "ID required" }, { status: 400 });

    const template = await prisma.emailTemplate.findFirst({
      where: { id, branchId: branchFilter.branchId },
      select: { id: true, name: true, branchId: true },
    });
    if (!template) return NextResponse.json({ error: "Template not found" }, { status: 404 });

    // Real hard delete (master instructions Phase 3). Sent-log rows keep
    // their history but lose the template reference instead of blocking the
    // delete (or orphaning), so unlink them first.
    await prisma.emailLog.updateMany({ where: { templateId: id }, data: { templateId: null } });
    await prisma.emailTemplate.delete({ where: { id } });
    await logAudit({
      userId: session.id,
      branchId: template.branchId,
      action: "DELETE",
      entity: "template",
      entityId: id,
      details: { label: template.name },
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    const msg = error instanceof Error ? error.message : "Unknown error";
    if (msg === "No branch assigned") return NextResponse.json({ error: "No branch assigned" }, { status: 400 });
    console.error("Error deleting template:", error);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}
