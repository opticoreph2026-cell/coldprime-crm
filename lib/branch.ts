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

export class BranchError extends Error {
  readonly status: number;
  constructor(message: string, status = 409) {
    super(message);
    this.name = "BranchError";
    this.status = status;
  }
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
    throw new BranchError("No branch assigned — please select a branch first", 409);
  }

  return branchId;
}

/**
 * Resolve the target branchId for creating a child record under one or more
 * linked parent records (Company, Opportunity, Lead, Project, etc.).
 * - Non-HEAD_ADMIN users (and HEAD_ADMIN viewing a single branch) are pinned to
 *   their active/home branch and any mismatched parent throws 400.
 * - HEAD_ADMIN in "All Branches" mode inherits the branch from linked parent(s)
 *   so creating a child under a Manila Company succeeds even if the admin's home
 *   branch is Cebu, while still rejecting mixed-branch parent links.
 */
export async function resolveBranchForParents(
  viewer: { role: string; branchId: string | null; activeBranchId: string | null },
  parentBranchIds: Array<string | null | undefined>
): Promise<string> {
  const defined = [...new Set(parentBranchIds.filter((b): b is string => Boolean(b)))];
  if (defined.length > 1) {
    throw new BranchError("Linked parent records belong to different branches.", 400);
  }

  const isAllBranchesHeadAdmin = viewer.role === "HEAD_ADMIN" && !viewer.activeBranchId;
  if (!isAllBranchesHeadAdmin) {
    const pinned = effectiveBranchIdForUser(viewer);
    if (!pinned) {
      throw new BranchError("No branch assigned — please select a branch first", 409);
    }
    if (defined.length === 1 && defined[0] !== pinned) {
      throw new BranchError("Selected parent record belongs to another branch.", 400);
    }
    return pinned;
  }

  if (defined.length === 1) {
    return defined[0];
  }

  if (viewer.branchId) {
    return viewer.branchId;
  }

  throw new BranchError("Please select a branch before creating this record.", 409);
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
