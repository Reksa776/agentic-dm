"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { errorMessage, fetchJson } from "@/lib/api-client";
import { Icon } from "@/components/workspace/icons";

const DEMO_ACCOUNTS = [
  {
    label: "Admin Agency",
    email: "admin@agencylab.local",
    password: "Admin123!",
    hint: "Akses kedua klien",
  },
  {
    label: "Tim Nusa Kopi",
    email: "kopi@agencylab.local",
    password: "Kopi123!",
    hint: "Hanya Nusa Kopi",
  },
] as const;

type LoginResponse = {
  user: { id: string; email: string; name: string };
  clients: Array<{ id: string; slug: string; name: string; role: string }>;
};

function safeNext(value: string | null): string | null {
  if (!value) return null;
  if (!value.startsWith("/") || value.startsWith("//")) return null;
  return value;
}

export function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = safeNext(searchParams.get("next"));

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      const data = await fetchJson<LoginResponse>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });

      const firstClient = data.clients[0];
      const fallback = firstClient
        ? `/office?clientId=${encodeURIComponent(firstClient.id)}`
        : "/office";

      router.replace(nextPath ?? fallback);
      router.refresh();
    } catch (loginError) {
      setError(errorMessage(loginError));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="rounded-2xl border border-white/[0.07] bg-[#0d100e] p-6 shadow-2xl shadow-black/40">
      <h1 className="text-lg font-semibold tracking-tight text-zinc-50">
        Masuk ke workspace
      </h1>
      <p className="mt-1 text-[11px] leading-relaxed text-zinc-500">
        Gunakan akun tim kamu. Setiap akun hanya melihat klien yang diizinkan.
      </p>

      <form onSubmit={submit} className="mt-5 space-y-3">
        <label className="block">
          <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-500">
            Email
          </span>
          <input
            type="email"
            name="email"
            autoComplete="username"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="nama@agencylab.local"
            className="mt-1.5 w-full rounded-lg border border-white/[0.08] bg-black/30 px-3 py-2 text-[13px] text-zinc-100 outline-none transition placeholder:text-zinc-600 focus:border-lime-300/40"
          />
        </label>

        <label className="block">
          <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-500">
            Password
          </span>
          <input
            type="password"
            name="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="••••••••"
            className="mt-1.5 w-full rounded-lg border border-white/[0.08] bg-black/30 px-3 py-2 text-[13px] text-zinc-100 outline-none transition placeholder:text-zinc-600 focus:border-lime-300/40"
          />
        </label>

        {error && (
          <p className="flex items-start gap-2 rounded-lg border border-rose-400/20 bg-rose-400/[0.06] px-2.5 py-2 text-[11px] leading-relaxed text-rose-200">
            <Icon name="close" className="mt-0.5 h-3 w-3 shrink-0" />
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-lime-300 px-3 py-2 text-[13px] font-semibold text-[#0b0e0c] transition hover:bg-lime-200 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting ? (
            <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-[#0b0e0c]/30 border-t-[#0b0e0c]" />
          ) : (
            <Icon name="arrow" className="h-3.5 w-3.5" />
          )}
          {submitting ? "Memverifikasi…" : "Masuk"}
        </button>
      </form>

      <div className="mt-5 border-t border-white/[0.06] pt-4">
        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-600">
          Akun demo
        </p>
        <div className="mt-2 grid gap-2">
          {DEMO_ACCOUNTS.map((account) => (
            <button
              key={account.email}
              type="button"
              onClick={() => {
                setEmail(account.email);
                setPassword(account.password);
                setError(null);
              }}
              className="flex items-center gap-2 rounded-lg border border-white/[0.07] bg-white/[0.02] px-2.5 py-2 text-left transition hover:border-lime-300/30 hover:bg-lime-300/[0.04]"
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-white/[0.08] bg-black/30 font-mono text-[10px] text-zinc-400">
                {account.label.slice(0, 1)}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-[11px] font-medium text-zinc-200">
                  {account.label}
                </span>
                <span className="block truncate text-[10px] text-zinc-500">
                  {account.email} · {account.hint}
                </span>
              </span>
              <span className="ml-auto text-[9px] font-medium uppercase tracking-wide text-lime-300/80">
                Isi
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
