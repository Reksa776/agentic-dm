"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { errorMessage, fetchJson } from "@/lib/api-client";
import { formatRelative } from "@/lib/format";
import {
  isSprintPolling,
  normalizeSprintDetail,
  normalizeSprintSummary,
  readinessTone,
  roomProgress,
  SCOPE_LABELS,
  SCOPE_OPTIONS,
  SPRINT_STATUS_LABELS,
  SPRINT_STATUS_STYLES,
  studioCampaignHref,
  type SprintDetail,
  type SprintScope,
  type SprintSummary,
} from "@/lib/office";
import { useWorkspace } from "@/components/workspace/workspace-provider";
import { Icon } from "@/components/workspace/icons";
import { DepartmentRoom } from "./department-room";
import {
  OfficeInspectorDrawer,
  type InspectorTarget,
} from "./office-inspector-drawer";
import {
  ROOM_BY_ID,
  roomsForWing,
  WING_HINTS,
  WING_LABELS,
  type Wing,
} from "./office-config";

type Notice = { message: string; tone: "success" | "error" | "info" };

const NOTICE_STYLES: Record<Notice["tone"], string> = {
  success: "border-emerald-400/20 bg-emerald-400/[0.06] text-emerald-200",
  error: "border-rose-400/20 bg-rose-400/[0.06] text-rose-200",
  info: "border-sky-400/20 bg-sky-400/[0.06] text-sky-200",
};

const WINGS: Wing[] = ["SOCIAL", "ECOMMERCE"];

function Skeleton({ className = "" }: { className?: string }) {
  return (
    <div
      className={`animate-pulse rounded-2xl border border-white/[0.05] bg-white/[0.025] ${className}`}
    />
  );
}

// ---------------------------------------------------------------------------
// Animated task-flow connectors (SVG)
// ---------------------------------------------------------------------------

function FlowConnector({ active }: { active: boolean }) {
  return (
    <div className="hidden items-center justify-center xl:flex" aria-hidden="true">
      <svg viewBox="0 0 72 24" className="h-6 w-full">
        <path
          d="M2 12h56"
          fill="none"
          stroke={active ? "rgba(217,242,125,0.75)" : "rgba(255,255,255,0.14)"}
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeDasharray="4 7"
          className={active ? "animate-flow" : ""}
        />
        <path
          d="M58 8l7 4-7 4z"
          fill={active ? "rgba(217,242,125,0.85)" : "rgba(255,255,255,0.2)"}
        />
      </svg>
    </div>
  );
}

