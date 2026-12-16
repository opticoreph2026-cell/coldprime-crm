import { redirect } from "next/navigation";
import { AppShell } from "@/components/shell/app-shell";
import { resolveViewer } from "@/lib/access-server";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const viewer = await resolveViewer();
  if (!viewer) redirect("/login");

  return (
    <AppShell
      capabilities={[...viewer.capabilities]}
      permissionSets={viewer.permissionSets}
    >
      {children}
    </AppShell>
  );
}
