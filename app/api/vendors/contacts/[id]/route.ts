import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getBranchFilter } from "@/lib/branch";
import { logAudit } from "@/lib/audit";
import { parseOr400, readJson } from "@/lib/validations";
import { vendorContactUpdateSchema } from "@/lib/validations/vendor";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireRouteAccess(request, "PUT");
    const branchFilter = await getBranchFilter();
        const { id } = await params;
    const parsed = parseOr400(vendorContactUpdateSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;
    const { firstName, lastName, position, email, mobile, landline, contactPreference, notes } = body;

    const contact = await prisma.vendorContact.findUnique({
      where: { id },
      include: { vendor: { select: { branchId: true } } },
    });
    if (!contact || (branchFilter.branchId && contact.vendor.branchId !== branchFilter.branchId)) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const updated = await prisma.vendorContact.update({
      where: { id },
      data: {
        firstName: firstName?.trim() || contact.firstName,
        lastName: lastName?.trim() || contact.lastName,
        position: position?.trim() || contact.position,
        email: email?.trim() || contact.email,
        mobile: mobile?.trim() || contact.mobile,
        landline: landline?.trim() || contact.landline,
        contactPreference: contactPreference || contact.contactPreference,
        notes: notes?.trim() || contact.notes,
      },
    });

    await logAudit({ branchId: branchFilter.branchId ?? contact.vendor.branchId, action: "UPDATE", entity: "vendor_contact", entityId: contact.id, details: { name: `${updated.firstName} ${updated.lastName || ""}` } });

    return NextResponse.json(updated);
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error updating vendor contact:", error);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireRouteAccess(request, "DELETE");
    const branchFilter = await getBranchFilter();
        const { id } = await params;

    const contact = await prisma.vendorContact.findUnique({
      where: { id },
      include: { vendor: { select: { branchId: true } } },
    });
    if (!contact || (branchFilter.branchId && contact.vendor.branchId !== branchFilter.branchId)) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    await prisma.vendorContact.delete({ where: { id } });
    await logAudit({ branchId: branchFilter.branchId ?? contact.vendor.branchId, action: "DELETE", entity: "vendor_contact", entityId: id });

    return NextResponse.json({ success: true });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error deleting vendor contact:", error);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}
