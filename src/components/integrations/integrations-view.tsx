"use client";

import { useCallback, useEffect, useState } from "react";
import { errorMessage, fetchJson } from "@/lib/api-client";
import { formatDateTime } from "@/lib/format";
import {
  normalizeClientDetail,
  type ClientDetail,
  type SocialAccount,
} from "@/lib/types";
import { useWorkspace } from "@/components/workspace/workspace-provider";
import { Icon } from "@/components/workspace/icons";

const PLATFORM_STYLES: Record<
  SocialAccount["platform"],
  { label: string; className: string }
> = {
  INSTAGRAM: {
    label: "Instagram",
    className: "border-fuchsia-400/20 bg-fuchsia-400/[0.06] text-fuchsia-200",
  },
  TIKTOK: {
    label: "TikTok",
    className: "border-cyan-400/20 bg-cyan-400/[0.06] text-cyan-200",
  },
  LINKEDIN: {
    label: "LinkedIn",
    className: "border-sky-400/20 bg-sky-400/[0.06] text-sky-200",
  },
};

export function IntegrationsView() {
  const { activeClient, loading: clientsLoading } = useWorkspace();
  const clientId = activeClient?.id ?? null;

  const [client, setClient] = useState<ClientDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!clientId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await fetchJson<{ client: unknown }>(
        `/api/clients/${encodeURIComponent(clientId)}`,
      );
      setClient(normalizeClientDetail(data.client));
    } catch (loadError) {
      setError(errorMessage(loadError));
    } finally {
      setLoading(false);
    }
  }, [clientId]);

  useEffect(() => {
    setClient(null);
    void load();
  }, [load]);

  if (clientsLoading || loading) {
    return (
      <div className="space-y-4 p-4 sm:p-6">
        <div className="h-20 animate-pulse rounded-2xl border border-white/[0.05] bg-white/[0.025]" />
        <div className="grid gap-3 lg:grid-cols-2">
          <div className="h-40 animate-pulse rounded-2xl border border-white/[0.05] bg-white/[0.025]" />
          <div className="h-40 animate-pulse rounded-2xl border border-white/[0.05] bg-white/[0.025]" />
        </div>
      </div>
    );
  }

  const accounts = client?.socialAccounts ?? [];

  return (
    <div className="min-w-0 px-4 pb-8 sm:px-6">
      <header className="py-5">
        <p className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-lime-300/80">
          Integrations
          <span className="h-px w-6 bg-lime-300/30" />
        </p>
        <h1 className="mt-1.5 text-xl font-semibold tracking-tight text-zinc-50 sm:text-2xl">
          Koneksi kanal dan status token.
        </h1>
        <p className="mt-1 text-xs text-zinc-500">
          {activeClient?.name ?? "Client"} · read-only pada Tahap 3 · token
          terenkripsi tidak pernah dikirim ke browser
        </p>
      </header>

      {error && (
        <div className="mb-3 flex items-center gap-3 rounded-xl border border-rose-400/20 bg-rose-400/[0.06] px-3 py-2.5 text-[11px] text-rose-200">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void load()}
            className="ml-auto inline-flex items-center gap-1 font-medium"
          >
            <Icon name="refresh" className="h-3 w-3" /> Coba lagi
          </button>
        </div>
      )}

      {accounts.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/[0.08] bg-[#0d100e] p-10 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-white/[0.08] bg-white/[0.03]">
            <Icon name="plug" className="h-5 w-5 text-zinc-500" />
          </span>
          <p className="mt-4 text-sm font-medium text-zinc-200">
            Belum ada akun terhubung
          </p>
          <p className="mx-auto mt-1.5 max-w-sm text-xs leading-relaxed text-zinc-500">
            Social account akan muncul di sini setelah koneksi kanal dibuat.
          </p>
        </div>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {accounts.map((account) => {
            const platform =
              PLATFORM_STYLES[account.platform] ?? PLATFORM_STYLES.INSTAGRAM;
            const expired =
              account.tokenExpiresAt !== null &&
              new Date(account.tokenExpiresAt).getTime() < Date.now();

            return (
              <article
                key={account.id}
                className="rounded-2xl border border-white/[0.07] bg-[#0d100e] p-4"
              >
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${platform.className}`}
                  >
                    {platform.label}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1.5 text-[10px] ${
                      account.isActive && !expired
                        ? "text-emerald-300/80"
                        : "text-rose-300/80"
                    }`}
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-current" />
                    {!account.isActive
                      ? "Nonaktif"
                      : expired
                        ? "Token kedaluwarsa"
                        : "Aktif"}
                  </span>
                  <span className="ml-auto font-mono text-[9px] text-zinc-600">
                    {account.id}
                  </span>
                </div>

                <p className="mt-3 text-sm font-medium text-zinc-100">
                  {account.accountName}
                </p>
                <p className="mt-0.5 truncate font-mono text-[10px] text-zinc-500">
                  {account.platformAccountId ?? "Platform ID belum tersedia"}
                </p>

                <dl className="mt-3 grid grid-cols-2 gap-2 border-t border-white/[0.06] pt-3 text-[10px]">
                  <div>
                    <dt className="text-zinc-600">Token expiry</dt>
                    <dd
                      className={`mt-0.5 ${expired ? "text-rose-300" : "text-zinc-400"}`}
                    >
                      {formatDateTime(account.tokenExpiresAt, "Tidak ada")}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-zinc-600">Terakhir sinkron</dt>
                    <dd className="mt-0.5 text-zinc-400">
                      {formatDateTime(account.lastSyncedAt, "Belum pernah")}
                    </dd>
                  </div>
                </dl>

                <div className="mt-3 flex items-center gap-1.5 rounded-lg border border-white/[0.05] bg-white/[0.015] px-2.5 py-2">
                  <svg
                    viewBox="0 0 24 24"
                    className="h-3 w-3 shrink-0 text-zinc-600"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    aria-hidden="true"
                  >
                    <rect x="4" y="10" width="16" height="10" rx="2" />
                    <path d="M8 10V7a4 4 0 0 1 8 0v3" />
                  </svg>
                  <p className="text-[9px] leading-relaxed text-zinc-600">
                    Access token disimpan terenkripsi (AES-256-GCM) dan tidak
                    pernah diekspos oleh API.
                  </p>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="rounded-2xl border border-white/[0.07] bg-[#0d100e] p-4">
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-500">
            WhatsApp Preview
          </p>
          <p className="mt-2 text-[11px] leading-relaxed text-zinc-400">
            Pengiriman preview ke WA akan diimplementasikan pada Tahap 4. Belum
            ada pesan yang dikirim dari aplikasi ini.
          </p>
          <span className="mt-3 inline-flex rounded-full border border-white/[0.08] px-2 py-0.5 text-[9px] text-zinc-500">
            Belum tersedia
          </span>
        </div>
        <div className="rounded-2xl border border-white/[0.07] bg-[#0d100e] p-4">
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-500">
            Auto-schedule
          </p>
          <p className="mt-2 text-[11px] leading-relaxed text-zinc-400">
            Penjadwalan otomatis dan publisher akan dibangun pada Tahap 4.
            Jadwal saat ini hanya tersimpan sebagai data campaign.
          </p>
          <span className="mt-3 inline-flex rounded-full border border-white/[0.08] px-2 py-0.5 text-[9px] text-zinc-500">
            Belum tersedia
          </span>
        </div>
      </div>
    </div>
  );
}
