"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { errorMessage, fetchJson } from "@/lib/api-client";
import { formatRelative, STATUS_LABELS } from "@/lib/format";
import {
  isEditBlocked,
  isPipelinePolling,
  normalizeCampaignDetail,
  normalizeCampaignSummary,
  type CampaignDetail,
  type CampaignSlide,
  type CampaignSummary,
} from "@/lib/types";
import { useWorkspace } from "@/components/workspace/workspace-provider";
import { Icon } from "@/components/workspace/icons";
import { StatusBadge } from "@/components/ui/status-badge";
import { BriefingBar } from "./briefing-bar";
import { VisualCanvas } from "./visual-canvas";
import { CaptionBar } from "./caption-bar";
import { AgentStream } from "./agent-stream";

type Notice = {
  message: string;
  tone: "success" | "error" | "info";
};

const NOTICE_STYLES: Record<Notice["tone"], string> = {
  success: "border-emerald-400/20 bg-emerald-400/[0.06] text-emerald-200",
  error: "border-rose-400/20 bg-rose-400/[0.06] text-rose-200",
  info: "border-sky-400/20 bg-sky-400/[0.06] text-sky-200",
};

function Skeleton({ className = "" }: { className?: string }) {
  return (
    <div
      className={`animate-pulse rounded-2xl border border-white/[0.05] bg-white/[0.025] ${className}`}
    />
  );
}

export function StudioWorkspace() {
  const { activeClient } = useWorkspace();
  // A fresh session per tenant means no stale campaign, slide, or detail
  // state can leak across a client switch.
  return <StudioWorkspaceSession key={activeClient?.id ?? "pending"} />;
}

