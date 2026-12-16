// Server-side identity + effective-capability resolution (Phase 1a).
//
// The base UserRole profile is unioned with every active permission set at
// request time. Nothing here trusts the JWT for authorization: a role change,
// deactivation, set assignment, or revocation applies on the next request.
import { auth } from "./auth";
import { prisma } from "./prisma";
import {
  capabilitySet,
  isKnownRole,
  routeAccessFor,
  type Capability,
  type Role,
} from "./access";

export class AccessError extends Error {
  readonly status: 401 | 403;

  constructor(message: "Unauthorized" | "Forbidden", status: 401 | 403) {
    super(message);
    this.name = "AccessError";
    this.status = status;
  }
}

export interface Viewer {
  id: string;
  name: string;
  email: string;
  role: Role;
  branchId: string | null;
  activeBranchId: string | null;
  capabilities: ReadonlySet<Capability>;
  permissionSets: { id: string; name: string }[];
}

/**
 * Resolve the live viewer. Returns null when there is no session, the user row
 * is missing/inactive, or the stored role is not a known base profile.
 */
export async function resolveViewer(): Promise<Viewer | null> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return null;

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      branchId: true,
      activeBranchId: true,
      isActive: true,
      permissionSets: {
        where: { set: { isActive: true } },
        select: {
          set: {
            select: {
              id: true,
              name: true,
              capabilities: { select: { capability: true } },
            },
          },
        },
      },
    },
  });

  if (!user || !user.isActive || !isKnownRole(user.role)) return null;

  const granted = user.permissionSets.flatMap((row) =>
    row.set.capabilities.map((entry) => entry.capability)
  );

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    branchId: user.branchId,
    activeBranchId: user.activeBranchId,
    capabilities: capabilitySet(user.role, granted),
    permissionSets: user.permissionSets.map((row) => ({
      id: row.set.id,
      name: row.set.name,
    })),
  };
}

export async function requireViewer(): Promise<Viewer> {
  const viewer = await resolveViewer();
  if (!viewer) throw new AccessError("Unauthorized", 401);
  return viewer;
}

export async function requireCapability(cap: Capability): Promise<Viewer> {
  const viewer = await requireViewer();
  if (!viewer.capabilities.has(cap)) {
    throw new AccessError("Forbidden", 403);
  }
  return viewer;
}

/** Convenience for pure call sites that already hold a viewer. */
export function viewerHas(viewer: Viewer, cap: Capability): boolean {
  return viewer.capabilities.has(cap);
}

/**
 * Enforce the policy declared in ROUTE_ACCESS_MATRIX for this request. Fails
 * closed when a route is missing from the matrix so drift cannot ship silently.
 */
export async function requireRouteAccess(request: Request, method: string): Promise<Viewer> {
  const pathname = new URL(request.url).pathname;
  const access = routeAccessFor(pathname, method);
  if (!access) {
    throw new Error(`No route access policy for ${method.toUpperCase()} ${pathname}`);
  }
  if (access === "cron") {
    throw new Error(`Cron route ${pathname} must validate its own secret`);
  }
  if (access === "authenticated") {
    return requireViewer();
  }
  return requireCapability(access);
}
