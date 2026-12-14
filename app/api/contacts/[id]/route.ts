import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getBranchFilter, requireAuth } from "@/lib/branch";
import { parseOr400, readJson } from "@/lib/validations";
import { contactUpdateSchema } from "@/lib/validations/contact";
import { conflictResponse } from "@/lib/concurrency";
import { logAudit } from "@/lib/audit";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    try { await requireAuth(); } catch { return NextResponse.json({ error: "Unauthorized" }, { status: 401 }); }
    const branchFilter = await getBranchFilter();

    const { id } = await params;
    const contact = await prisma.contact.findFirst({
      where: { id, ...branchFilter, deletedAt: null },
      include: { company: true },
    });
    if (!contact) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json(contact);
  } catch {
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    let session; try { session = await requireAuth(); } catch { return NextResponse.json({ error: "Unauthorized" }, { status: 401 }); }
    const branchFilter = await getBranchFilter();

    const { id } = await params;
    const existing = await prisma.contact.findFirst({ where: { id, ...branchFilter, deletedAt: null } });
    if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const parsed = parseOr400(contactUpdateSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    const updateData = {
      ...(body.firstName !== undefined && { firstName: body.firstName.trim() }),
      ...(body.lastName !== undefined && { lastName: body.lastName?.trim() || null }),
      ...(body.position !== undefined && { position: body.position?.trim() || null }),
      ...(body.email !== undefined && { email: body.email?.trim() || null }),
      ...(body.mobile !== undefined && { mobile: body.mobile?.trim() || null }),
      ...(body.landline !== undefined && { landline: body.landline?.trim() || null }),
      ...(body.contactPreference !== undefined && { contactPreference: body.contactPreference }),
      ...(body.status !== undefined && { status: body.status }),
      ...(body.notes !== undefined && { notes: body.notes?.trim() || null }),
      version: { increment: 1 },
    };

    if (body.version !== undefined) {
      const updated = await prisma.contact.updateMany({
        where: { id, version: body.version, deletedAt: null },
        data: updateData,
      });
      if (updated.count === 0) return conflictResponse("contact");
    } else {
      await prisma.contact.update({ where: { id }, data: updateData });
    }

    const contact = await prisma.contact.findUniqueOrThrow({ where: { id } });
    const label = `${contact.firstName}${contact.lastName ? " " + contact.lastName : ""}`;
    await logAudit({ userId: session.user.id, branchId: existing.branchId, action: "UPDATE", entity: "contact", entityId: id, details: { companyId: existing.companyId, label, version: contact.version } });
    return NextResponse.json(contact);
  } catch {
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    let session; try { session = await requireAuth(); } catch { return NextResponse.json({ error: "Unauthorized" }, { status: 401 }); }
    const branchFilter = await getBranchFilter();

    const { id } = await params;
    const existing = await prisma.contact.findFirst({ where: { id, ...branchFilter, deletedAt: null } });
    if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

    await prisma.contact.update({
      where: { id },
      data: { deletedAt: new Date(), version: { increment: 1 } },
    });
    const delLabel = `${existing.firstName}${existing.lastName ? " " + existing.lastName : ""}`;
    await logAudit({ userId: session.user.id, branchId: existing.branchId, action: "SOFT_DELETE", entity: "contact", entityId: id, details: { companyId: existing.companyId, label: delLabel } });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error deleting contact:", error);
    return NextResponse.json({ error: "Failed to delete contact" }, { status: 500 });
  }
}
