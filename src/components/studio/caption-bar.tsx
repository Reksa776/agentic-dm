"use client";

import { useEffect, useRef, useState } from "react";
import { errorMessage, fetchJson } from "@/lib/api-client";
import {
  formatDateTime,
  fromDateTimeLocal,
  toDateTimeLocal,
} from "@/lib/format";
import {
  normalizeCampaignDetail,
  type CampaignDetail,
} from "@/lib/types";
import { Icon } from "@/components/workspace/icons";

type CaptionBarProps = {
  campaign: CampaignDetail;
  clientId: string;
  editBlocked: boolean;
  onUpdated: (campaign: CampaignDetail) => void;
  onRefresh: () => void;
  onNotice: (message: string, tone: "success" | "error" | "info") => void;
};

function parseHashtagsInput(value: string): string[] {
  const tokens = value
    .split(/[\s,]+/)
    .map((token) => token.trim())
    .filter(Boolean)
    .map((token) => (token.startsWith("#") ? token : `#${token}`));
  return Array.from(new Map(tokens.map((tag) => [tag.toLowerCase(), tag])).values());
}

export function CaptionBar({
  campaign,
  clientId,
  editBlocked,
  onUpdated,
  onRefresh,
  onNotice,
}: CaptionBarProps) {
  const [caption, setCaption] = useState(campaign.caption ?? "");
  const [hashtagsText, setHashtagsText] = useState(
    (campaign.hashtags ?? []).join(" "),
  );
  const [scheduleLocal, setScheduleLocal] = useState(
    toDateTimeLocal(campaign.scheduledAt),
  );
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [waSending, setWaSending] = useState(false);
  const [approving, setApproving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const refreshTimer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (refreshTimer.current) window.clearTimeout(refreshTimer.current);
    };
  }, []);

  useEffect(() => {
    if (dirty) return;
    setCaption(campaign.caption ?? "");
    setHashtagsText((campaign.hashtags ?? []).join(" "));
    setScheduleLocal(toDateTimeLocal(campaign.scheduledAt));
  }, [campaign.caption, campaign.hashtags, campaign.scheduledAt, dirty]);

  const markDirty = () => {
    setDirty(true);
    if (error) setError(null);
  };

  const handleSave = async () => {
    const hashtags = parseHashtagsInput(hashtagsText);

    if (caption.length > 2_200) {
      setError("Caption maksimal 2.200 karakter.");
      return;
    }
    if (hashtags.length > 12) {
      setError("Maksimal 12 hashtag.");
      return;
    }
    const invalid = hashtags.find((tag) => !/^#[\p{L}\p{N}_]+$/u.test(tag));
    if (invalid) {
      setError(`Hashtag "${invalid}" tidak valid. Gunakan huruf, angka, atau _.`);
      return;
    }

    setSaving(true);
    setError(null);

    try {
      const data = await fetchJson<{ campaign: unknown }>(
        `/api/campaigns/${campaign.id}?clientId=${encodeURIComponent(clientId)}`,
        {
          method: "PATCH",
          body: JSON.stringify({
            caption: caption,
            hashtags,
            scheduledAt: fromDateTimeLocal(scheduleLocal),
          }),
        },
      );

      const updated = normalizeCampaignDetail(data.campaign);
      if (updated) onUpdated(updated);
      setDirty(false);
      onNotice("Caption, hashtag, dan jadwal tersimpan.", "success");
    } catch (saveError) {
      const message = errorMessage(saveError);
      setError(message);
      onNotice(message, "error");
    } finally {
      setSaving(false);
    }
  };

  const handleSendWhatsApp = async () => {
    setWaSending(true);
    setActionError(null);

    try {
      const data = await fetchJson<{
        campaign: unknown;
        mode: "LIVE" | "DRY_RUN";
        message?: string;
      }>(
        `/api/campaigns/${campaign.id}/send-whatsapp?clientId=${encodeURIComponent(clientId)}`,
        { method: "POST" },
      );

      const updated = normalizeCampaignDetail(data.campaign);
      if (updated) onUpdated(updated);
      onNotice(
        data.message ??
          (data.mode === "DRY_RUN"
            ? "Preview WA dicatat dalam mode dry-run."
            : "Preview campaign dikirim ke WhatsApp."),
        data.mode === "DRY_RUN" ? "info" : "success",
      );
    } catch (sendError) {
      const message = errorMessage(sendError);
      setActionError(message);
      onNotice(message, "error");
    } finally {
      setWaSending(false);
    }
  };

  const handleApprove = async () => {
    setApproving(true);
    setActionError(null);

    try {
      const data = await fetchJson<{
        campaign: unknown;
        publish?: { mode?: string };
        message?: string;
        idempotent?: boolean;
      }>(
        `/api/campaigns/${campaign.id}/approve?clientId=${encodeURIComponent(clientId)}`,
        {
          method: "POST",
          body: JSON.stringify({
            scheduledAt: fromDateTimeLocal(scheduleLocal),
          }),
        },
      );

      const updated = normalizeCampaignDetail(data.campaign);
      if (updated) onUpdated(updated);
      onNotice(
        data.message ??
          "Approval diterima; job publish dijadwalkan.",
        data.idempotent ? "info" : "success",
      );

      // Immediate publishes finish after the response (in-process fallback).
      if (!data.idempotent) {
        refreshTimer.current = window.setTimeout(() => onRefresh(), 2_500);
      }
    } catch (approveError) {
      const message = errorMessage(approveError);
      setActionError(message);
      onNotice(message, "error");
    } finally {
      setApproving(false);
    }
  };

  const waDisabled = editBlocked || waSending || campaign.slides.length === 0;
  const approveDisabled =
    editBlocked || approving || campaign.status === "PUBLISHED";

  return (
    <section className="rounded-2xl border border-white/[0.07] bg-[#0d100e]">
      <div className="flex flex-wrap items-center gap-2 border-b border-white/[0.06] px-4 py-2.5">
        <h2 className="text-sm font-semibold text-zinc-100">
          Caption &amp; Action
        </h2>
        <span className="text-[10px] text-zinc-600">
          {formatDateTime(campaign.scheduledAt)}
        </span>
        <span className="ml-auto flex items-center gap-2 text-[10px]">
          {dirty ? (
            <span className="text-amber-300/80">Perubahan belum disimpan</span>
          ) : (
            <span className="inline-flex items-center gap-1 text-emerald-300/70">
              <Icon name="check" className="h-3 w-3" />
              Tersinkron
            </span>
          )}
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={!dirty || saving || editBlocked}
            className="rounded-lg bg-lime-300 px-3 py-1.5 text-[10px] font-semibold text-[#0a0d0b] transition hover:bg-lime-200 disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-zinc-500"
          >
            {saving ? "Menyimpan…" : "Simpan"}
          </button>
        </span>
      </div>

      <div className="grid gap-3 p-4 lg:grid-cols-[minmax(0,1fr)_278px]">
        <label className="block min-w-0">
          <span className="mb-1.5 flex items-center justify-between text-[10px] font-medium uppercase tracking-[0.14em] text-zinc-500">
            Caption
            <span className="font-mono tracking-normal text-zinc-600">
              {caption.length}/2200
            </span>
          </span>
          <textarea
            value={caption}
            onChange={(event) => {
              setCaption(event.target.value);
              markDirty();
            }}
            rows={4}
            maxLength={2_200}
            disabled={editBlocked}
            placeholder="Caption final untuk posting…"
            className="w-full resize-y rounded-xl border border-white/[0.08] bg-[#090b0a] px-3 py-2.5 text-xs leading-relaxed text-zinc-200 outline-none transition placeholder:text-zinc-600 focus:border-lime-300/40 disabled:cursor-not-allowed disabled:opacity-60"
          />
        </label>

        <div className="space-y-3">
          <label className="block">
            <span className="mb-1.5 block text-[10px] font-medium uppercase tracking-[0.14em] text-zinc-500">
              Hashtags
            </span>
            <textarea
              value={hashtagsText}
              onChange={(event) => {
                setHashtagsText(event.target.value);
                markDirty();
              }}
              rows={2}
              disabled={editBlocked}
              placeholder="#NusaKopi #RitualPagi"
              className="w-full resize-none rounded-xl border border-white/[0.08] bg-[#090b0a] px-3 py-2.5 text-xs leading-relaxed text-zinc-200 outline-none transition placeholder:text-zinc-600 focus:border-lime-300/40 disabled:cursor-not-allowed disabled:opacity-60"
            />
            <span className="mt-1 block text-[9px] text-zinc-600">
              Pisahkan dengan spasi atau koma. Maks. 12.
            </span>
          </label>

          <label className="block">
            <span className="mb-1.5 block text-[10px] font-medium uppercase tracking-[0.14em] text-zinc-500">
              Jadwal tayang
            </span>
            <input
              type="datetime-local"
              value={scheduleLocal}
              onChange={(event) => {
                setScheduleLocal(event.target.value);
                markDirty();
              }}
              disabled={editBlocked}
              className="w-full rounded-xl border border-white/[0.08] bg-[#090b0a] px-3 py-2 text-xs text-zinc-300 outline-none transition [color-scheme:dark] focus:border-lime-300/40 disabled:cursor-not-allowed disabled:opacity-60"
            />
          </label>
        </div>
      </div>

      {error && (
        <p
          role="alert"
          className="mx-4 mb-3 rounded-lg border border-rose-400/20 bg-rose-400/[0.06] px-3 py-2 text-[11px] text-rose-200"
        >
          {error}
        </p>
      )}

      {editBlocked && (
        <p className="mx-4 mb-3 rounded-lg border border-amber-400/15 bg-amber-400/[0.04] px-3 py-2 text-[10px] text-amber-200/80">
          Pipeline sedang berjalan ({campaign.status}). Edit caption, hashtag,
          dan jadwal dinonaktifkan sampai proses selesai agar tidak tertimpa.
        </p>
      )}

      {(campaign.externalPostId || campaign.failureReason) && (
        <div className="mx-4 mb-3 space-y-1.5 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2">
          {campaign.externalPostId && (
            <p className="flex flex-wrap items-center gap-1.5 text-[10px] text-zinc-400">
              <span className="font-semibold uppercase tracking-[0.12em] text-zinc-500">
                externalPostId
              </span>
              <code className="break-all rounded bg-black/40 px-1.5 py-0.5 font-mono text-[10px] text-emerald-200/90">
                {campaign.externalPostId}
              </code>
            </p>
          )}
          {campaign.failureReason && (
            <p className="text-[10px] leading-relaxed text-rose-200/90">
              <span className="mr-1.5 font-semibold uppercase tracking-[0.12em] text-rose-300/80">
                failureReason
              </span>
              {campaign.failureReason}
            </p>
          )}
        </div>
      )}

      {actionError && (
        <p
          role="alert"
          className="mx-4 mb-3 rounded-lg border border-rose-400/20 bg-rose-400/[0.06] px-3 py-2 text-[11px] text-rose-200"
        >
          {actionError}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2 border-t border-white/[0.06] px-4 py-3">
        <button
          type="button"
          onClick={() => void handleSendWhatsApp()}
          disabled={waDisabled}
          title={
            campaign.slides.length === 0
              ? "Slide belum tersedia"
              : "Render PNG (jika perlu) lalu kirim preview ke WhatsApp"
          }
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.02] px-3 py-2 text-[10px] font-medium text-zinc-300 transition hover:border-white/20 hover:text-zinc-100 disabled:cursor-not-allowed disabled:text-zinc-600"
        >
          <svg
            viewBox="0 0 24 24"
            className="h-3.5 w-3.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            aria-hidden="true"
          >
            <path d="M21 3 10 14M21 3l-7 18-4-7-7-4 18-7Z" />
          </svg>
          {waSending ? "Menyiapkan…" : "Kirim Preview ke WA"}
        </button>
        <button
          type="button"
          onClick={() => void handleApprove()}
          disabled={approveDisabled}
          title="Setujui campaign dan jadwalkan publish otomatis"
          className="inline-flex items-center gap-1.5 rounded-lg border border-lime-300/25 bg-lime-300/[0.08] px-3 py-2 text-[10px] font-semibold text-lime-200 transition hover:border-lime-300/40 hover:bg-lime-300/[0.14] disabled:cursor-not-allowed disabled:text-zinc-600"
        >
          <Icon name="clock" className="h-3.5 w-3.5" />
          {approving ? "Memproses…" : "Approve & Auto-Schedule"}
        </button>
        <p className="min-w-0 flex-1 text-[9px] leading-relaxed text-zinc-600 sm:text-right">
          {campaign.status === "PUBLISHED"
            ? "Sudah dipublikasikan; tidak ada job publish baru."
            : "Jadwal kosong = publish sekarang. Tanpa gateway WA/token live, keduanya berjalan dry-run."}
        </p>
      </div>
    </section>
  );
}
