import type { CampaignFormat, CampaignStatus } from "./types";

const dateTimeFormatter = new Intl.DateTimeFormat("id-ID", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

const dayFormatter = new Intl.DateTimeFormat("id-ID", {
  weekday: "long",
  day: "2-digit",
  month: "long",
  year: "numeric",
});

const timeFormatter = new Intl.DateTimeFormat("id-ID", {
  hour: "2-digit",
  minute: "2-digit",
});

const relativeFormatter = new Intl.RelativeTimeFormat("id-ID", {
  numeric: "auto",
});

export function formatDateTime(
  value: string | null | undefined,
  fallback = "Belum dijadwalkan",
): string {
  if (!value) return fallback;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return dateTimeFormatter.format(date);
}

export function formatDay(value: string | null | undefined): string {
  if (!value) return "Belum dijadwalkan";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return dayFormatter.format(date);
}

export function formatTime(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return timeFormatter.format(date);
}

export function formatRelative(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";

  const diffSeconds = Math.round((date.getTime() - Date.now()) / 1_000);
  const absolute = Math.abs(diffSeconds);

  if (absolute < 60) return relativeFormatter.format(diffSeconds, "second");
  if (absolute < 3_600)
    return relativeFormatter.format(Math.round(diffSeconds / 60), "minute");
  if (absolute < 86_400)
    return relativeFormatter.format(Math.round(diffSeconds / 3_600), "hour");
  return relativeFormatter.format(Math.round(diffSeconds / 86_400), "day");
}

/** ISO -> value accepted by `<input type="datetime-local">` in local time. */
export function toDateTimeLocal(value: string | null | undefined): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate(),
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** `<input type="datetime-local">` -> ISO, or null when cleared. */
export function fromDateTimeLocal(value: string): string | null {
  if (!value.trim()) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function formatIdr(value: number | undefined): string {
  if (value === undefined) return "Harga belum diisi";
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(value);
}

export const STATUS_LABELS: Record<CampaignStatus, string> = {
  QUEUED: "Antrean",
  RESEARCHING: "Riset",
  GENERATING: "Generasi",
  QA_REVIEW: "QA Review",
  READY: "Siap Review",
  APPROVED: "Disetujui",
  SCHEDULED: "Terjadwal",
  PUBLISHED: "Published",
  FAILED: "Gagal",
};

export const STATUS_STYLES: Record<CampaignStatus, string> = {
  QUEUED: "border-sky-400/25 bg-sky-400/10 text-sky-200",
  RESEARCHING: "border-indigo-400/25 bg-indigo-400/10 text-indigo-200",
  GENERATING: "border-violet-400/25 bg-violet-400/10 text-violet-200",
  QA_REVIEW: "border-amber-400/25 bg-amber-400/10 text-amber-200",
  READY: "border-lime-300/30 bg-lime-300/10 text-lime-200",
  APPROVED: "border-emerald-400/25 bg-emerald-400/10 text-emerald-200",
  SCHEDULED: "border-cyan-400/25 bg-cyan-400/10 text-cyan-200",
  PUBLISHED: "border-white/15 bg-white/5 text-zinc-300",
  FAILED: "border-rose-400/30 bg-rose-400/10 text-rose-200",
};

export const FORMAT_LABELS: Record<CampaignFormat, string> = {
  IG_CAROUSEL: "IG Carousel",
  SINGLE_POST: "Single Post",
  TIKTOK_REELS_SCRIPT: "TikTok / Reels Script",
};

export const FORMAT_OPTIONS: CampaignFormat[] = [
  "IG_CAROUSEL",
  "SINGLE_POST",
  "TIKTOK_REELS_SCRIPT",
];
