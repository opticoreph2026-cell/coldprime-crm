// Field-level access for vendor cost prices (VendorMaterial.unitPrice = what
// Coldprime PAYS). Product.sellPrice (what Coldprime charges) is not restricted.
//
// Delegates to the central access policy layer in lib/access.ts and resolves
// effective capabilities (role + permission sets) from the live DB.
import { projectForCapabilities, type Capability } from "./access";
import { resolveViewer } from "./access-server";

export function canViewVendorCost(
  caps: ReadonlySet<Capability> | null | undefined
): boolean {
  return caps?.has("cost.view") ?? false;
}

export async function viewerCanSeeCost(): Promise<boolean> {
  const viewer = await resolveViewer();
  return canViewVendorCost(viewer?.capabilities);
}

/**
 * Server-side strip: remove unitPrice and restricted cost/margin fields so a
 * caller without cost.view never receives cost even if a route forgets to gate
 * it. Returns a deep copy.
 */
export function stripCost<T>(data: T): T {
  return projectForCapabilities(data, new Set<Capability>());
}