function StudioWorkspaceSession() {
  const { activeClient, loading: clientsLoading } = useWorkspace();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const campaignParam = searchParams.get("campaignId");

  const [campaigns, setCampaigns] = useState<CampaignSummary[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<CampaignDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);

  const showNotice = useCallback(
    (message: string, tone: Notice["tone"] = "info") => {
      setNotice({ message, tone });
    },
    [],
  );

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 7_000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const activeClientId = activeClient?.id ?? null;

  const refreshCampaigns = useCallback(async () => {
    if (!activeClientId) return;
    setListLoading(true);

    try {
      const data = await fetchJson<{ campaigns: unknown[] }>(
        `/api/campaigns?clientId=${encodeURIComponent(activeClientId)}`,
      );
      const normalized = data.campaigns
        .map(normalizeCampaignSummary)
        .filter((campaign): campaign is CampaignSummary => campaign !== null);
      setCampaigns(normalized);
      setListError(null);
    } catch (error) {
      setListError(errorMessage(error));
    } finally {
      setListLoading(false);
    }
  }, [activeClientId]);

  useEffect(() => {
    setCampaigns([]);
    setSelectedId(null);
    setDetail(null);
    setDetailError(null);
    if (activeClientId) void refreshCampaigns();
  }, [activeClientId, refreshCampaigns]);

  // Resolve the selection once the tenant's campaign list is known. A stale
  // campaignId from another client is replaced instead of producing a 404.
  useEffect(() => {
    if (!activeClientId || listLoading) return;

    if (campaigns.length === 0) {
      setSelectedId(null);
      return;
    }

    if (selectedId && campaigns.some((campaign) => campaign.id === selectedId)) {
      return;
    }

    const fromUrl = campaignParam
      ? campaigns.find((campaign) => campaign.id === campaignParam)
      : undefined;
    setSelectedId(fromUrl?.id ?? campaigns[0].id);
  }, [
    activeClientId,
    campaigns,
    campaignParam,
    listLoading,
    selectedId,
  ]);

  // Mirror the selection into the URL for deep links and refresh.
  useEffect(() => {
    if (!activeClientId || !selectedId || campaignParam === selectedId) return;

    const params = new URLSearchParams(searchParams.toString());
    params.set("clientId", activeClientId);
    params.set("campaignId", selectedId);
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  }, [
    activeClientId,
    campaignParam,
    pathname,
    router,
    searchParams,
    selectedId,
  ]);

  // Only fetch a campaign that is already known to belong to the tenant list.
  // This prevents a stale campaignId from the previous client producing a
  // cross-tenant 404 during the switch render.
  const selectedIsInList =
    selectedId !== null &&
    campaigns.some((campaign) => campaign.id === selectedId);

  const detailUrl = useMemo(() => {
    if (!activeClientId || !selectedId || !selectedIsInList) return null;
    return `/api/campaigns/${encodeURIComponent(selectedId)}?clientId=${encodeURIComponent(activeClientId)}`;
  }, [activeClientId, selectedId, selectedIsInList]);

  const loadDetail = useCallback(
    async (quiet = false) => {
      if (!detailUrl) return;
      if (!quiet) setDetailLoading(true);

      try {
        const data = await fetchJson<{ campaign: unknown }>(detailUrl);
        const normalized = normalizeCampaignDetail(data.campaign);
        if (normalized) {
          setDetail(normalized);
          setDetailError(null);
        }
      } catch (error) {
        setDetailError(errorMessage(error));
      } finally {
        if (!quiet) setDetailLoading(false);
      }
    },
    [detailUrl],
  );

  useEffect(() => {
    if (!detailUrl) {
      setDetail(null);
      return;
    }
    setDetail(null);
    setDetailError(null);
    void loadDetail();
  }, [detailUrl, loadDetail]);

  // Poll while the pipeline is active, then stop on READY / FAILED. The
  // server is the source of truth; no optimistic fake progress.
  useEffect(() => {
    if (!detail || !detailUrl || !isPipelinePolling(detail.status)) return;

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const data = await fetchJson<{ campaign: unknown }>(detailUrl);
        if (cancelled) return;

        const normalized = normalizeCampaignDetail(data.campaign);
        if (!normalized) return;

        setDetail(normalized);
        if (!isPipelinePolling(normalized.status)) {
          void refreshCampaigns();
          if (normalized.status === "FAILED") {
            showNotice(
              normalized.failureReason ?? "Pipeline gagal diproses.",
              "error",
            );
          } else {
            showNotice(
              `Pipeline selesai: ${STATUS_LABELS[normalized.status]}.`,
              "success",
            );
          }
        }
      } catch (error) {
        if (!cancelled) {
          setDetailError(errorMessage(error));
        }
      }
    }, 2_000);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [detail, detailUrl, refreshCampaigns, showNotice]);

  const handleCreated = useCallback(
    async (campaignId: string, message: string) => {
      showNotice(message, "success");
      await refreshCampaigns();
      setSelectedId(campaignId);
    },
    [refreshCampaigns, showNotice],
  );

  const handleSelectCampaign = useCallback(
    (campaignId: string) => {
      setSelectedId(campaignId);
    },
    [],
  );

  const handleSlideUpdated = useCallback((slide: CampaignSlide) => {
    setDetail((current) => {
      if (!current || current.id !== slide.campaignId) return current;
      return {
        ...current,
        slides: current.slides.map((item) =>
          item.slideNumber === slide.slideNumber ? slide : item,
        ),
      };
    });
  }, []);

  const handleCampaignUpdated = useCallback(
    (updated: CampaignDetail) => {
      setDetail(updated);
      void refreshCampaigns();
    },
    [refreshCampaigns],
  );

  const activeDetail =
    detail && detail.id === selectedId ? detail : null;
  const editBlocked = activeDetail ? isEditBlocked(activeDetail.status) : true;

  if (clientsLoading) {
    return (
      <div className="space-y-4 p-4 sm:p-6">
        <Skeleton className="h-24" />
        <Skeleton className="h-56" />
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
          <Skeleton className="h-80" />
          <Skeleton className="h-80" />
        </div>
      </div>
    );
  }

  if (!activeClient) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <div className="max-w-md rounded-2xl border border-white/[0.08] bg-[#0d100e] p-8 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-white/[0.08] bg-white/[0.03]">
            <Icon name="studio" className="h-5 w-5 text-zinc-500" />
          </span>
          <h1 className="mt-4 text-lg font-semibold text-zinc-100">
            Belum ada client di workspace
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-zinc-500">
            Seed data demo belum tersedia. Jalankan{" "}
            <code className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[11px] text-zinc-300">
              npm run db:seed
            </code>{" "}
            lalu muat ulang halaman ini.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-w-0 flex-1 flex-col px-4 pb-6 sm:px-6">
      <header className="flex flex-wrap items-end justify-between gap-3 py-5">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-lime-300/80">
            Studio Lab
            <span className="h-px w-6 bg-lime-300/30" />
          </p>
          <h1 className="mt-1.5 text-xl font-semibold tracking-tight text-zinc-50 sm:text-2xl">
            Dari brief ke campaign siap review.
          </h1>
          <p className="mt-1 text-xs text-zinc-500">
            {activeClient.name}
            <span className="mx-1.5 text-zinc-700">·</span>
            {activeClient.industry}
            <span className="mx-1.5 text-zinc-700">·</span>
            {activeClient.timezone}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {activeDetail ? (
            <>
              <StatusBadge status={activeDetail.status} />
              <span className="text-[10px] text-zinc-600">
                sync {formatRelative(activeDetail.updatedAt)}
              </span>
            </>
          ) : (
            <span className="text-[10px] text-zinc-600">
              {listLoading ? "Memuat campaign…" : "Belum ada campaign dipilih"}
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              void refreshCampaigns();
              void loadDetail(true);
            }}
            aria-label="Muat ulang data"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.08] text-zinc-400 transition hover:border-white/20 hover:text-zinc-100"
          >
            <Icon name="refresh" className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {notice && (
        <div
          role="status"
          className={`mb-3 flex items-start gap-2 rounded-xl border px-3 py-2.5 text-[11px] leading-relaxed ${NOTICE_STYLES[notice.tone]}`}
        >
          <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-current" />
          <p className="min-w-0 flex-1">{notice.message}</p>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Tutup notifikasi"
            className="shrink-0 opacity-60 transition hover:opacity-100"
          >
            <Icon name="close" className="h-3 w-3" />
          </button>
        </div>
      )}

      {listError && (
        <p
          role="alert"
          className="mb-3 rounded-xl border border-rose-400/20 bg-rose-400/[0.06] px-3 py-2 text-[11px] text-rose-200"
        >
          Gagal memuat daftar campaign: {listError}
        </p>
      )}

      <BriefingBar
        client={activeClient}
        campaigns={campaigns}
        selectedCampaignId={selectedId}
        listLoading={listLoading}
        onSelectCampaign={handleSelectCampaign}
        onCreated={(campaignId, message) =>
          void handleCreated(campaignId, message)
        }
        onNotice={showNotice}
      />

      <div className="mt-4 grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-4">
          {activeDetail ? (
            <>
              <VisualCanvas
                key={activeDetail.id}
                campaign={activeDetail}
                client={activeClient}
                editBlocked={editBlocked}
                slideCountHint={`${activeDetail.slides.length} slide`}
                onSlideUpdated={handleSlideUpdated}
                onRefresh={() => void loadDetail(true)}
                onNotice={showNotice}
              />
              <CaptionBar
                key={`caption-${activeDetail.id}`}
                campaign={activeDetail}
                clientId={activeClient.id}
                editBlocked={editBlocked}
                onUpdated={handleCampaignUpdated}
                onRefresh={() => void loadDetail(true)}
                onNotice={showNotice}
              />
            </>
          ) : detailLoading ? (
            <>
              <Skeleton className="h-[520px]" />
              <Skeleton className="h-44" />
            </>
          ) : detailError ? (
            <div className="flex min-h-[420px] flex-col items-center justify-center rounded-2xl border border-rose-400/15 bg-[#0d100e] p-8 text-center">
              <p className="text-sm font-medium text-rose-200">
                Campaign gagal dimuat
              </p>
              <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-zinc-500">
                {detailError}
              </p>
              <button
                type="button"
                onClick={() => void loadDetail()}
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] px-3 py-1.5 text-[11px] text-zinc-200 transition hover:bg-white/[0.04]"
              >
                <Icon name="refresh" className="h-3 w-3" /> Coba lagi
              </button>
            </div>
          ) : (
            <div className="flex min-h-[420px] flex-col items-center justify-center rounded-2xl border border-dashed border-white/[0.08] bg-[#0d100e] p-8 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/[0.08] bg-white/[0.03]">
                <Icon name="image" className="h-5 w-5 text-zinc-500" />
              </span>
              <p className="mt-4 text-sm font-medium text-zinc-200">
                {campaigns.length === 0
                  ? "Canvas menunggu brief pertama"
                  : "Pilih campaign untuk memulai"}
              </p>
              <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-zinc-500">
                {campaigns.length === 0
                  ? "Tulis brief di panel atas lalu tekan Generate. Pipeline akan mengisi slide dan stream agen secara otomatis."
                  : "Gunakan daftar campaign di panel briefing untuk berpindah campaign."}
              </p>
            </div>
          )}
        </div>

        <div className="min-w-0">
          {activeDetail ? (
            <AgentStream key={`stream-${activeDetail.id}`} campaign={activeDetail} />
          ) : (
            <Skeleton className="h-[520px] xl:sticky xl:top-4" />
          )}
        </div>
      </div>
    </div>
  );
}
