import { Suspense } from "react";
import { AppShell } from "@/components/workspace/app-shell";
import { WorkspaceProvider } from "@/components/workspace/workspace-provider";
import { Icon } from "@/components/workspace/icons";

function WorkspaceFallback() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-[#080a09]">
      <div className="flex items-center gap-3 text-sm text-zinc-500">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-lime-300 text-[#0b0e0c]">
          <Icon name="spark" className="h-4 w-4" />
        </span>
        Menyiapkan workspace…
      </div>
    </div>
  );
}

export default function WorkspaceLayout({
  children,
}: LayoutProps<"/">) {
  return (
    <Suspense fallback={<WorkspaceFallback />}>
      <WorkspaceProvider>
        <AppShell>{children}</AppShell>
      </WorkspaceProvider>
    </Suspense>
  );
}
