import { Suspense } from "react";
import { VirtualOfficeFloor } from "@/components/office/virtual-office-floor";

function OfficeSkeleton() {
  return (
    <div className="space-y-4 p-4 sm:p-6">
      <div className="h-20 animate-pulse rounded-2xl border border-white/[0.05] bg-white/[0.025]" />
      <div className="grid gap-3 xl:grid-cols-2">
        <div className="h-64 animate-pulse rounded-2xl border border-white/[0.05] bg-white/[0.025]" />
        <div className="h-64 animate-pulse rounded-2xl border border-white/[0.05] bg-white/[0.025]" />
      </div>
      <div className="h-72 animate-pulse rounded-2xl border border-white/[0.05] bg-white/[0.025]" />
    </div>
  );
}

export default function OfficePage() {
  return (
    <Suspense fallback={<OfficeSkeleton />}>
      <VirtualOfficeFloor />
    </Suspense>
  );
}
