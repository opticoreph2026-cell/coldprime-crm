import { LoadingState } from "@/components/ui";

export default function GlobalLoading() {
  return (
    <div className="flex min-h-[50vh] items-center justify-center">
      <LoadingState message="Loading..." />
    </div>
  );
}
