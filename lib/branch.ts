import { auth } from "./auth";
import { prisma } from "./prisma";
import { effectiveBranchIdForUser } from "./branch-scope";

export async function getBranchFilter(): Promise<{ branchId?: string }> {
  const session = await auth();
  if (!session?.user) {
    throw new Error("Unauthorized");
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id as string },
    select: { activeBranchId: true, branchId: true, role: true },
  });

  if (!user) throw new Error("Unauthorized");

  // HEAD_ADMIN can see all branches if no activeBranchId selected
  if (user.role === "HEAD_ADMIN" && !user.activeBranchId) {
    return {};
  }

  const branchId = effectiveBranchIdForUser(user);
  if (!branchId) throw new Error("No branch assigned");

  return { branchId };
}

// Branch-scoped configuration (status dropdowns, etc.) always resolves to one
// branch. For HEAD_ADMIN in All Branches mode that is the home branch — the
// same branch new records are written to — never a merged set of rows from
// every branch (which would duplicate values like Active/Inactive).
export async function requireBranchId(): Promise<string> {
  const session = await auth();
  if (!session?.user) {
    throw new Error("Unauthorized");
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id as string },
    select: { activeBranchId: true, branchId: true, role: true },
  });

  if (!user) throw new Error("Unauthorized");

  const branchId = effectiveBranchIdForUser(user);
  if (!branchId) {
    throw new Error("No branch assigned — please select a branch first");
  }

  return branchId;
}

export async function requireAuth() {
  const session = await auth();
  if (!session?.user) {
    throw new Error("Unauthorized");
  }
  // Re-validate against DB: deactivated/deleted users lose access immediately
  const user = await prisma.user.findUnique({
    where: { id: session.user.id as string },
    select: { isActive: true },
  });
  if (!user || !user.isActive) {
    throw new Error("Unauthorized");
  }
  return session;
}

export async function requireRole(roles: string[]) {
  const session = await requireAuth();
  // Use the live DB role, not the JWT-cached one
  const user = await prisma.user.findUnique({
    where: { id: session.user.id as string },
    select: { role: true },
  });
  if (!user || !roles.includes(user.role)) {
    throw new Error("Forbidden");
  }
  session.user.role = user.role;
  return session;
}
