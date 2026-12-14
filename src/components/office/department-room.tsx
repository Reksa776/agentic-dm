"use client";

import type { SprintRoom } from "@/lib/office";
import { initials, type RoomConfig } from "./office-config";

type DepartmentRoomProps = {
  config: RoomConfig;
  room: SprintRoom | null;
  /** True when the sprint exists but this division was not deployed. */
  skipped: boolean;
  /** Studio Lab deep link once the ACC bridge has produced a campaign. */
  campaignHref?: string | null;
  onOpen: (roomId: string) => void;
};

type RoomStatus = "PENDING" | "WORKING" | "COMPLETED" | "FAILED" | "SKIPPED";

const STATUS_STYLES: Record<RoomStatus, string> = {
  PENDING: "border-white/[0.06] bg-white/[0.015]",
  WORKING: "border-lime-300/35 bg-lime-300/[0.055] animate-room-glow",
  COMPLETED: "border-emerald-400/20 bg-emerald-400/[0.035]",
  FAILED: "border-rose-400/30 bg-rose-400/[0.05]",
  SKIPPED: "border-white/[0.04] bg-white/[0.01] opacity-45",
};

const STATUS_LABELS: Record<RoomStatus, string> = {
  PENDING: "Menunggu",
  WORKING: "Bekerja",
  COMPLETED: "Selesai",
  FAILED: "Gagal",
  SKIPPED: "Tidak dikerahkan",
};

function bubbleFor(
  room: SprintRoom | null,
  config: RoomConfig,
): { emoji: string; label: string } | null {
  if (!room || room.status !== "WORKING") return null;

  switch (room.phase) {
    case "IDEATION":
      return { emoji: "💡", label: "Ide" };
    case "CHALLENGE":
      return { emoji: "🛡️", label: "Bantah" };
    case "SYNTHESIS":
      return { emoji: "⚖️", label: "Kesimpulan" };
    case "REVIEW":
      return { emoji: "🔍", label: "Audit" };
    case "DRAFT":
      if (config.id === "upload") return { emoji: "🚀", label: "Siap Upload" };
      if (config.id === "copywriting") return { emoji: "✍️", label: "Menulis" };
      if (config.id === "seller_optimization") {
        return { emoji: "🔍", label: "Audit" };
      }
      return { emoji: "✍️", label: "Menulis" };
    default:
      return { emoji: "⚙️", label: "Bekerja" };
  }
}

export function DepartmentRoom({
  config,
  room,
  skipped,
  campaignHref = null,
  onOpen,
}: DepartmentRoomProps) {
  const status: RoomStatus = skipped
    ? "SKIPPED"
    : room?.status ?? "PENDING";
  const bubble = bubbleFor(room, config);
  const isWorking = status === "WORKING";
  const deliverableCount = room?.deliverables.length ?? 0;

  return (
    <div
      className={`group relative flex w-full flex-col overflow-hidden rounded-xl border p-3 text-left transition hover:border-white/20 ${STATUS_STYLES[status]}`}
    >
      <button
        type="button"
        onClick={() => onOpen(config.id)}
        aria-label={`Buka ruang ${config.name}`}
        className="absolute inset-0 z-0 cursor-pointer rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-lime-300/60"
      />
      <div className="pointer-events-none relative z-10">
      {/* 2.5D floor highlight */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-10 bg-gradient-to-b from-white/[0.045] to-transparent"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-3 bottom-0 h-px bg-gradient-to-r from-transparent via-white/[0.08] to-transparent"
      />

      <span className="relative flex items-start gap-2.5">
        <span
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border text-[15px] ${
            isWorking
              ? "border-lime-300/30 bg-lime-300/10"
              : "border-white/[0.08] bg-black/25"
          }`}
          aria-hidden="true"
        >
          {config.icon}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[12px] font-medium text-zinc-100">
            {config.name}
          </span>
          <span className="mt-0.5 block truncate text-[10px] text-zinc-500">
            {config.detail}
          </span>
        </span>

        {status === "COMPLETED" ? (
          <span
            className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-400/15 text-emerald-300 ring-1 ring-emerald-400/30"
            title="Selesai"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-3 w-3"
              aria-hidden="true"
            >
              <path d="M4 12.5 9 17.5 20 6.5" />
            </svg>
          </span>
        ) : (
          <span
            className={`shrink-0 rounded-full border px-1.5 py-0.5 text-[9px] font-medium ${
              status === "WORKING"
                ? "border-lime-300/30 bg-lime-300/10 text-lime-200"
                : status === "FAILED"
                  ? "border-rose-400/30 bg-rose-400/10 text-rose-200"
                  : "border-white/[0.07] bg-white/[0.02] text-zinc-500"
            }`}
          >
            {STATUS_LABELS[status]}
          </span>
        )}
      </span>

      <span className="relative mt-3 flex items-end justify-between gap-2">
        <span className="flex items-center gap-1" aria-hidden="true">
          {config.agents.map((agent) => {
            const active = room?.activeAgentId === agent.id;
            return (
              <span
                key={agent.id}
                title={agent.name}
                className={`flex h-6 w-6 items-center justify-center rounded-full border text-[8px] font-semibold transition ${
                  active
                    ? "scale-110 border-lime-300/60 bg-lime-300 text-[#0b0e0c] shadow-[0_0_12px_rgba(217,242,125,0.35)]"
                    : status === "SKIPPED"
                      ? "border-white/[0.06] bg-white/[0.02] text-zinc-600"
                      : "border-white/[0.1] bg-white/[0.04] text-zinc-400"
                } ${isWorking && !active ? "animate-avatar-idle" : ""}`}
              >
                {initials(agent.name)}
              </span>
            );
          })}
        </span>

        {deliverableCount > 0 && (
          <span className="shrink-0 font-mono text-[9px] text-zinc-500">
            {deliverableCount} output
          </span>
        )}
      </span>

      <span className="relative mt-2 block h-5">
        {bubble ? (
          <span
            key={`${room?.phase}-${bubble.label}`}
            className="animate-bubble-in inline-flex items-center gap-1 rounded-full border border-lime-300/25 bg-[#10150f] px-2 py-0.5 text-[10px] font-medium text-lime-100 shadow-lg shadow-black/30"
          >
            <span aria-hidden="true">{bubble.emoji}</span>
            {bubble.label}
          </span>
        ) : status === "FAILED" ? (
          <span className="block truncate text-[10px] text-rose-300/80">
            {room?.error ?? "Ruangan gagal menyelesaikan tugas."}
          </span>
        ) : status === "COMPLETED" ? (
          <span className="block truncate text-[10px] text-zinc-500">
            {room?.approval === "APPROVED" ? "Disetujui CEO · " : ""}
            {room?.transcript?.kind === "TRIAD"
              ? room.transcript.synthesizer.finalTitle
              : room?.transcript?.kind === "LINEAR"
                ? room.transcript.steps[room.transcript.steps.length - 1]?.headline
                : "Deliverable siap ditinjau."}
          </span>
        ) : (
          <span className="block text-[10px] text-zinc-600">
            {status === "SKIPPED"
              ? "Di luar cakupan sprint ini."
              : "Klik untuk melihat detail ruangan."}
          </span>
        )}
      </span>
      </div>

      {campaignHref && (
        <a
          href={campaignHref}
          className="relative z-20 mt-2 inline-flex w-fit items-center gap-1 rounded-lg border border-emerald-400/30 bg-emerald-400/10 px-2 py-1 text-[9px] font-medium text-emerald-200 transition hover:bg-emerald-400/20"
        >
          Buka Campaign di Studio Lab →
        </a>
      )}
    </div>
  );
}
