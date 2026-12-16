import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getBranchFilter } from "@/lib/branch";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";
import bcrypt from "bcryptjs";
import { logAudit } from "@/lib/audit";
import { parseOr400, readJson } from "@/lib/validations";
import { userCreateSchema } from "@/lib/validations/user";

const VALID_ROLES = ["HEAD_ADMIN", "BRANCH_ADMIN", "STAFF"] as const;
type UserRole = (typeof VALID_ROLES)[number];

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

export async function GET(request: Request) {
  try {
    const viewer = await requireRouteAccess(request, "GET");

    // Consistent with getBranchFilter(): a HEAD_ADMIN with an active branch
    // selected sees only that branch (all branches when none is selected);
    // everyone else is always pinned to their own branch.
    const branchFilter = await getBranchFilter();
    const where: { branchId?: string | null } = { ...branchFilter };
    if (viewer.role !== "HEAD_ADMIN") {
      where.branchId = viewer.branchId;
    }

    const users = await prisma.user.findMany({
      where,
      include: {
        branch: { select: { id: true, name: true, slug: true } },
        permissionSets: {
          include: { set: { select: { id: true, name: true } } },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    const safe = users.map((u) => ({
      id: u.id,
      email: u.email,
      name: u.name,
      role: u.role,
      isActive: u.isActive,
      branch: u.branch,
      permissionSets: u.permissionSets.map((row) => row.set),
      createdAt: u.createdAt,
    }));

    return NextResponse.json({ data: safe });
  } catch (error: unknown) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error fetching users:", error);
    return NextResponse.json({ error: "Failed to fetch users" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const viewer = await requireRouteAccess(request, "POST");
    const parsed = parseOr400(userCreateSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const { email, name, password, role, branchId, permissionSetIds } = parsed.data;

    if (permissionSetIds !== undefined && !viewer.capabilities.has("permission-sets.manage")) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    if (permissionSetIds) {
      const problem = await validatePermissionSetIds(permissionSetIds);
      if (problem) return NextResponse.json({ error: problem }, { status: 400 });
    }

    const userRole = viewer.role === "HEAD_ADMIN" && VALID_ROLES.includes((role || "STAFF") as UserRole)
      ? (role as UserRole)
      : "STAFF";
    const userBranchId = viewer.role === "HEAD_ADMIN"
      ? (branchId || viewer.branchId)
      : viewer.branchId;

    if (!userBranchId) {
      return NextResponse.json({ error: "Branch is required" }, { status: 400 });
    }

    const existing = await prisma.user.findUnique({ where: { email: email.trim() } });
    if (existing) {
      return NextResponse.json({ error: "Email already exists" }, { status: 409 });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const setIds = [...new Set(permissionSetIds || [])];

    const user = await prisma.user.create({
      data: {
        email: email.trim(),
        name: name.trim(),
        password: passwordHash,
        role: userRole,
        branchId: userBranchId,
        ...(setIds.length > 0 && {
          permissionSets: {
            create: setIds.map((setId) => ({ set: { connect: { id: setId } } })),
          },
        }),
      },
      include: {
        branch: { select: { id: true, name: true, slug: true } },
        permissionSets: { include: { set: { select: { id: true, name: true } } } },
      },
    });

    await logAudit({
      userId: viewer.id,
      branchId: userBranchId,
      action: "CREATE",
      entity: "user",
      entityId: user.id,
      details: {
        email: user.email,
        role: user.role,
        permissionSets: user.permissionSets.map((row) => row.set.name),
      },
    });

    return NextResponse.json({
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      branch: user.branch,
      permissionSets: user.permissionSets.map((row) => row.set),
      createdAt: user.createdAt,
    }, { status: 201 });
  } catch (error: unknown) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error creating user:", error);
    return NextResponse.json({ error: "Failed to create user" }, { status: 500 });
  }
}
