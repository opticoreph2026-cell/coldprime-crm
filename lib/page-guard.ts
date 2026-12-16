// Server page guards (defence in depth alongside route-level enforcement).
// Pages under app/(app) already require a session via the root layout; these
// helpers additionally hide capability-gated sections from direct URLs.
import { redirect } from "next/navigation";
import type { Capability } from "./access";
import { resolveViewer, type Viewer } from "./access-server";

/** Require the viewer to hold at least one of the given capabilities. */
export async function requirePageCapability(...caps: Capability[]): Promise<Viewer> {
  const viewer = await resolveViewer();
  if (!viewer) redirect("/login");
  if (!caps.some((cap) => viewer.capabilities.has(cap))) {
    redirect("/dashboard?denied=1");
  }
  return viewer;
}
