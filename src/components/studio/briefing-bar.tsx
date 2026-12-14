"use client";

import { useState } from "react";
import { errorMessage, fetchJson } from "@/lib/api-client";
import {
  FORMAT_LABELS,
  FORMAT_OPTIONS,
  formatRelative,
  fromDateTimeLocal,
} from "@/lib/format";
import type {
  CampaignFormat,
  CampaignSummary,
  ClientSummary,
} from "@/lib/types";
import { StatusBadge } from "@/components/ui/status-badge";
import { Icon } from "@/components/workspace/icons";

type BriefingBarProps = {
  client: ClientSummary;
  campaigns: CampaignSummary[];
  selectedCampaignId: string | null;
  listLoading: boolean;
  onSelectCampaign: (campaignId: string) => void;
  onCreated: (campaignId: string, message: string) => void;
  onNotice: (message: string, tone: "success" | "error" | "info") => void;
};

export function BriefingBar({
  client,
  campaigns,
  selectedCampaignId,
  listLoading,
  onSelectCampaign,
  onCreated,
  onNotice,
}: BriefingBarProps) {
  const [briefPrompt, setBriefPrompt] = useState("");
  const [format, setFormat] = useState<CampaignFormat>("IG_CAROUSEL");
  const [scheduledAt, setScheduledAt] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const briefTooShort = briefPrompt.trim().length < 10;

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (briefTooShort) {
      setError("Brief minimal 10 karakter agar agen punya konteks.");
      return;
    }

    setPending(true);
    setError(null);

    try {
      const data = await fetchJson<{
        campaign: { id: string };
        message?: string;
      }>("/api/campaigns", {
        method: "POST",
        body: JSON.stringify({
          clientId: client.id,
          briefPrompt: briefPrompt.trim(),
          format,
          ...(scheduledAt
            ? { scheduledAt: fromDateTimeLocal(scheduledAt) }
            : {}),
        }),
      });

      setBriefPrompt("");
      setScheduledAt("");
      onCreated(
        data.campaign.id,
        data.message ?? "Campaign dibuat dan pipeline mulai berjalan.",
      );
    } catch (createError) {
      const message = errorMessage(createError);
      setError(message);
      onNotice(message, "error");
    } finally {
      setPending(false);
    }
  };

  return (
    <section className="rounded-2xl border border-white/[0.07] bg-[#0d100e]">
      <div className="grid gap-0 lg:grid-cols-[minmax(0,1fr)_360px]">
        <form onSubmit={handleSubmit} className="min-w-0 p-4 sm:p-5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex h-6 items-center gap-1.5 rounded-full border border-lime-300/20 bg-lime-300/[0.07] px-2.5 text-[10px] font-medium uppercase tracking-[0.14em] text-lime-200">
              <Icon name="spark" className="h-3 w-3" />
              Briefing
            </span>
            <span className="text-[11px] text-zinc-500">
              Researcher → Copywriter → Critic → Visual
            </span>
          </div>

          <label htmlFor="briefPrompt" className="sr-only">
            Brief campaign
          </label>
          <textarea
            id="briefPrompt"
            value={briefPrompt}
            onChange={(event) => {
              setBriefPrompt(event.target.value);
              if (error) setError(null);
            }}
            rows={3}
            maxLength={4_000}
            disabled={pending}
            placeholder="Contoh: Buat carousel edukasi untuk produk unggulan — tonjolkan proses dan pengalaman rasa, bukan diskon."
            className="mt-3 w-full resize-none rounded-xl border border-white/[0.08] bg-[#090b0a] px-3.5 py-3 text-sm leading-relaxed text-zinc-100 outline-none transition placeholder:text-zinc-600 focus:border-lime-300/40 focus:ring-2 focus:ring-lime-300/10 disabled:opacity-60"
          />

          <div className="mt-2 flex items-center justify-between gap-3">
            <p className="text-[10px] text-zinc-600">
              Brief jelas menghasilkan riset dan copy yang lebih terarah.
            </p>
            <span className="font-mono text-[10px] text-zinc-600">
              {briefPrompt.length}/4000
            </span>
          </div>

          <div className="mt-3 grid gap-2.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
            <label className="block">
              <span className="mb-1.5 block text-[10px] font-medium uppercase tracking-[0.14em] text-zinc-500">
                Format
              </span>
              <select
                value={format}
                onChange={(event) =>
                  setFormat(event.target.value as CampaignFormat)
                }
                disabled={pending}
                className="w-full cursor-pointer appearance-none rounded-lg border border-white/[0.08] bg-[#090b0a] px-3 py-2 text-xs text-zinc-200 outline-none transition focus:border-lime-300/40"
              >
                {FORMAT_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {FORMAT_LABELS[option]}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="mb-1.5 block text-[10px] font-medium uppercase tracking-[0.14em] text-zinc-500">
                Jadwal (opsional)
              </span>
              <input
                type="datetime-local"
                value={scheduledAt}
                onChange={(event) => setScheduledAt(event.target.value)}
                disabled={pending}
                className="w-full rounded-lg border border-white/[0.08] bg-[#090b0a] px-3 py-[7px] text-xs text-zinc-300 outline-none transition [color-scheme:dark] focus:border-lime-300/40"
              />
            </label>

            <div className="flex items-end">
              <button
                type="submit"
                disabled={pending || briefTooShort}
                className="inline-flex h-[34px] w-full items-center justify-center gap-2 rounded-lg bg-lime-300 px-4 text-xs font-semibold text-[#0a0d0b] transition hover:bg-lime-200 disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-zinc-500 sm:w-auto"
              >
                {pending ? (
                  <>
                    <span className="h-3 w-3 animate-spin rounded-full border-2 border-[#0a0d0b]/30 border-t-[#0a0d0b]" />
                    Menjalankan
                  </>
                ) : (
                  <>
                    <Icon name="spark" className="h-3.5 w-3.5" />
                    Generate
                  </>
                )}
              </button>
            </div>
          </div>

          {error && (
            <p
              role="alert"
              className="mt-2.5 rounded-lg border border-rose-400/20 bg-rose-400/[0.06] px-3 py-2 text-[11px] text-rose-200"
            >
              {error}
            </p>
          )}

          {pending && (
            <p className="mt-2.5 text-[11px] text-zinc-500">
              Pipeline berjalan. Tanpa Redis, proses dieksekusi in-process
              sehingga respons bisa memakan beberapa detik.
            </p>
          )}
        </form>

        <div className="border-t border-white/[0.06] p-4 lg:border-l lg:border-t-0">
          <div className="flex items-center justify-between">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-500">
              Campaign klien
            </p>
            <span className="font-mono text-[10px] text-zinc-600">
              {campaigns.length}
            </span>
          </div>

          <div className="mt-2.5 max-h-[190px] space-y-1.5 overflow-y-auto pr-1">
            {listLoading && campaigns.length === 0 && (
              <>
                {[0, 1, 2].map((item) => (
                  <div
                    key={item}
                    className="h-[52px] animate-pulse rounded-lg border border-white/[0.05] bg-white/[0.03]"
                  />
                ))}
              </>
            )}

            {!listLoading && campaigns.length === 0 && (
              <div className="rounded-lg border border-dashed border-white/[0.08] px-3 py-4 text-center">
                <p className="text-[11px] text-zinc-500">
                  Belum ada campaign untuk klien ini.
                </p>
                <p className="mt-1 text-[10px] text-zinc-600">
                  Tulis brief di sebelah kiri untuk memulai.
                </p>
              </div>
            )}

            {campaigns.map((campaign) => {
              const active = campaign.id === selectedCampaignId;
              return (
                <button
                  key={campaign.id}
                  type="button"
                  onClick={() => onSelectCampaign(campaign.id)}
                  className={`relative w-full rounded-lg border py-2 pl-3 pr-2.5 text-left transition ${
                    active
                      ? "border-lime-300/30 bg-lime-300/[0.08]"
                      : "border-white/[0.05] bg-white/[0.015] hover:border-white/10 hover:bg-white/[0.035]"
                  }`}
                >
                  {active && (
                    <span className="absolute bottom-2 left-0 top-2 w-0.5 rounded-full bg-lime-300" />
                  )}
                  <div className="flex items-center gap-2">
                    <span className="truncate text-[11px] font-medium text-zinc-300">
                      {FORMAT_LABELS[campaign.format]}
                    </span>
                    <span className="ml-auto shrink-0">
                      <StatusBadge status={campaign.status} />
                    </span>
                  </div>
                  <div className="mt-1 flex items-center gap-2">
                    <p className="min-w-0 flex-1 truncate text-[10px] text-zinc-500">
                      {campaign.briefPrompt}
                    </p>
                    <span className="shrink-0 font-mono text-[9px] text-zinc-600">
                      {formatRelative(campaign.createdAt)}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
