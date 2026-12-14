import { Suspense } from "react";
import { LoginForm } from "@/components/auth/login-form";
import { Icon } from "@/components/workspace/icons";

function LoginFallback() {
  return (
    <div className="w-full max-w-sm rounded-2xl border border-white/[0.07] bg-[#0d100e] p-6">
      <div className="h-6 w-28 animate-pulse rounded bg-white/[0.06]" />
      <div className="mt-6 h-10 animate-pulse rounded-lg bg-white/[0.04]" />
      <div className="mt-3 h-10 animate-pulse rounded-lg bg-white/[0.04]" />
      <div className="mt-4 h-10 animate-pulse rounded-lg bg-lime-300/10" />
    </div>
  );
}

export default function LoginPage() {
  return (
    <main className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-[#080a09] px-4 py-10">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-40 left-1/2 h-[420px] w-[720px] -translate-x-1/2 rounded-full bg-lime-300/[0.06] blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-0 right-0 h-[280px] w-[280px] rounded-full bg-emerald-400/[0.05] blur-3xl"
      />

      <div className="relative w-full max-w-sm">
        <div className="mb-6 flex items-center gap-2.5">
          <span className="relative flex h-10 w-10 items-center justify-center rounded-xl bg-lime-300 text-[#0b0e0c]">
            <Icon name="spark" className="h-5 w-5" />
            <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full border-2 border-[#080a09] bg-emerald-400" />
          </span>
          <span className="leading-tight">
            <span className="block text-[14px] font-semibold tracking-tight text-zinc-100">
              AI Marketing Lab
            </span>
            <span className="block text-[9px] font-medium uppercase tracking-[0.2em] text-zinc-500">
              Autonomous Studio
            </span>
          </span>
        </div>

        <Suspense fallback={<LoginFallback />}>
          <LoginForm />
        </Suspense>

        <p className="mt-5 text-center text-[10px] leading-relaxed text-zinc-600">
          Akses tenant diverifikasi lewat keanggotaan klien. Data klien lain
          tidak akan pernah muncul di akun ini.
        </p>
      </div>
    </main>
  );
}
