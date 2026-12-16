import { requirePageCapability } from "@/lib/page-guard";

export default async function EmailTemplatesLayout({ children }: { children: React.ReactNode }) {
  await requirePageCapability("emails.manage");
  return children;
}
