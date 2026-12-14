"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { errorMessage, fetchJson } from "@/lib/api-client";
import { formatDateTime } from "@/lib/format";
import { normalizeClientDetail, type ClientDetail } from "@/lib/types";
import { useWorkspace } from "@/components/workspace/workspace-provider";
import { Icon } from "@/components/workspace/icons";

type SyncResponse = {
  scanned?: number;
  extracted?: number;
  duplicates?: number;
  belowThreshold?: number;
  failed?: number;
  simulated?: number;
  message?: string;
};

type Notice = { tone: "success" | "error"; text: string };

export function WinningVault() {
  const { activeClient, loading: clientsLoading, hrefWithClient } =
    useWorkspace();
  const clientId = activeClient?.id ?? null;

  const [client, setClient] = useState<ClientDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);

  const [syncing, setSyncing] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [summary, setSummary] = useState("");
  const [highlight, setHighlight] = useState("");
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const load = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!clientId) {
        setClient(null);
        setLoading(false);
        return;
      }
      if (!options?.silent) setLoading(true);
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
    },
    [clientId],
  );

  useEffect(() => {
    let active = true;
    // Defer to a microtask so the initial fetch never sets state synchronously
    // inside the effect body.
    const run = async () => {
      await Promise.resolve();
      if (active) await load();
    };
    void run();
    return () => {
      active = false;
    };
  }, [load]);

  const runSync = async () => {
    if (!clientId) return;
    setSyncing(true);
    setNotice(null);
    try {
      const data = await fetchJson<SyncResponse>(
        `/api/analytics/sync?clientId=${encodeURIComponent(clientId)}`,
        {
          method: "POST",
          body: JSON.stringify({ forceAllPublished: true }),
        },
      );
      await load({ silent: true });
      setNotice({
        tone: "success",
        text:
          data.message ??
          `Sync selesai: ${data.extracted ?? 0} pola baru dari ${data.scanned ?? 0} campaign.`,
      });
    } catch (syncError) {
      setNotice({ tone: "error", text: errorMessage(syncError) });
    } finally {
      setSyncing(false);
    }
  };

  const addPattern = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!clientId) return;
    setSaving(true);
    setNotice(null);
    try {
      await fetchJson(
        `/api/winning-patterns?clientId=${encodeURIComponent(clientId)}`,
        {
          method: "POST",
          body: JSON.stringify({
            patternSummary: summary.trim(),
            metricHighlight: highlight.trim(),
          }),
        },
      );
      setSummary("");
      setHighlight("");
      setFormOpen(false);
      await load({ silent: true });
      setNotice({ tone: "success", text: "Pola manual ditambahkan ke vault." });
    } catch (saveError) {
      setNotice({ tone: "error", text: errorMessage(saveError) });
    } finally {
      setSaving(false);
    }
  };

  const removePattern = async (patternId: string) => {
    if (!clientId) return;
    if (!window.confirm("Hapus pola ini dari Winning Vault?")) return;
    setDeletingId(patternId);
    setNotice(null);
    try {
      await fetchJson(
        `/api/winning-patterns/${encodeURIComponent(patternId)}?clientId=${encodeURIComponent(clientId)}`,
        { method: "DELETE" },
      );
      await load({ silent: true });
      setNotice({ tone: "success", text: "Pola dihapus dari vault." });
    } catch (deleteError) {
      setNotice({ tone: "error", text: errorMessage(deleteError) });
    } finally {
      setDeletingId(null);
    }
  };

  if (clientsLoading || loading) {
    return (
      <div className="space-y-4 p-4 sm:p-6">
        <div className="h-20 animate-pulse rounded-2xl border border-white/[0.05] bg-white/[0.025]" />
        <div className="grid gap-3 lg:grid-cols-2">
          <div className="h-44 animate-pulse rounded-2xl border border-white/[0.05] bg-white/[0.025]" />
          <div className="h-44 animate-pulse rounded-2xl border border-white/[0.05] bg-white/[0.025]" />
        </div>
      </div>
    );
  }

  return (
    <div className="min-w-0 px-4 pb-8 sm:px-6">
      <header className="flex flex-wrap items-end justify-between gap-3 py-5">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-lime-300/80">
            Winning Vault
            <span className="h-px w-6 bg-lime-300/30" />
          </p>
          <h1 className="mt-1.5 text-xl font-semibold tracking-tight text-zinc-50 sm:text-2xl">
            Pola yang sudah terbukti bekerja.
          </h1>
          <p className="mt-1 text-xs text-zinc-500">
            {activeClient?.name ?? "Client"} · memori jangka panjang untuk brief
            berikutnya · {client?.winningPatterns.length ?? 0} pola tersimpan
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void runSync()}
            disabled={syncing || !clientId}
            className="inline-flex items-center gap-1.5 rounded-lg border border-lime-300/30 bg-lime-300/[0.08] px-2.5 py-1.5 text-[11px] font-medium text-lime-200 transition hover:bg-lime-300/[0.14] disabled:cursor-not-allowed disabled:opacity-50"
            title="Tarik metrik Instagram lalu ekstrak pola untuk semua campaign PUBLISHED klien ini"
          >
            {syncing ? (
              <span className="h-3 w-3 animate-spin rounded-full border border-lime-200/30 border-t-lime-200" />
            ) : (
              <Icon name="refresh" className="h-3 w-3" />
            )}
            {syncing ? "Menyinkronkan…" : "Sync Metrik & Ekstrak Pola"}
          </button>
          <button
            type="button"
            onClick={() => setFormOpen((open) => !open)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-1.5 text-[11px] font-medium text-zinc-300 transition hover:border-white/[0.16] hover:text-zinc-100"
          >
            <Icon name={formOpen ? "close" : "spark"} className="h-3 w-3" />
            {formOpen ? "Tutup form" : "Tambah pola"}
          </button>
        </div>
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

      {notice && (
        <div
          className={`mb-3 flex items-center gap-2 rounded-xl border px-3 py-2.5 text-[11px] ${
            notice.tone === "success"
              ? "border-lime-300/20 bg-lime-300/[0.06] text-lime-200"
              : "border-rose-400/20 bg-rose-400/[0.06] text-rose-200"
          }`}
        >
          <Icon
            name={notice.tone === "success" ? "check" : "close"}
            className="h-3 w-3 shrink-0"
          />
          <span>{notice.text}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="ml-auto text-[10px] opacity-60 transition hover:opacity-100"
            aria-label="Tutup notifikasi"
          >
            <Icon name="close" className="h-3 w-3" />
          </button>
        </div>
      )}

      {formOpen && (
        <form
          onSubmit={addPattern}
          className="mb-3 rounded-2xl border border-white/[0.07] bg-[#0d100e] p-4"
        >
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-500">
            Kurasi manual
          </p>
          <div className="mt-2 grid gap-2 lg:grid-cols-[1fr_220px]">
            <textarea
              value={summary}
              onChange={(event) => setSummary(event.target.value)}
              required
              minLength={10}
              maxLength={2_000}
              rows={3}
              placeholder="Contoh: Carousel listicle dengan hook angka dan CTA simpan postingan lebih efektif untuk audiens kopi rumahan."
              className="w-full resize-y rounded-lg border border-white/[0.08] bg-black/30 px-2.5 py-2 text-[12px] leading-relaxed text-zinc-200 outline-none placeholder:text-zinc-600 focus:border-lime-300/40"
            />
            <input
              value={highlight}
              onChange={(event) => setHighlight(event.target.value)}
              required
              minLength={2}
              maxLength={120}
              placeholder="ER 5.2% · save 3.1%"
              className="w-full self-start rounded-lg border border-white/[0.08] bg-black/30 px-2.5 py-2 text-[12px] text-zinc-200 outline-none placeholder:text-zinc-600 focus:border-lime-300/40"
            />
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-lg border border-lime-300/25 bg-lime-300/[0.08] px-2.5 py-1.5 text-[11px] font-medium text-lime-200 transition hover:bg-lime-300/[0.14] disabled:opacity-50"
            >
              <Icon name="check" className="h-3 w-3" />
              {saving ? "Menyimpan…" : "Simpan pola"}
            </button>
            <span className="text-[10px] text-zinc-600">
              Pola manual tidak terhubung ke campaign sumber.
            </span>
          </div>
        </form>
      )}

      {client && client.winningPatterns.length === 0 && (
        <div className="rounded-2xl border border-dashed border-white/[0.08] bg-[#0d100e] p-10 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-white/[0.08] bg-white/[0.03]">
            <Icon name="trophy" className="h-5 w-5 text-zinc-500" />
          </span>
          <p className="mt-4 text-sm font-medium text-zinc-200">
            Belum ada winning pattern
          </p>
          <p className="mx-auto mt-1.5 max-w-sm text-xs leading-relaxed text-zinc-500">
            Klik <span className="text-zinc-300">Sync Metrik &amp; Ekstrak Pola</span>{" "}
            untuk menilai campaign PUBLISHED, atau tambahkan insight manual.
          </p>
        </div>
      )}

      <div className="grid gap-3 lg:grid-cols-2">
        {client?.winningPatterns.map((pattern, index) => (
          <article
            key={pattern.id}
            className="group rounded-2xl border border-white/[0.07] bg-[#0d100e] p-4 transition hover:border-white/[0.12]"
          >
            <div className="flex items-center gap-2">
              <span className="font-mono text-[10px] text-zinc-600">
                WP-{String(index + 1).padStart(2, "0")}
              </span>
              <span className="rounded-full border border-lime-300/20 bg-lime-300/[0.06] px-2 py-0.5 text-[9px] font-medium text-lime-200">
                {pattern.metricHighlight}
              </span>
              <span className="ml-auto font-mono text-[9px] text-zinc-600">
                {formatDateTime(pattern.createdAt)}
              </span>
            </div>
            <p className="mt-3 text-[12px] leading-relaxed text-zinc-300">
              {pattern.patternSummary}
            </p>
            <div className="mt-3 flex items-center gap-2 border-t border-white/[0.06] pt-2.5">
              {pattern.sourceCampaignId ? (
                <Link
                  href={hrefWithClient("/studio", {
                    campaignId: pattern.sourceCampaignId,
                  })}
                  className="inline-flex items-center gap-1.5 text-[10px] font-medium text-zinc-400 transition hover:text-lime-200"
                >
                  <Icon name="studio" className="h-3 w-3" />
                  Buka campaign sumber
                  <Icon name="arrow" className="h-3 w-3" />
                </Link>
              ) : (
                <span className="text-[10px] text-zinc-600">
                  Insight manual tanpa campaign sumber
                </span>
              )}
              <button
                type="button"
                onClick={() => void removePattern(pattern.id)}
                disabled={deletingId === pattern.id}
                className="ml-auto inline-flex items-center gap-1 rounded-md border border-white/[0.07] px-1.5 py-1 text-[9px] text-zinc-500 transition hover:border-rose-400/30 hover:text-rose-300 disabled:opacity-50"
              >
                <Icon name="close" className="h-2.5 w-2.5" />
                {deletingId === pattern.id ? "Menghapus…" : "Hapus"}
              </button>
            </div>
          </article>
        ))}
      </div>

      <p className="mt-4 rounded-xl border border-white/[0.05] bg-white/[0.015] px-3 py-2.5 text-[10px] leading-relaxed text-zinc-500">
        Metrik diambil dari Instagram Insights saat{" "}
        <span className="font-mono text-zinc-400">
          INSTAGRAM_INSIGHTS_ENABLED=true
        </span>{" "}
        dan token live tersedia; jika tidak, adapter mensimulasikan metrik
        deterministik dari karakteristik slide/caption dan menandainya di{" "}
        <span className="font-mono text-zinc-400">agentLogs</span>. Ambang
        ekstraksi: ER ≥ 4.0% atau save rate ≥ 3.0%. Tombol Sync memproses semua
        campaign PUBLISHED klien ini (termasuk yang belum berumur 72 jam).
      </p>
    </div>
  );
}
