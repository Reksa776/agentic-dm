"use client";

import { isPipelinePolling, type AgentLog, type CampaignDetail } from "@/lib/types";
import { Icon } from "@/components/workspace/icons";

const AGENT_STYLES: Record<string, string> = {
  ORCHESTRATOR: "border-lime-300/20 bg-lime-300/[0.07] text-lime-200",
  STRATEGIST: "border-violet-400/20 bg-violet-400/[0.07] text-violet-200",
  RESEARCHER: "border-sky-400/20 bg-sky-400/[0.07] text-sky-200",
  COPYWRITER: "border-cyan-400/20 bg-cyan-400/[0.07] text-cyan-200",
  VISUAL: "border-fuchsia-400/20 bg-fuchsia-400/[0.07] text-fuchsia-200",
  CRITIC: "border-amber-400/20 bg-amber-400/[0.07] text-amber-200",
  EDITOR: "border-emerald-400/20 bg-emerald-400/[0.07] text-emerald-200",
  QUEUE: "border-white/10 bg-white/[0.04] text-zinc-300",
  PUBLISHER: "border-blue-400/20 bg-blue-400/[0.07] text-blue-200",
  ANALYTICS: "border-orange-400/20 bg-orange-400/[0.07] text-orange-200",
};

const TYPE_DOT: Record<string, string> = {
  INFO: "bg-zinc-500",
  SUCCESS: "bg-emerald-400",
  WARN: "bg-amber-400",
  WARNING: "bg-amber-400",
  ERROR: "bg-rose-400",
};

function isFallbackLog(log: AgentLog): boolean {
  if (log.meta?.fallback === true) return true;
  if (log.meta?.mode === "FALLBACK") return true;
  return /fallback/i.test(log.message);
}

function logTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "--:--";
  return date.toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function MetaChips({ meta }: { meta?: Record<string, unknown> }) {
  if (!meta) return null;
  const entries = Object.entries(meta)
    .filter(([, value]) => {
      return (
        typeof value === "string" ||
        typeof value === "number" ||
        typeof value === "boolean"
      );
    })
    .slice(0, 3);

  if (entries.length === 0) return null;

  return (
    <div className="mt-1.5 flex flex-wrap gap-1">
      {entries.map(([key, value]) => (
        <span
          key={key}
          className="rounded border border-white/[0.06] bg-black/20 px-1.5 py-0.5 font-mono text-[9px] text-zinc-500"
        >
          {key}: {String(value)}
        </span>
      ))}
    </div>
  );
}

