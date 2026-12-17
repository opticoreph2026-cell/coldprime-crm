import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import { parseOr400, readJson } from "@/lib/validations";
import { profileUpdateSchema } from "@/lib/validations/user";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";

export async function GET(request: Request) {
  try {
    const session = await requireRouteAccess(request, "GET");

    const user = await prisma.user.findUnique({
      where: { id: session.id as string },
      select: { id: true, name: true, email: true, phone: true, signatureEmail: true },
    });
    if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 });

    return NextResponse.json({
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone || "",
      signatureEmail: user.signatureEmail || user.email,
    });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    const msg = error instanceof Error ? error.message : "Failed to load profile";
    console.error("Error loading profile:", error);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const session = await requireRouteAccess(request, "PUT");

    const parsed = parseOr400(profileUpdateSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const name = parsed.data.name;
    const phone = parsed.data.phone ?? "";
    const signatureEmail = parsed.data.signatureEmail ?? "";

    const user = await prisma.user.update({
      where: { id: session.id as string },
      data: {
        name,
        phone: phone || null,
        signatureEmail: signatureEmail || null,
      },
      select: { id: true, name: true, email: true, phone: true, signatureEmail: true, branchId: true, activeBranchId: true },
    });

    const auditBranchId = user.activeBranchId || user.branchId;
    if (auditBranchId) {
      await logAudit({
        userId: session.id as string,
        branchId: auditBranchId,
        action: "UPDATE",
        entity: "profile",
        entityId: session.id as string,
        details: { name: user.name },
      });
    }

    return NextResponse.json({
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone || "",
      signatureEmail: user.signatureEmail || user.email,
    });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    const msg = error instanceof Error ? error.message : "Failed to save profile";
    console.error("Error saving profile:", error);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