function VerticalFlow({ active }: { active: boolean }) {
  return (
    <div className="relative flex h-11 items-center justify-center" aria-hidden="true">
      <svg viewBox="0 0 240 44" preserveAspectRatio="none" className="h-11 w-full max-w-lg">
        <path
          d="M120 2v40"
          fill="none"
          stroke={active ? "rgba(217,242,125,0.6)" : "rgba(255,255,255,0.1)"}
          strokeWidth="1.5"
          strokeDasharray="3 7"
          className={active ? "animate-flow" : ""}
        />
      </svg>
      <span className="absolute rounded-full border border-white/[0.07] bg-[#080a09] px-2.5 py-0.5 text-[9px] font-medium uppercase tracking-[0.18em] text-zinc-500">
        aliran tugas
      </span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Executive Suite — CEO room
// ---------------------------------------------------------------------------

function CeoCommandCard({
  sprints,
  selectedSprint,
  selectedId,
  pending,
  onSelectSprint,
  onSubmit,
}: {
  sprints: SprintSummary[];
  selectedSprint: SprintSummary | null;
  selectedId: string | null;
  pending: boolean;
  onSelectSprint: (sprintId: string) => void;
  onSubmit: (input: {
    directive: string;
    scope: "" | SprintScope;
  }) => Promise<boolean>;
}) {
  const [directive, setDirective] = useState("");
  const [scope, setScope] = useState<"" | SprintScope>("");
  const [error, setError] = useState<string | null>(null);

  const tooShort = directive.trim().length < 10;

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (tooShort) {
      setError("Arahan minimal 10 karakter agar Manager punya konteks.");
      return;
    }

    setError(null);
    const ok = await onSubmit({ directive: directive.trim(), scope });
    if (ok) {
      setDirective("");
      setScope("");
    }
  };

  return (
    <section className="flex min-w-0 flex-col rounded-2xl border border-white/[0.07] bg-[#0d100e] p-4">
      <div className="flex items-center gap-2.5">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.03] text-[15px]">
          👔
        </span>
        <div className="min-w-0">
          <p className="text-[9px] font-semibold uppercase tracking-[0.18em] text-lime-300/70">
            Ruang CEO
          </p>
          <h2 className="text-[13px] font-semibold text-zinc-100">
            Arahan strategis
          </h2>
        </div>
        <span className="ml-auto shrink-0 rounded-full border border-white/[0.08] bg-white/[0.02] px-2 py-0.5 text-[9px] text-zinc-500">
          ACC final
        </span>
      </div>

      <label className="mt-3 block">
        <span className="text-[9px] font-semibold uppercase tracking-[0.16em] text-zinc-500">
          Riwayat sprint
        </span>
        <select
          value={selectedId ?? ""}
          onChange={(event) => onSelectSprint(event.target.value)}
          disabled={sprints.length === 0}
          className="mt-1 w-full cursor-pointer appearance-none rounded-lg border border-white/[0.08] bg-[#090b0a] px-2.5 py-1.5 text-[11px] text-zinc-300 outline-none transition focus:border-lime-300/40 disabled:cursor-not-allowed disabled:text-zinc-600"
        >
          {sprints.length === 0 && <option value="">Belum ada sprint</option>}
          {sprints.map((sprint) => (
            <option key={sprint.id} value={sprint.id}>
              {`${formatRelative(sprint.createdAt)} · ${
                SPRINT_STATUS_LABELS[sprint.status]
              } · ${sprint.ceoDirective.slice(0, 44)}`}
            </option>
          ))}
        </select>
      </label>

      {selectedSprint && (
        <div className="mt-2 flex items-center gap-2 rounded-lg border border-white/[0.05] bg-white/[0.015] px-2.5 py-1.5">
          <span
            className={`rounded-full border px-1.5 py-0.5 text-[8px] font-medium ${
              SPRINT_STATUS_STYLES[selectedSprint.status]
            }`}
          >
            {SPRINT_STATUS_LABELS[selectedSprint.status]}
          </span>
          <span className="min-w-0 flex-1 truncate text-[10px] text-zinc-500">
            {SCOPE_LABELS[selectedSprint.sprintScope]}
          </span>
          <span className="shrink-0 font-mono text-[9px] text-zinc-600">
            {formatRelative(selectedSprint.createdAt)}
          </span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-3 flex min-h-0 flex-1 flex-col">
        <label htmlFor="ceoDirective" className="sr-only">
          Arahan CEO
        </label>
        <textarea
          id="ceoDirective"
          value={directive}
          onChange={(event) => {
            setDirective(event.target.value);
            if (error) setError(null);
          }}
          rows={4}
          maxLength={4_000}
          disabled={pending}
          placeholder="Contoh: Siapkan kampanye gajian IG & promo bundling Shopee untuk naikkan GMV 25% minggu depan."
          className="w-full flex-1 resize-none rounded-xl border border-white/[0.08] bg-[#090b0a] px-3 py-2.5 text-[12px] leading-relaxed text-zinc-100 outline-none transition placeholder:text-zinc-600 focus:border-lime-300/40 focus:ring-2 focus:ring-lime-300/10 disabled:opacity-60"
        />

        <div className="mt-2 flex items-center justify-between gap-2">
          <p className="text-[10px] text-zinc-600">
            Arahan spesifik menghasilkan debat yang lebih tajam.
          </p>
          <span className="font-mono text-[9px] text-zinc-600">
            {directive.length}/4000
          </span>
        </div>

        <div className="mt-2 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
          <label className="block">
            <span className="mb-1 block text-[9px] font-semibold uppercase tracking-[0.16em] text-zinc-500">
              Cakupan sprint
            </span>
            <select
              value={scope}
              onChange={(event) =>
                setScope(event.target.value as "" | SprintScope)
              }
              disabled={pending}
              className="w-full cursor-pointer appearance-none rounded-lg border border-white/[0.08] bg-[#090b0a] px-2.5 py-2 text-[11px] text-zinc-200 outline-none transition focus:border-lime-300/40 disabled:opacity-60"
            >
              {SCOPE_OPTIONS.map((option) => (
                <option key={option.value || "auto"} value={option.value}>
                  {option.label === "Otomatis"
                    ? "Otomatis (Deteksi Manager)"
                    : option.label}
                </option>
              ))}
            </select>
          </label>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={pending || tooShort}
              className="inline-flex h-[34px] w-full items-center justify-center gap-1.5 rounded-lg bg-lime-300 px-3.5 text-[11px] font-semibold text-[#0a0d0b] transition hover:bg-lime-200 disabled:cursor-not-allowed disabled:bg-white/[0.07] disabled:text-zinc-500 sm:w-auto"
            >
              {pending ? (
                <>
                  <span className="h-3 w-3 animate-spin rounded-full border-2 border-[#0a0d0b]/30 border-t-[#0a0d0b]" />
                  Mengirim
                </>
              ) : (
                <>
                  <Icon name="spark" className="h-3.5 w-3.5" />
                  Kirim Arahan ke Manager
                </>
              )}
            </button>
          </div>
        </div>

        <p className="mt-1.5 text-[9px] leading-relaxed text-zinc-600">
          {SCOPE_OPTIONS.find((option) => option.value === scope)?.hint}
        </p>

        {error && (
          <p
            role="alert"
            className="mt-2 rounded-lg border border-rose-400/20 bg-rose-400/[0.06] px-2.5 py-1.5 text-[10px] text-rose-200"
          >
            {error}
          </p>
        )}
      </form>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Executive Suite — Operations Manager desk
// ---------------------------------------------------------------------------

function managerHeadline(sprint: SprintDetail | null): {
  title: string;
  detail: string;
} {
  if (!sprint) {
    return {
      title: "Menunggu arahan CEO",
      detail: "Tulis arahan di Ruang CEO untuk memulai sprint pertama.",
    };
  }

  const activeRoom = sprint.activeRoom
    ? ROOM_BY_ID[sprint.activeRoom]?.name ?? sprint.activeRoom
    : null;

  switch (sprint.status) {
    case "QUEUED":
      return {
        title: "Membaca arahan",
        detail: "Menyusun rencana divisi dan mengerahkan ruangan.",
      };
    case "RUNNING":
      return {
        title: "Mengoordinasikan divisi",
        detail: activeRoom
          ? `Ruangan aktif: ${activeRoom}.`
          : "Menunggu laporan ruangan berikutnya.",
      };
    case "AWAITING_CEO_APPROVAL":
      return {
        title: "Laporan siap di-ACC",
        detail: "Executive Report selesai dan menunggu keputusan CEO.",
      };
    case "APPROVED_EXECUTING":
      return {
        title: "Mengeksekusi hasil sprint",
        detail:
          "Membuat campaign, merender PNG 1080×1350, dan menautkannya ke Studio Lab.",
      };
    case "COMPLETED":
      return {
        title: "Sprint selesai",
        detail: sprint.linkedCampaignId
          ? "Campaign sudah ada di Studio Lab — preview WA dan publish IG siap dijalankan."
          : "Deliverable E-Commerce disetujui CEO; tidak ada deliverable sosmed untuk dirender.",
      };
    case "REVISION_REQUESTED":
      return {
        title: "Revisi diminta",
        detail: sprint.ceoFeedback ?? "Menunggu arahan ulang dari CEO.",
      };
    case "FAILED":
      return {
        title: "Sprint gagal",
        detail:
          sprint.ceoFeedback ??
          "Periksa ruangan yang gagal lalu kirim catatan revisi.",
      };
  }
}

function ManagerDesk({
  sprint,
  onOpenReport,
}: {
  sprint: SprintDetail | null;
  onOpenReport: () => void;
}) {
  const rooms = sprint ? Object.values(sprint.departmentStates) : [];
  const progress = roomProgress(rooms);
  const report = sprint?.managerReport ?? null;
  const readiness = report ? readinessTone(report.readinessScore) : null;
  const headline = managerHeadline(sprint);
  const waiting = sprint?.status === "AWAITING_CEO_APPROVAL";

  return (
    <button
      type="button"
      onClick={onOpenReport}
      aria-label="Buka CEO Executive Report"
      className={`relative flex min-w-0 flex-col overflow-hidden rounded-2xl border p-4 text-left transition ${
        waiting
          ? "border-lime-300/35 bg-lime-300/[0.045] hover:border-lime-300/50"
          : "border-white/[0.07] bg-[#0d100e] hover:border-white/20"
      }`}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-white/[0.04] to-transparent"
      />

      <span className="relative flex items-center gap-2.5">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.03] text-[15px]">
          🗂️
        </span>
        <span className="min-w-0">
          <span className="block text-[9px] font-semibold uppercase tracking-[0.18em] text-lime-300/70">
            Meja AI Manager
          </span>
          <span className="block text-[13px] font-semibold text-zinc-100">
            AI Operations Manager
          </span>
        </span>
        {sprint && (
          <span
            className={`ml-auto shrink-0 rounded-full border px-2 py-0.5 text-[9px] font-medium ${
              SPRINT_STATUS_STYLES[sprint.status]
            }`}
          >
            {SPRINT_STATUS_LABELS[sprint.status]}
          </span>
        )}
      </span>

      <span className="relative mt-3 flex items-start gap-2">
        {sprint?.status === "RUNNING" && (
          <span className="mt-1 h-1.5 w-1.5 shrink-0 animate-soft-pulse rounded-full bg-lime-300" />
        )}
        <span className="min-w-0">
          <span className="block text-[12px] font-medium text-zinc-200">
            {headline.title}
          </span>
          <span className="mt-0.5 block text-[10px] leading-relaxed text-zinc-500">
            {headline.detail}
          </span>
        </span>
      </span>

      <span className="relative mt-3 grid grid-cols-2 gap-2">
        <span className="rounded-lg border border-white/[0.06] bg-black/25 px-2.5 py-2">
          <span className="block text-[9px] uppercase tracking-[0.14em] text-zinc-600">
            Kesiapan
          </span>
          <span className="mt-0.5 block font-mono text-lg leading-none text-zinc-100">
            {report ? report.readinessScore.toFixed(1) : "–"}
            <span className="text-[10px] text-zinc-600">/10</span>
          </span>
          {readiness && (
            <span className={`mt-1 block text-[9px] ${readiness.text}`}>
              {readiness.label}
            </span>
          )}
        </span>
        <span className="rounded-lg border border-white/[0.06] bg-black/25 px-2.5 py-2">
          <span className="block text-[9px] uppercase tracking-[0.14em] text-zinc-600">
            Ruangan
          </span>
          <span className="mt-0.5 block font-mono text-lg leading-none text-zinc-100">
            {progress.completed}
            <span className="text-[10px] text-zinc-600">/{progress.total}</span>
          </span>
          <span className="mt-1 block text-[9px] text-zinc-600">
            {progress.total === 0 ? "belum ada sprint" : "selesai"}
          </span>
        </span>
      </span>

      {report && (
        <span className="relative mt-2 h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
          <span
            className={`block h-full rounded-full ${readiness?.bar ?? "bg-lime-300"}`}
            style={{ width: `${(report.readinessScore / 10) * 100}%` }}
          />
        </span>
      )}

      <span className="relative mt-3 flex flex-wrap items-center gap-2">
        {waiting ? (
          <span className="animate-badge-pulse inline-flex items-center gap-1.5 rounded-lg bg-lime-300 px-2.5 py-1.5 text-[10px] font-semibold text-[#0b0e0c]">
            <Icon name="check" className="h-3 w-3" />
            Laporan Siap di-ACC CEO
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] px-2.5 py-1.5 text-[10px] font-medium text-zinc-300">
            <Icon name="arrow" className="h-3 w-3" />
            {report ? "Lihat Executive Report" : "Buka meja Manager"}
          </span>
        )}
        {sprint && (
          <span className="font-mono text-[9px] text-zinc-600">
            sync {formatRelative(sprint.updatedAt)}
          </span>
        )}
      </span>
    </button>
  );
}

// ---------------------------------------------------------------------------
// Division wing
// ---------------------------------------------------------------------------

function WingSection({
  wing,
  sprint,
  campaignHref,
  onOpenRoom,
}: {
  wing: Wing;
  sprint: SprintDetail | null;
  campaignHref: string | null;
  onOpenRoom: (roomId: string) => void;
}) {
  const rooms = roomsForWing(wing);
  const states = sprint?.departmentStates ?? {};
  const dispatched = rooms.filter((room) => Boolean(states[room.id]));
  const completed = dispatched.filter(
    (room) => states[room.id]?.status === "COMPLETED",
  ).length;

  return (
    <section className="rounded-xl border border-white/[0.05] bg-black/20 p-3">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <h3 className="text-[11px] font-semibold text-zinc-200">
          {WING_LABELS[wing]}
        </h3>
        <p className="text-[10px] text-zinc-600">{WING_HINTS[wing]}</p>
        <span className="ml-auto font-mono text-[9px] text-zinc-600">
          {dispatched.length > 0
            ? `${completed}/${dispatched.length} selesai`
            : sprint
              ? "tidak dikerahkan"
              : "idle"}
        </span>
      </div>

      <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2">
        {rooms.map((room) => (
          <DepartmentRoom
            key={room.id}
            config={room}
            room={states[room.id] ?? null}
            skipped={Boolean(sprint) && !states[room.id]}
            campaignHref={room.id === "upload" ? campaignHref : null}
            onOpen={onOpenRoom}
          />
        ))}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Page session
// ---------------------------------------------------------------------------

export function VirtualOfficeFloor() {
  const { activeClient } = useWorkspace();
  return <VirtualOfficeSession key={activeClient?.id ?? "pending"} />;
}

function VirtualOfficeSession() {
  const { activeClient, loading: clientsLoading } = useWorkspace();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const sprintParam = searchParams.get("sprintId");
  const activeClientId = activeClient?.id ?? null;

  const [sprints, setSprints] = useState<SprintSummary[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [requestedId, setRequestedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<SprintDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [drawer, setDrawer] = useState<InspectorTarget>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [creating, setCreating] = useState(false);
  const [deciding, setDeciding] = useState(false);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 7_000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const refreshList = useCallback(
    async (quiet = false) => {
      if (!activeClientId) return;
      if (!quiet) setListLoading(true);

      try {
        const data = await fetchJson<{ sprints: unknown[] }>(
          `/api/agency/sprints?clientId=${encodeURIComponent(activeClientId)}`,
        );
        const normalized = data.sprints
          .map(normalizeSprintSummary)
          .filter((sprint): sprint is SprintSummary => sprint !== null);
        setSprints(normalized);
        setListError(null);
      } catch (error) {
        setListError(errorMessage(error));
      } finally {
        if (!quiet) setListLoading(false);
      }
    },
    [activeClientId],
  );

  const loadDetail = useCallback(
    async (sprintId: string, quiet = false) => {
      if (!activeClientId) return;
      if (!quiet) setDetailLoading(true);

      try {
        const data = await fetchJson<{ sprint: unknown }>(
          `/api/agency/sprints/${encodeURIComponent(
            sprintId,
          )}?clientId=${encodeURIComponent(activeClientId)}`,
        );
        const normalized = normalizeSprintDetail(data.sprint);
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
    [activeClientId],
  );

  useEffect(() => {
    // Defer one tick so the effect never triggers a synchronous state cascade.
    const timer = window.setTimeout(() => void refreshList(), 0);
    return () => window.clearTimeout(timer);
  }, [refreshList]);

  // Derive the selection instead of storing it: the tenant list is the source
  // of truth, so a stale sprintId from another client can never be opened.
  const selectedId =
    requestedId && sprints.some((sprint) => sprint.id === requestedId)
      ? requestedId
      : sprintParam && sprints.some((sprint) => sprint.id === sprintParam)
        ? sprintParam
        : sprints[0]?.id ?? null;

  // Deep-link the selected sprint like the Studio Lab does with campaignId.
  useEffect(() => {
    if (!activeClientId || !selectedId || sprintParam === selectedId) return;

    const params = new URLSearchParams(searchParams.toString());
    params.set("clientId", activeClientId);
    params.set("sprintId", selectedId);
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  }, [
    activeClientId,
    pathname,
    router,
    searchParams,
    selectedId,
    sprintParam,
  ]);

  const selectedIsInList =
    selectedId !== null &&
    sprints.some((sprint) => sprint.id === selectedId);

  const detailUrl =
    activeClientId && selectedId && selectedIsInList
      ? `/api/agency/sprints/${encodeURIComponent(
          selectedId,
        )}?clientId=${encodeURIComponent(activeClientId)}`
      : null;

  useEffect(() => {
    if (!selectedId || !detailUrl) return;
    const timer = window.setTimeout(() => void loadDetail(selectedId), 0);
    return () => window.clearTimeout(timer);
  }, [detailUrl, loadDetail, selectedId]);

  // Never render a detail row from a previously selected sprint.
  const activeDetail = detail && detail.id === selectedId ? detail : null;

  // Poll at 1.5s while the organization is working, then stop on a decision
  // state. The server is the single source of truth for room progression.
  useEffect(() => {
    if (!activeDetail || !detailUrl || !isSprintPolling(activeDetail.status)) {
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const data = await fetchJson<{ sprint: unknown }>(detailUrl);
        if (cancelled) return;

        const normalized = normalizeSprintDetail(data.sprint);
        if (!normalized) return;

        setDetail(normalized);

        if (!isSprintPolling(normalized.status)) {
          void refreshList(true);
          if (normalized.status === "AWAITING_CEO_APPROVAL") {
            setNotice({
              message:
                "Executive Report siap. Buka Meja AI Manager untuk meninjau dan memberi ACC.",
              tone: "success",
            });
          } else if (normalized.status === "FAILED") {
            setNotice({
              message:
                normalized.ceoFeedback ??
                "Sprint gagal. Periksa ruangan yang gagal lalu kirim catatan revisi.",
              tone: "error",
            });
          }
        }
      } catch (error) {
        if (!cancelled) setDetailError(errorMessage(error));
      }
    }, 1_500);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [activeDetail, detailUrl, refreshList]);

  const handleCreate = useCallback(
    async (input: {
      directive: string;
      scope: "" | SprintScope;
    }): Promise<boolean> => {
      if (!activeClientId) return false;
      setCreating(true);

      try {
        const data = await fetchJson<{
          sprint: { id: string };
          message?: string;
        }>("/api/agency/sprints", {
          method: "POST",
          body: JSON.stringify({
            clientId: activeClientId,
            ceoDirective: input.directive,
            ...(input.scope ? { sprintScope: input.scope } : {}),
          }),
        });

        setNotice({
          message:
            data.message ??
            "Arahan diterima. Operations Manager mengerahkan divisi.",
          tone: "success",
        });
        await refreshList(true);
        setRequestedId(data.sprint.id);
        return true;
      } catch (error) {
        setNotice({ message: errorMessage(error), tone: "error" });
        return false;
      } finally {
        setCreating(false);
      }
    },
    [activeClientId, refreshList],
  );

  const handleDecide = useCallback(
    async (decision: "APPROVE" | "REVISE", feedback?: string) => {
      if (!activeDetail || !activeClientId) return;
      setDeciding(true);

      try {
        const data = await fetchJson<{ message?: string }>(
          `/api/agency/sprints/${encodeURIComponent(
            activeDetail.id,
          )}/decision?clientId=${encodeURIComponent(activeClientId)}`,
          {
            method: "POST",
            body: JSON.stringify({
              decision,
              ...(feedback ? { feedback } : {}),
            }),
          },
        );

        setNotice({
          message: data.message ?? "Keputusan CEO tersimpan.",
          tone: "success",
        });
        setDrawer(null);
        await refreshList(true);
        await loadDetail(activeDetail.id, true);
      } catch (error) {
        setNotice({ message: errorMessage(error), tone: "error" });
      } finally {
        setDeciding(false);
      }
    },
    [activeClientId, activeDetail, loadDetail, refreshList],
  );

  const selectSprint = useCallback((sprintId: string) => {
    setRequestedId(sprintId || null);
    setDrawer(null);
  }, []);

  const openRoom = useCallback((roomId: string) => {
    setDrawer({ kind: "room", roomId });
  }, []);

  const running =
    activeDetail?.status === "RUNNING" || activeDetail?.status === "QUEUED";
  const campaignHref = activeDetail
    ? studioCampaignHref(activeDetail)
    : null;

  if (clientsLoading) {
    return (
      <div className="space-y-4 p-4 sm:p-6">
        <Skeleton className="h-20" />
        <div className="grid gap-3 xl:grid-cols-2">
          <Skeleton className="h-64" />
          <Skeleton className="h-64" />
        </div>
        <Skeleton className="h-72" />
      </div>
    );
  }

  if (!activeClient) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <div className="max-w-md rounded-2xl border border-white/[0.08] bg-[#0d100e] p-8 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-white/[0.08] bg-white/[0.03]">
            <Icon name="office" className="h-5 w-5 text-zinc-500" />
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
            Virtual Office
            <span className="h-px w-6 bg-lime-300/30" />
          </p>
          <h1 className="mt-1.5 text-xl font-semibold tracking-tight text-zinc-50 sm:text-2xl">
            Lantai agensi yang bekerja untuk {activeClient.name}.
          </h1>
          <p className="mt-1 text-xs text-zinc-500">
            {activeClient.industry}
            <span className="mx-1.5 text-zinc-700">·</span>
            CEO memberi arahan, 9 tim AI berdebat, Manager menyusun laporan.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.02] px-2.5 py-1 text-[9px] font-medium text-zinc-400">
            <span className="h-1.5 w-1.5 rounded-full bg-lime-300" />
            Engine in-process
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.02] px-2.5 py-1 font-mono text-[9px] text-zinc-500">
            {listLoading ? "memuat riwayat" : running ? "polling 1.5s" : "idle"}
          </span>
          <span className="font-mono text-[9px] text-zinc-600">
            sync {activeDetail ? formatRelative(activeDetail.updatedAt) : "—"}
          </span>
          <button
            type="button"
            onClick={() => {
              void refreshList();
              if (selectedId) void loadDetail(selectedId, true);
            }}
            aria-label="Muat ulang data sprint"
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
          Gagal memuat riwayat sprint: {listError}
        </p>
      )}

      {detailError && (
        <p
          role="alert"
          className="mb-3 rounded-xl border border-rose-400/20 bg-rose-400/[0.06] px-3 py-2 text-[11px] text-rose-200"
        >
          Gagal memuat detail sprint: {detailError}
        </p>
      )}

      <section className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_64px_minmax(0,1fr)]">
        <CeoCommandCard
          sprints={sprints}
          selectedSprint={
            activeDetail ??
            sprints.find((sprint) => sprint.id === selectedId) ??
            null
          }
          selectedId={selectedId}
          pending={creating}
          onSelectSprint={selectSprint}
          onSubmit={handleCreate}
        />
        <FlowConnector active={running} />
        <ManagerDesk
          sprint={activeDetail}
          onOpenReport={() => setDrawer({ kind: "report" })}
        />
      </section>

      <VerticalFlow active={running} />

      <div className="office-floor rounded-2xl border border-white/[0.06] bg-[#0a0d0b] p-3 sm:p-4">
        <div className="grid gap-4 lg:grid-cols-2">
          {WINGS.map((wing) => (
            <WingSection
              key={wing}
              wing={wing}
              sprint={activeDetail}
              campaignHref={campaignHref}
              onOpenRoom={openRoom}
            />
          ))}
        </div>
        {detailLoading && (
          <p className="mt-3 text-center font-mono text-[9px] text-zinc-600">
            memuat ruangan…
          </p>
        )}
      </div>

      <OfficeInspectorDrawer
        target={drawer}
        sprint={activeDetail}
        deciding={deciding}
        onClose={() => setDrawer(null)}
        onDecide={handleDecide}
      />
    </div>
  );
}
