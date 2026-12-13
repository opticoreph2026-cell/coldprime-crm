import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getBranchFilter, requireRole } from "@/lib/branch";
import bcrypt from "bcryptjs";
import { logAudit } from "@/lib/audit";
import { parseOr400, readJson } from "@/lib/validations";
import { userCreateSchema } from "@/lib/validations/user";

const VALID_ROLES = ["HEAD_ADMIN", "BRANCH_ADMIN", "STAFF"] as const;
type UserRole = (typeof VALID_ROLES)[number];

export async function GET() {
  try {
    let session;
    try { session = await requireRole(["HEAD_ADMIN", "BRANCH_ADMIN"]); } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : "";
      if (msg === "Unauthorized") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      if (msg === "Forbidden") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      throw error;
    }

    // Consistent with getBranchFilter(): a HEAD_ADMIN with an active branch
    // selected sees only that branch (all branches when none is selected);
    // a BRANCH_ADMIN is always pinned to their own branch.
    const branchFilter = await getBranchFilter();
    const where: { branchId?: string | null } = { ...branchFilter };
    if (session.user.role === "BRANCH_ADMIN") {
      where.branchId = session.user.branchId;
    }

    const users = await prisma.user.findMany({
      where,
      include: { branch: { select: { id: true, name: true, slug: true } } },
      orderBy: { createdAt: "desc" },
    });

    const safe = users.map((u) => ({
      id: u.id,
      email: u.email,
      name: u.name,
      role: u.role,
      isActive: u.isActive,
      branch: u.branch,
      createdAt: u.createdAt,
    }));

    return NextResponse.json({ data: safe });
  } catch (error: unknown) {
    console.error("Error fetching users:", error);
    return NextResponse.json({ error: "Failed to fetch users" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    let session;
    try { session = await requireRole(["HEAD_ADMIN", "BRANCH_ADMIN"]); } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : "";
      if (msg === "Unauthorized") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      if (msg === "Forbidden") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      throw error;
    }
    const parsed = parseOr400(userCreateSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const { email, name, password, role, branchId } = parsed.data;

    const userRole = session.user.role === "HEAD_ADMIN" && VALID_ROLES.includes((role || "STAFF") as UserRole)
      ? (role as UserRole)
      : "STAFF";
    const userBranchId = session.user.role === "HEAD_ADMIN"
      ? (branchId || session.user.branchId)
      : session.user.branchId;

    if (!userBranchId) {
      return NextResponse.json({ error: "Branch is required" }, { status: 400 });
    }

    const existing = await prisma.user.findUnique({ where: { email: email.trim() } });
    if (existing) {
      return NextResponse.json({ error: "Email already exists" }, { status: 409 });
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const user = await prisma.user.create({
      data: {
        email: email.trim(),
        name: name.trim(),
        password: passwordHash,
        role: userRole,
        branchId: userBranchId,
      },
      include: { branch: { select: { id: true, name: true, slug: true } } },
    });

    await logAudit({
      userId: session.user.id as string,
      branchId: userBranchId,
      action: "CREATE",
      entity: "user",
      entityId: user.id,
      details: { email: user.email, role: user.role },
    });

    return NextResponse.json({
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      branch: user.branch,
      createdAt: user.createdAt,
    }, { status: 201 });
  } catch (error: unknown) {
    console.error("Error creating user:", error);
    return NextResponse.json({ error: "Failed to create user" }, { status: 500 });
  }
}
