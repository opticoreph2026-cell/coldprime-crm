import { requirePageCapability } from "@/lib/page-guard";

export default async function UsersLayout({ children }: { children: React.ReactNode }) {
  await requirePageCapability("users.manage");
  return children;
}
