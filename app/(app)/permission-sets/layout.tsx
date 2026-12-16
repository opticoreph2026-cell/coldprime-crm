import { requirePageCapability } from "@/lib/page-guard";

export default async function PermissionSetsLayout({ children }: { children: React.ReactNode }) {
  await requirePageCapability("permission-sets.manage");
  return children;
}
