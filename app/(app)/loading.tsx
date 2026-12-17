import { LoadingState } from "@/components/ui";

export default function AppLoading() {
  return (
    <div className="flex h-full items-center justify-center bg-shell">
      <LoadingState message="Loading workspace..." />
    </div>
  );
}
