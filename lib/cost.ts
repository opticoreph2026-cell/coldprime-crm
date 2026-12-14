// Field-level access for vendor cost prices (VendorMaterial.unitPrice = what
// Coldprime PAYS). Product.sellPrice (what Coldprime charges) is not restricted.
//
// Delegates to the central access policy layer in lib/access.ts.
import { auth } from "./auth";
import { prisma } from "./prisma";
import { hasCapability, projectForRole } from "./access";

export function canViewVendorCost(role: string | null | undefined): boolean {
  return hasCapability(role, "cost.view");
}

/** Live role from the DB (the JWT role can be stale after an admin change). */
export async function getViewerRole(): Promise<string | null> {
  const session = await auth();
  if (!session?.user?.id) return null;
  const user = await prisma.user.findUnique({
    where: { id: session.user.id as string },
    select: { role: true },
  });
  return user?.role ?? null;
}

export async function viewerCanSeeCost(): Promise<boolean> {
  return canViewVendorCost(await getViewerRole());
}

/**
 * Server-side strip: remove unitPrice and restricted cost/margin fields so
 * STAFF never receive cost even if a route forgets to gate it. Returns a deep copy.
 */
export function stripCost<T>(data: T): T {
  return projectForRole(data, "STAFF");
}
