import { Suspense } from "react";
import { StudioWorkspace } from "@/components/studio/studio-workspace";

function StudioSkeleton() {
  return (
    <div className="space-y-4 p-4 sm:p-6">
      <div className="h-24 animate-pulse rounded-2xl border border-white/[0.05] bg-white/[0.025]" />
      <div className="h-56 animate-pulse rounded-2xl border border-white/[0.05] bg-white/[0.025]" />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="h-80 animate-pulse rounded-2xl border border-white/[0.05] bg-white/[0.025]" />
        <div className="h-80 animate-pulse rounded-2xl border border-white/[0.05] bg-white/[0.025]" />
      </div>
    </div>
  );
}

export default function StudioPage() {
  return (
    <Suspense fallback={<StudioSkeleton />}>
      <StudioWorkspace />
    </Suspense>
  );
}
