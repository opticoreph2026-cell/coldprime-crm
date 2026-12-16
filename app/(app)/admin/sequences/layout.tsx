import { requirePageCapability } from "@/lib/page-guard";

export default async function SequencesLayout({ children }: { children: React.ReactNode }) {
  await requirePageCapability("sequence.configure");
  return children;
}
