"use client";

import { useEffect, useRef, useState } from "react";
import { errorMessage, fetchJson } from "@/lib/api-client";
import { FORMAT_LABELS } from "@/lib/format";
import {
  normalizeSlide,
  type CampaignDetail,
  type CampaignSlide,
  type ClientSummary,
} from "@/lib/types";
import { Icon } from "@/components/workspace/icons";

const PLACEHOLDER = "/placeholders/visual-fallback.svg";

function readableTextColor(hex: string): string {
  const value = hex.replace("#", "");
  if (!/^[0-9a-fA-F]{6}$/.test(value)) return "#ffffff";
  const r = Number.parseInt(value.slice(0, 2), 16);
  const g = Number.parseInt(value.slice(2, 4), 16);
  const b = Number.parseInt(value.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? "#0b0e0c" : "#ffffff";
}

type VisualCanvasProps = {
  campaign: CampaignDetail;
  client: ClientSummary;
  editBlocked: boolean;
  slideCountHint: string;
  onSlideUpdated: (slide: CampaignSlide) => void;
  onRefresh: () => void;
  onNotice: (message: string, tone: "success" | "error" | "info") => void;
};

export function VisualCanvas({
  campaign,
  client,
  editBlocked,
  slideCountHint,
  onSlideUpdated,
  onRefresh,
  onNotice,
}: VisualCanvasProps) {
  const stripRef = useRef<HTMLDivElement>(null);

  const scrollStrip = (direction: -1 | 1) => {
    stripRef.current?.scrollBy({ left: direction * 380, behavior: "smooth" });
  };

  return (
    <section className="flex min-w-0 flex-col rounded-2xl border border-white/[0.07] bg-[#0d100e]">
      <div className="flex flex-wrap items-center gap-3 border-b border-white/[0.06] px-4 py-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-zinc-100">Visual Canvas</h2>
          <p className="mt-0.5 truncate text-[11px] text-zinc-500">
            {FORMAT_LABELS[campaign.format]} · {slideCountHint}
          </p>
        </div>
        <div className="ml-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => scrollStrip(-1)}
            aria-label="Slide sebelumnya"
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/[0.08] text-zinc-400 transition hover:border-white/20 hover:text-zinc-100"
          >
            <svg
              viewBox="0 0 24 24"
              className="h-3.5 w-3.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <path d="m14 6-6 6 6 6" />
            </svg>
          </button>
          <button
            type="button"
            onClick={() => scrollStrip(1)}
            aria-label="Slide berikutnya"
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/[0.08] text-zinc-400 transition hover:border-white/20 hover:text-zinc-100"
          >
            <svg
              viewBox="0 0 24 24"
              className="h-3.5 w-3.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <path d="m10 6 6 6-6 6" />
            </svg>
          </button>
          <button
            type="button"
            onClick={onRefresh}
            aria-label="Muat ulang campaign"
            className="ml-1 flex h-7 items-center gap-1.5 rounded-lg border border-white/[0.08] px-2 text-[10px] font-medium text-zinc-400 transition hover:border-white/20 hover:text-zinc-100"
          >
            <Icon name="refresh" className="h-3 w-3" />
            Refresh
          </button>
        </div>
      </div>

      {campaign.slides.length === 0 ? (
        <div className="flex min-h-[320px] flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/[0.08] bg-white/[0.03]">
            <Icon name="image" className="h-5 w-5 text-zinc-500" />
          </span>
          <div>
            <p className="text-sm font-medium text-zinc-300">
              Slide belum tersedia
            </p>
            <p className="mt-1 max-w-xs text-xs leading-relaxed text-zinc-500">
              Copywriter dan Visual agent sedang menyiapkan materi. Halaman ini
              akan terisi otomatis lewat polling.
            </p>
          </div>
        </div>
      ) : (
        <div
          ref={stripRef}
          className="flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 py-4"
        >
          {campaign.slides.map((slide) => (
            <SlideCard
              key={slide.id}
              campaignId={campaign.id}
              clientId={campaign.clientId}
              client={client}
              slide={slide}
              totalSlides={campaign.slides.length}
              editBlocked={editBlocked}
              onSlideUpdated={onSlideUpdated}
              onRefresh={onRefresh}
              onNotice={onNotice}
            />
          ))}
        </div>
      )}

      <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-white/[0.06] px-4 py-2.5 text-[10px] text-zinc-600">
        <span>Klik headline atau body untuk edit langsung.</span>
        <span className="hidden sm:inline">
          Revisi memakai Copywriter + Critic.
        </span>
        <span className="ml-auto font-mono">
          preview = finalRenderedUrl ?? rawBackgroundUrl ?? placeholder
        </span>
      </div>
    </section>
  );
}

type SlideCardProps = {
  campaignId: string;
  clientId: string;
  client: ClientSummary;
  slide: CampaignSlide;
  totalSlides: number;
  editBlocked: boolean;
  onSlideUpdated: (slide: CampaignSlide) => void;
  onRefresh: () => void;
  onNotice: (message: string, tone: "success" | "error" | "info") => void;
};

type EditableField = "headline" | "bodyText";

function SlideCard({
  campaignId,
  clientId,
  client,
  slide,
  totalSlides,
  editBlocked,
  onSlideUpdated,
  onRefresh,
  onNotice,
}: SlideCardProps) {
  const [editing, setEditing] = useState<EditableField | null>(null);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [reviseOpen, setReviseOpen] = useState(false);
  const [instruction, setInstruction] = useState("");
  const [revising, setRevising] = useState(false);
  const [reviseError, setReviseError] = useState<string | null>(null);
  const [imageFailed, setImageFailed] = useState(false);
  const [overlayOpen, setOverlayOpen] = useState(false);
  const refreshTimer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (refreshTimer.current) window.clearTimeout(refreshTimer.current);
    };
  }, []);

  useEffect(() => {
    setImageFailed(false);
  }, [slide.finalRenderedUrl, slide.rawBackgroundUrl]);

  const remoteBackgroundUrl =
    slide.finalRenderedUrl ?? slide.rawBackgroundUrl ?? PLACEHOLDER;
  const backgroundUrl = imageFailed ? PLACEHOLDER : remoteBackgroundUrl;
  const hasRendered = Boolean(slide.finalRenderedUrl);
  // When the final PNG exists it already contains the typography; only show
  // the editable overlay on demand so the image is displayed as rendered.
  const showCopyOverlay = !hasRendered || overlayOpen || editing !== null;

  const beginEdit = (field: EditableField) => {
    if (editBlocked) return;
    setEditing(field);
    setDraft(slide[field]);
    setEditError(null);
    setReviseOpen(false);
  };

  const cancelEdit = () => {
    setEditing(null);
    setDraft("");
    setEditError(null);
  };

  const saveEdit = async (field: EditableField) => {
    const value = draft.trim();
    if (!value) {
      setEditError("Teks tidak boleh kosong.");
      return;
    }
    if (value === slide[field]) {
      cancelEdit();
      return;
    }

    setSaving(true);
    setEditError(null);

    try {
      const data = await fetchJson<{ slide: unknown }>(
        `/api/campaigns/${campaignId}/slides/${slide.slideNumber}?clientId=${encodeURIComponent(clientId)}`,
        {
          method: "PATCH",
          body: JSON.stringify({ [field]: value }),
        },
      );

      const updated = normalizeSlide(data.slide);
      if (updated) onSlideUpdated(updated);
      setEditing(null);
      setDraft("");
      onNotice(
        `Slide ${slide.slideNumber} ${field === "headline" ? "headline" : "body"} disimpan.`,
        "success",
      );
    } catch (error) {
      setEditError(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const submitRevision = async () => {
    const value = instruction.trim();
    if (value.length < 3) {
      setReviseError("Instruksi minimal 3 karakter.");
      return;
    }

    setRevising(true);
    setReviseError(null);

    try {
      const data = await fetchJson<{ message?: string }>(
        `/api/campaigns/${campaignId}/slides/${slide.slideNumber}/revise?clientId=${encodeURIComponent(clientId)}`,
        {
          method: "POST",
          body: JSON.stringify({ instruction: value }),
        },
      );

      setReviseOpen(false);
      setInstruction("");
      onNotice(
        data.message ?? `Revisi slide ${slide.slideNumber} diterima.`,
        "success",
      );
      onRefresh();
      refreshTimer.current = window.setTimeout(() => onRefresh(), 3_000);
    } catch (error) {
      setReviseError(errorMessage(error));
    } finally {
      setRevising(false);
    }
  };

  return (
    <article className="w-[286px] shrink-0 snap-start sm:w-[320px] xl:w-[342px]">
      <div className="mb-2 flex items-center justify-between">
        <span className="font-mono text-[10px] tracking-wide text-zinc-500">
          {String(slide.slideNumber).padStart(2, "0")} /{" "}
          {String(totalSlides).padStart(2, "0")}
        </span>
        {editBlocked ? (
          <span className="text-[9px] uppercase tracking-[0.12em] text-amber-300/70">
            Pipeline berjalan
          </span>
        ) : (
          <span className="text-[9px] uppercase tracking-[0.12em] text-zinc-600">
            Klik teks untuk edit
          </span>
        )}
      </div>

      <div className="relative aspect-[4/5] overflow-hidden rounded-xl border border-white/[0.08] bg-[#151a16]">
        {/* Background preview follows the Tahap 2 visual contract. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={backgroundUrl}
          alt={`Visual slide ${slide.slideNumber} — ${client.name}`}
          className="absolute inset-0 h-full w-full object-cover"
          onError={() => {
            if (backgroundUrl !== PLACEHOLDER) setImageFailed(true);
          }}
        />
        <div
          className={`absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-black/15 ${showCopyOverlay ? "" : "hidden"}`}
        />

        <div
          className={`absolute inset-x-3 top-3 flex items-center gap-2 ${showCopyOverlay ? "" : "hidden"}`}
        >
          <span
            className="rounded px-1.5 py-0.5 font-mono text-[9px] font-bold tracking-[0.14em]"
            style={{
              backgroundColor: client.primaryColor,
              color: readableTextColor(client.primaryColor),
            }}
          >
            SLIDE {String(slide.slideNumber).padStart(2, "0")}
          </span>
          <span className="truncate text-[9px] font-medium uppercase tracking-[0.1em] text-white/70">
            {client.name}
          </span>
        </div>

        <div
          className={`absolute inset-x-0 bottom-0 p-4 ${showCopyOverlay ? "" : "hidden"}`}
          style={{
            fontFamily: `"${client.fontFamily}", ui-sans-serif, system-ui, sans-serif`,
          }}
        >
          <div
            className="mb-2 h-[3px] w-9 rounded-full"
            style={{ backgroundColor: client.secondaryColor }}
          />

          {editing === "headline" ? (
            <div>
              <textarea
                autoFocus
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                rows={2}
                maxLength={160}
                className="w-full resize-none rounded-md border border-white/25 bg-black/70 p-2 text-xl font-semibold leading-tight outline-none focus:border-lime-300/60"
                style={{
                  color: client.secondaryColor,
                  fontFamily: "inherit",
                  textShadow: "0 1px 12px rgba(0,0,0,0.4)",
                }}
              />
              <EditActions
                saving={saving}
                onSave={() => void saveEdit("headline")}
                onCancel={cancelEdit}
              />
            </div>
          ) : (
            <button
              type="button"
              disabled={editBlocked}
              onClick={() => beginEdit("headline")}
              title={
                editBlocked
                  ? "Edit teks dinonaktifkan saat pipeline berjalan"
                  : "Klik untuk edit headline"
              }
              className="block w-full text-left text-xl font-semibold leading-tight text-balance transition hover:opacity-80 disabled:cursor-not-allowed sm:text-[22px]"
              style={{
                color: client.secondaryColor,
                textShadow: "0 1px 14px rgba(0,0,0,0.45)",
              }}
            >
              {slide.headline}
            </button>
          )}

          {editing === "bodyText" ? (
            <div className="mt-2">
              <textarea
                autoFocus
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                rows={4}
                maxLength={1_000}
                className="w-full resize-none rounded-md border border-white/25 bg-black/70 p-2 text-xs leading-relaxed text-white outline-none focus:border-lime-300/60"
                style={{ fontFamily: "inherit" }}
              />
              <EditActions
                saving={saving}
                onSave={() => void saveEdit("bodyText")}
                onCancel={cancelEdit}
              />
            </div>
          ) : (
            <button
              type="button"
              disabled={editBlocked}
              onClick={() => beginEdit("bodyText")}
              title={
                editBlocked
                  ? "Edit teks dinonaktifkan saat pipeline berjalan"
                  : "Klik untuk edit body text"
              }
              className="mt-2 block w-full text-left text-[11px] leading-relaxed text-white/80 transition hover:text-white disabled:cursor-not-allowed"
              style={{ textShadow: "0 1px 10px rgba(0,0,0,0.55)" }}
            >
              {slide.bodyText}
            </button>
          )}

          {editError && (
            <p className="mt-2 rounded border border-rose-400/30 bg-rose-950/60 px-2 py-1 text-[10px] text-rose-200">
              {editError}
            </p>
          )}
        </div>
      </div>

      <div className="mt-2 flex items-center gap-2">
        <button
          type="button"
          onClick={() => {
            setReviseOpen((open) => !open);
            setReviseError(null);
            setEditing(null);
          }}
          disabled={editBlocked}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.02] px-2.5 py-1.5 text-[10px] font-medium text-zinc-300 transition hover:border-white/20 hover:text-zinc-100 disabled:cursor-not-allowed disabled:text-zinc-600"
        >
          <Icon name="spark" className="h-3 w-3" />
          Revisi Slide
        </button>
        {hasRendered && (
          <button
            type="button"
            onClick={() => {
              setEditing(null);
              setOverlayOpen((open) => !open);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.02] px-2.5 py-1.5 text-[10px] font-medium text-zinc-400 transition hover:border-white/20 hover:text-zinc-100"
          >
            <Icon name="image" className="h-3 w-3" />
            {overlayOpen ? "Lihat PNG" : "Edit teks"}
          </button>
        )}
        <span className="text-[9px] text-zinc-600">
          {hasRendered ? "PNG 1080×1350" : "Background preview"}
        </span>
      </div>

      {reviseOpen && (
        <div className="mt-2 rounded-xl border border-lime-300/15 bg-lime-300/[0.035] p-2.5">
          <label
            htmlFor={`revise-${slide.id}`}
            className="block text-[9px] font-semibold uppercase tracking-[0.14em] text-lime-200/70"
          >
            Instruksi revisi
          </label>
          <textarea
            id={`revise-${slide.id}`}
            autoFocus
            value={instruction}
            onChange={(event) => setInstruction(event.target.value)}
            rows={2}
            maxLength={1_000}
            placeholder="Contoh: buat hook lebih konkret dan hapus kata berlebihan."
            className="mt-1.5 w-full resize-none rounded-lg border border-white/[0.08] bg-[#090b0a] px-2.5 py-2 text-[11px] leading-relaxed text-zinc-200 outline-none placeholder:text-zinc-600 focus:border-lime-300/40"
          />
          {reviseError && (
            <p className="mt-1.5 text-[10px] text-rose-300">{reviseError}</p>
          )}
          <div className="mt-2 flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void submitRevision()}
              disabled={revising}
              className="inline-flex items-center gap-1.5 rounded-md bg-lime-300 px-2.5 py-1 text-[10px] font-semibold text-[#0a0d0b] transition hover:bg-lime-200 disabled:cursor-wait disabled:opacity-60"
            >
              {revising ? "Memproses…" : "Kirim revisi"}
            </button>
            <button
              type="button"
              onClick={() => {
                setReviseOpen(false);
                setReviseError(null);
              }}
              className="rounded-md px-2 py-1 text-[10px] text-zinc-500 transition hover:text-zinc-200"
            >
              Batal
            </button>
          </div>
        </div>
      )}

      <details className="group mt-2 rounded-lg border border-white/[0.05] bg-white/[0.015] px-2.5 py-1.5">
        <summary className="cursor-pointer list-none text-[9px] font-medium uppercase tracking-[0.12em] text-zinc-600 transition group-open:text-zinc-400">
          Prompt visual
        </summary>
        <p className="mt-1.5 text-[10px] leading-relaxed text-zinc-500">
          {slide.visualPrompt}
        </p>
      </details>
    </article>
  );
}

function EditActions({
  saving,
  onSave,
  onCancel,
}: {
  saving: boolean;
  onSave: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="mt-1.5 flex items-center gap-1.5">
      <button
        type="button"
        onClick={onSave}
        disabled={saving}
        className="rounded bg-lime-300 px-2 py-1 text-[10px] font-semibold text-[#0a0d0b] transition hover:bg-lime-200 disabled:cursor-wait disabled:opacity-60"
      >
        {saving ? "Menyimpan…" : "Simpan"}
      </button>
      <button
        type="button"
        onClick={onCancel}
        className="rounded bg-black/40 px-2 py-1 text-[10px] text-white/70 transition hover:text-white"
      >
        Batal
      </button>
    </div>
  );
}
