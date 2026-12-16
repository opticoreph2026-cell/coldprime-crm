import { requirePageCapability } from "@/lib/page-guard";

export default async function StatusesLayout({ children }: { children: React.ReactNode }) {
  await requirePageCapability("statuses.manage");
  return children;
}