export function AgentStream({ campaign }: { campaign: CampaignDetail }) {
  const logs = campaign.agentLogs;
  const newestFirst = [...logs].reverse();
  const researchMode =
    typeof campaign.researchData?.mode === "string"
      ? campaign.researchData.mode
      : null;
  const fallbackLogs = logs.filter(isFallbackLog);
  const hasFallback = researchMode === "FALLBACK" || fallbackLogs.length > 0;

  const revisionNotes = logs.filter(
    (log) =>
      log.agent === "CRITIC" &&
      (log.type === "WARN" ||
        log.type === "WARNING" ||
        log.type === "ERROR" ||
        /revisi/i.test(log.message)),
  );

  const score = campaign.qaScore;
  const scorePercent =
    score === null ? 0 : Math.max(0, Math.min(100, score * 10));
  const scoreColor =
    score === null
      ? "#71717a"
      : score >= 8
        ? "#d9f27d"
        : score >= 6
          ? "#fbbf24"
          : "#fb7185";

  const polling = isPipelinePolling(campaign.status);

  return (
    <aside className="flex min-w-0 flex-col gap-3">
      <section className="rounded-2xl border border-white/[0.07] bg-[#0d100e]">
        <div className="flex items-center gap-2 border-b border-white/[0.06] px-4 py-3">
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              polling ? "animate-soft-pulse bg-lime-300" : "bg-zinc-600"
            }`}
          />
          <h2 className="text-sm font-semibold text-zinc-100">
            Live Agent &amp; QA
          </h2>
          <span className="ml-auto font-mono text-[10px] text-zinc-600">
            {logs.length} log
          </span>
        </div>

        <div className="p-4">
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-500">
                QA Score
              </p>
              <p className="mt-1 flex items-baseline gap-1.5">
                <span
                  className="font-mono text-[34px] leading-none tracking-tight"
                  style={{ color: scoreColor }}
                >
                  {score === null ? "–" : score.toFixed(1)}
                </span>
                <span className="font-mono text-[11px] text-zinc-600">/ 10.0</span>
              </p>
            </div>
            <div className="text-right">
              <p className="font-mono text-lg leading-none text-zinc-200">
                {campaign.qaRevisionCount}
              </p>
              <p className="mt-1 text-[9px] uppercase leading-tight tracking-[0.12em] text-zinc-600">
                Revisi
                <br />
                otomatis
              </p>
            </div>
          </div>

          <div className="relative mt-3 h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{
                width: `${scorePercent}%`,
                backgroundColor: scoreColor,
              }}
            />
            <span
              className="absolute top-0 h-full w-px bg-white/40"
              style={{ left: "80%" }}
              title="Ambang lulus 8.0"
            />
          </div>
          <div className="mt-1.5 flex justify-between font-mono text-[9px] text-zinc-600">
            <span>0.0</span>
            <span>lulus ≥ 8.0</span>
            <span>10.0</span>
          </div>

          {campaign.status === "FAILED" && campaign.failureReason && (
            <p className="mt-3 rounded-lg border border-rose-400/25 bg-rose-400/[0.06] px-2.5 py-2 text-[10px] leading-relaxed text-rose-200">
              {campaign.failureReason}
            </p>
          )}

          {hasFallback && (
            <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-400/20 bg-amber-400/[0.05] px-2.5 py-2">
              <Icon
                name="spark"
                className="mt-0.5 h-3 w-3 shrink-0 text-amber-300"
              />
              <p className="text-[10px] leading-relaxed text-amber-200/80">
                <span className="font-semibold text-amber-200">
                  Mode fallback aktif.
                </span>{" "}
                Sebagian agen berjalan deterministik karena API eksternal tidak
                tersedia. Hasil tetap valid untuk QA dan preview.
              </p>
            </div>
          )}

          <div className="mt-3 border-t border-white/[0.06] pt-3">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-500">
              Catatan revisi
            </p>
            {revisionNotes.length === 0 ? (
              <p className="mt-1.5 text-[10px] text-zinc-600">
                Belum ada catatan revisi dari Critic.
              </p>
            ) : (
              <ul className="mt-2 space-y-1.5">
                {revisionNotes.slice(-3).map((note, index) => (
                  <li
                    key={`${note.at}-${index}`}
                    className="flex gap-2 text-[10px] leading-relaxed text-zinc-400"
                  >
                    <span className="mt-1 h-1 w-1 shrink-0 rounded-full bg-amber-400/70" />
                    <span className="min-w-0">{note.message}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>

      <section className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-white/[0.07] bg-[#0d100e]">
        <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-2.5">
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-500">
            Agent stream
          </p>
          <span className="font-mono text-[9px] text-zinc-600">
            terbaru di atas
          </span>
        </div>

        <div className="max-h-[440px] flex-1 overflow-y-auto p-3">
          {newestFirst.length === 0 ? (
            <p className="px-1 py-6 text-center text-[11px] text-zinc-600">
              Belum ada aktivitas agen.
            </p>
          ) : (
            <ol className="relative space-y-3 border-l border-white/[0.06] pl-3">
              {newestFirst.map((log, index) => {
                const fallback = isFallbackLog(log);
                return (
                  <li
                    key={`${log.at}-${index}`}
                    className={`relative rounded-lg border px-2.5 py-2 ${
                      fallback
                        ? "border-amber-400/15 bg-amber-400/[0.03]"
                        : "border-white/[0.05] bg-white/[0.015]"
                    }`}
                  >
                    <span
                      className={`absolute -left-[17px] top-3 h-1.5 w-1.5 rounded-full ring-2 ring-[#0d100e] ${
                        TYPE_DOT[log.type] ?? "bg-zinc-500"
                      }`}
                    />
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[9px] font-semibold tracking-wide ${
                          AGENT_STYLES[log.agent] ??
                          "border-white/10 bg-white/[0.04] text-zinc-300"
                        }`}
                      >
                        {log.agent}
                      </span>
                      {fallback && (
                        <span className="rounded border border-amber-400/25 bg-amber-400/10 px-1.5 py-0.5 text-[8px] font-semibold uppercase tracking-wide text-amber-200">
                          Fallback
                        </span>
                      )}
                      <span className="ml-auto font-mono text-[9px] text-zinc-600">
                        {logTime(log.at)}
                      </span>
                    </div>
                    <p className="mt-1.5 text-[11px] leading-relaxed text-zinc-300">
                      {log.message}
                    </p>
                    <MetaChips meta={log.meta} />
                  </li>
                );
              })}
            </ol>
          )}
        </div>

        {polling && (
          <div className="flex items-center gap-2 border-t border-white/[0.06] px-4 py-2 text-[10px] text-zinc-500">
            <span className="h-2.5 w-2.5 animate-spin rounded-full border border-lime-300/30 border-t-lime-300" />
            Polling tiap 2 detik sampai READY / FAILED
          </div>
        )}
      </section>
    </aside>
  );
}
