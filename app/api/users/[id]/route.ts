import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";
import bcrypt from "bcryptjs";
import { parseOr400, readJson } from "@/lib/validations";
import { userUpdateSchema } from "@/lib/validations/user";
import { isForeignKeyError } from "@/lib/prisma-error";
import { logAudit } from "@/lib/audit";

const USER_INCLUDE = {
  branch: { select: { id: true, name: true, slug: true } },
  permissionSets: { include: { set: { select: { id: true, name: true } } } },
} as const;

async function validatePermissionSetIds(ids: string[]): Promise<string | null> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return null;
  const found = await prisma.permissionSet.findMany({
    where: { id: { in: unique } },
    select: { id: true },
  });
  if (found.length !== unique.length) return "One or more permission sets were not found";
  return null;
}

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const viewer = await requireRouteAccess(request, "GET");
    const { id } = await params;

    const user = await prisma.user.findUnique({
      where: { id },
      include: USER_INCLUDE,
    });

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    if (viewer.role !== "HEAD_ADMIN" && (user.branchId !== viewer.branchId || user.role === "HEAD_ADMIN")) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    return NextResponse.json({
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      isActive: user.isActive,
      branch: user.branch,
      permissionSets: user.permissionSets.map((row) => row.set),
      createdAt: user.createdAt,
    });
  } catch (error: unknown) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error fetching user:", error);
    return NextResponse.json({ error: "Failed to fetch user" }, { status: 500 });
  }
}

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const viewer = await requireRouteAccess(request, "PUT");
    const { id } = await params;
    const parsed = parseOr400(userUpdateSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const { name, email, role, branchId, isActive, password, permissionSetIds } = parsed.data;

    const existing = await prisma.user.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    if (viewer.role !== "HEAD_ADMIN" && (existing.branchId !== viewer.branchId || existing.role === "HEAD_ADMIN")) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    if (permissionSetIds !== undefined) {
      if (!viewer.capabilities.has("permission-sets.manage")) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      const problem = await validatePermissionSetIds(permissionSetIds);
      if (problem) return NextResponse.json({ error: problem }, { status: 400 });
    }

    if (viewer.role !== "HEAD_ADMIN" && role === "HEAD_ADMIN") {
      return NextResponse.json({ error: "Cannot assign Head Admin role" }, { status: 403 });
    }

    if (existing.id === viewer.id && (role === "BRANCH_ADMIN" || role === "STAFF" || isActive === false)) {
      return NextResponse.json({ error: "Cannot demote or deactivate your own account" }, { status: 400 });
    }

    const updateData: Record<string, unknown> = {};
    if (name) updateData.name = name.trim();
    if (email && email.trim() !== existing.email) {
      const dupe = await prisma.user.findUnique({ where: { email: email.trim() } });
      if (dupe) {
        return NextResponse.json({ error: "Email already exists" }, { status: 409 });
      }
      updateData.email = email.trim();
    }
    if (role && viewer.role === "HEAD_ADMIN") updateData.role = role;
    if (branchId && viewer.role === "HEAD_ADMIN") updateData.branchId = branchId;
    if (typeof isActive === "boolean") updateData.isActive = isActive;
    if (password) {
      updateData.password = await bcrypt.hash(password, 10);
    }
    if (permissionSetIds !== undefined) {
      const setIds = [...new Set(permissionSetIds)];
      updateData.permissionSets = {
        deleteMany: {},
        ...(setIds.length > 0 && {
          create: setIds.map((setId) => ({ set: { connect: { id: setId } } })),
        }),
      };
    }

    const user = await prisma.user.update({
      where: { id },
      data: updateData,
      include: USER_INCLUDE,
    });

    const auditBranchId = user.branchId || existing.branchId || viewer.branchId;
    if (auditBranchId) {
      await logAudit({
        userId: viewer.id,
        branchId: auditBranchId,
        action: "UPDATE",
        entity: "user",
        entityId: id,
        details: {
          email: user.email,
          role: user.role,
          isActive: user.isActive,
          passwordChanged: Boolean(password),
          permissionSets: user.permissionSets.map((row) => row.set.name),
        },
      });
    }

    return NextResponse.json({
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      isActive: user.isActive,
      branch: user.branch,
      permissionSets: user.permissionSets.map((row) => row.set),
    });
  } catch (error: unknown) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error updating user:", error);
    return NextResponse.json({ error: "Failed to update user" }, { status: 500 });
  }
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const viewer = await requireRouteAccess(request, "DELETE");
    const { id } = await params;

    const existing = await prisma.user.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    if (existing.id === viewer.id) {
      return NextResponse.json({ error: "Cannot delete your own account" }, { status: 400 });
    }

    await prisma.user.delete({ where: { id } });
    const auditBranchId = existing.branchId || viewer.branchId;
    if (auditBranchId) {
      await logAudit({
        userId: viewer.id,
        branchId: auditBranchId,
        action: "DELETE",
        entity: "user",
        entityId: id,
        details: { email: existing.email, role: existing.role },
      });
    }
    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    if (isForeignKeyError(error)) {
      return NextResponse.json(
        { error: "Cannot delete this user while audit records still reference them." },
        { status: 409 }
      );
    }
    console.error("Error deleting user:", error);
    return NextResponse.json({ error: "Failed to delete user" }, { status: 500 });
  }
}
