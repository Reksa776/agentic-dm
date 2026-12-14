"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { errorMessage, fetchJson } from "@/lib/api-client";
import {
  FORMAT_LABELS,
  formatDay,
  formatTime,
} from "@/lib/format";
import {
  normalizeCampaignSummary,
  type CampaignSummary,
} from "@/lib/types";
import { useWorkspace } from "@/components/workspace/workspace-provider";
import { Icon } from "@/components/workspace/icons";
import { StatusBadge } from "@/components/ui/status-badge";

export function EditorialCalendar() {
  const { activeClient, loading: clientsLoading, hrefWithClient } =
    useWorkspace();
  const clientId = activeClient?.id ?? null;

  const [campaigns, setCampaigns] = useState<CampaignSummary[]>([]);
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
      const data = await fetchJson<{ campaigns: unknown[] }>(
        `/api/campaigns?clientId=${encodeURIComponent(clientId)}`,
      );
      setCampaigns(
        data.campaigns
          .map(normalizeCampaignSummary)
          .filter((campaign): campaign is CampaignSummary => campaign !== null),
      );
    } catch (loadError) {
      setError(errorMessage(loadError));
    } finally {
      setLoading(false);
    }
  }, [clientId]);

  useEffect(() => {
    setCampaigns([]);
    void load();
  }, [load]);

  const { scheduled, unscheduled } = useMemo(() => {
    const withDate = campaigns
      .filter((campaign) => campaign.scheduledAt)
      .sort(
        (a, b) =>
          new Date(a.scheduledAt as string).getTime() -
          new Date(b.scheduledAt as string).getTime(),
      );
    return {
      scheduled: withDate,
      unscheduled: campaigns.filter((campaign) => !campaign.scheduledAt),
    };
  }, [campaigns]);

  const groups = useMemo(() => {
    const map = new Map<string, CampaignSummary[]>();
    for (const campaign of scheduled) {
      const key = formatDay(campaign.scheduledAt);
      const existing = map.get(key);
      if (existing) existing.push(campaign);
      else map.set(key, [campaign]);
    }
    return Array.from(map.entries());
  }, [scheduled]);

  if (clientsLoading || loading) {
    return (
      <div className="space-y-4 p-4 sm:p-6">
        <div className="h-20 animate-pulse rounded-2xl border border-white/[0.05] bg-white/[0.025]" />
        <div className="h-64 animate-pulse rounded-2xl border border-white/[0.05] bg-white/[0.025]" />
      </div>
    );
  }

  return (
    <div className="min-w-0 px-4 pb-8 sm:px-6">
      <header className="py-5">
        <p className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-lime-300/80">
          Editorial Calendar
          <span className="h-px w-6 bg-lime-300/30" />
        </p>
        <h1 className="mt-1.5 text-xl font-semibold tracking-tight text-zinc-50 sm:text-2xl">
          Rencana tayang yang tersinkron.
        </h1>
        <p className="mt-1 text-xs text-zinc-500">
          {activeClient?.name ?? "Client"} · {scheduled.length} terjadwal ·{" "}
          {unscheduled.length} belum dijadwalkan · read-only pada Tahap 3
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

      {scheduled.length === 0 && unscheduled.length === 0 && (
        <div className="rounded-2xl border border-dashed border-white/[0.08] bg-[#0d100e] p-10 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-white/[0.08] bg-white/[0.03]">
            <Icon name="calendar" className="h-5 w-5 text-zinc-500" />
          </span>
          <p className="mt-4 text-sm font-medium text-zinc-200">
            Belum ada campaign
          </p>
          <p className="mt-1.5 text-xs text-zinc-500">
            Jadwal akan muncul setelah campaign dibuat di Studio Lab.
          </p>
        </div>
      )}

      <div className="space-y-5">
        {groups.map(([day, items]) => (
          <section key={day} className="rounded-2xl border border-white/[0.07] bg-[#0d100e]">
            <div className="flex items-center gap-2 border-b border-white/[0.06] px-4 py-2.5">
              <Icon name="calendar" className="h-3.5 w-3.5 text-zinc-500" />
              <h2 className="text-xs font-semibold capitalize text-zinc-200">
                {day}
              </h2>
              <span className="ml-auto font-mono text-[10px] text-zinc-600">
                {items.length} item
              </span>
            </div>
            <ul className="divide-y divide-white/[0.05]">
              {items.map((campaign) => (
                <li key={campaign.id}>
                  <Link
                    href={hrefWithClient("/studio", {
                      campaignId: campaign.id,
                    })}
                    className="flex flex-wrap items-center gap-3 px-4 py-3 transition hover:bg-white/[0.02]"
                  >
                    <span className="w-14 shrink-0 font-mono text-[11px] text-zinc-400">
                      {formatTime(campaign.scheduledAt)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12px] text-zinc-200">
                        {campaign.briefPrompt}
                      </p>
                      <p className="mt-0.5 text-[10px] text-zinc-600">
                        {FORMAT_LABELS[campaign.format]} ·{" "}
                        {campaign._count.slides} slide
                      </p>
                    </div>
                    <StatusBadge status={campaign.status} />
                    <Icon name="arrow" className="h-3.5 w-3.5 text-zinc-600" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}

        {unscheduled.length > 0 && (
          <section className="rounded-2xl border border-dashed border-white/[0.08] bg-[#0d100e]">
            <div className="flex items-center gap-2 border-b border-white/[0.06] px-4 py-2.5">
              <Icon name="clock" className="h-3.5 w-3.5 text-zinc-500" />
              <h2 className="text-xs font-semibold text-zinc-300">
                Belum dijadwalkan
              </h2>
              <span className="ml-auto font-mono text-[10px] text-zinc-600">
                {unscheduled.length} item
              </span>
            </div>
            <ul className="divide-y divide-white/[0.05]">
              {unscheduled.map((campaign) => (
                <li key={campaign.id}>
                  <Link
                    href={hrefWithClient("/studio", {
                      campaignId: campaign.id,
                    })}
                    className="flex flex-wrap items-center gap-3 px-4 py-3 transition hover:bg-white/[0.02]"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12px] text-zinc-200">
                        {campaign.briefPrompt}
                      </p>
                      <p className="mt-0.5 text-[10px] text-zinc-600">
                        {FORMAT_LABELS[campaign.format]} · jadwal belum diisi
                      </p>
                    </div>
                    <StatusBadge status={campaign.status} />
                    <Icon name="arrow" className="h-3.5 w-3.5 text-zinc-600" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      <p className="mt-4 rounded-xl border border-white/[0.05] bg-white/[0.015] px-3 py-2.5 text-[10px] leading-relaxed text-zinc-500">
        Kalender ini menampilkan jadwal dari database dan akan diperbarui saat
        jadwal disimpan di Studio Lab. Eksekusi publish otomatis belum aktif.
      </p>
    </div>
  );
}
