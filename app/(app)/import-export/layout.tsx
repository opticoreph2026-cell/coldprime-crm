import { requirePageCapability } from "@/lib/page-guard";

export default async function ImportExportLayout({ children }: { children: React.ReactNode }) {
  await requirePageCapability("import.run", "export.run");
  return children;
}
