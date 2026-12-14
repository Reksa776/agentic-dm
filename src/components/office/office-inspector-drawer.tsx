"use client";

import { useEffect, useState } from "react";
import { formatRelative } from "@/lib/format";
import {
  readinessTone,
  SCOPE_LABELS,
  SPRINT_STATUS_LABELS,
  SPRINT_STATUS_STYLES,
  studioCampaignHref,
  type SprintDeliverable,
  type SprintDetail,
  type SprintRoom,
  type SprintTranscript,
} from "@/lib/office";
import { Icon } from "@/components/workspace/icons";
import { ROOM_BY_ID, WING_LABELS } from "./office-config";

export type InspectorTarget =
  | { kind: "room"; roomId: string }
  | { kind: "report" }
  | null;

type Props = {
  target: InspectorTarget;
  sprint: SprintDetail | null;
  deciding: boolean;
  onClose: () => void;
  onDecide: (
    decision: "APPROVE" | "REVISE",
    feedback?: string,
  ) => void | Promise<void>;
};

const SEVERITY_STYLES: Record<string, string> = {
  HIGH: "border-rose-400/30 bg-rose-400/10 text-rose-200",
  MEDIUM: "border-amber-400/25 bg-amber-400/10 text-amber-200",
  LOW: "border-white/[0.1] bg-white/[0.03] text-zinc-400",
};

const VERDICT_STYLES: Record<string, string> = {
  KEEP: "border-emerald-400/25 bg-emerald-400/10 text-emerald-200",
  REVISE: "border-amber-400/25 bg-amber-400/10 text-amber-200",
  REJECT: "border-rose-400/30 bg-rose-400/10 text-rose-200",
};

const RISK_STYLES: Record<string, string> = {
  LOW: "border-emerald-400/25 bg-emerald-400/10 text-emerald-200",
  MEDIUM: "border-amber-400/25 bg-amber-400/10 text-amber-200",
  HIGH: "border-rose-400/30 bg-rose-400/10 text-rose-200",
};

const DECIDABLE = "AWAITING_CEO_APPROVAL";
const REVISABLE = [
  "AWAITING_CEO_APPROVAL",
  "APPROVED_EXECUTING",
  "COMPLETED",
  "FAILED",
];

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-500">
      {children}
    </p>
  );
}

function StudioLinkCard({ sprint }: { sprint: SprintDetail }) {
  const href = studioCampaignHref(sprint);
  if (!href) return null;

  return (
    <a
      href={href}
      className="group flex items-center gap-3 rounded-xl border border-emerald-400/30 bg-emerald-400/[0.07] p-3 transition hover:border-emerald-400/50 hover:bg-emerald-400/[0.12]"
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-emerald-400/25 bg-emerald-400/10 text-[15px]">
        🎬
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[11px] font-semibold text-emerald-100">
          Buka Campaign di Studio Lab →
        </span>
        <span className="mt-0.5 block text-[10px] leading-relaxed text-emerald-200/70">
          PNG 1080×1350 hasil render sudah tersedia untuk preview WhatsApp
          maupun publish Instagram.
        </span>
      </span>
    </a>
  );
}

function AgentBlock({
  emoji,
  name,
  role,
  at,
  children,
}: {
  emoji: string;
  name: string;
  role: string;
  at?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-white/[0.07] bg-white/[0.018] p-3">
      <div className="flex items-center gap-2">
        <span className="flex h-6 w-6 items-center justify-center rounded-md border border-white/[0.08] bg-black/30 text-[12px]">
          {emoji}
        </span>
        <div className="min-w-0">
          <p className="truncate text-[11px] font-medium text-zinc-200">
            {name}
          </p>
          <p className="text-[9px] uppercase tracking-[0.12em] text-zinc-600">
            {role}
          </p>
        </div>
        {at && (
          <span className="ml-auto shrink-0 font-mono text-[9px] text-zinc-600">
            {formatRelative(at)}
          </span>
        )}
      </div>
      <div className="mt-2.5 space-y-2.5">{children}</div>
    </div>
  );
}

function DeliverableList({
  deliverables,
}: {
  deliverables: SprintDeliverable[];
}) {
  if (deliverables.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-white/[0.07] px-3 py-2.5 text-[11px] text-zinc-500">
        Belum ada deliverable di ruangan ini.
      </p>
    );
  }

  return (
    <div className="space-y-2">
      {deliverables.map((deliverable, index) => (
        <details
          key={`${deliverable.title}-${index}`}
          className="group rounded-lg border border-white/[0.07] bg-[#090b0a] open:border-white/[0.12]"
        >
          <summary className="flex cursor-pointer list-none items-start gap-2 p-2.5">
            <span className="mt-0.5 shrink-0 rounded border border-lime-300/20 bg-lime-300/[0.07] px-1.5 py-0.5 font-mono text-[8px] uppercase tracking-wide text-lime-300/90">
              {deliverable.type.replaceAll("_", " ")}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[11px] font-medium leading-snug text-zinc-200">
                {deliverable.title}
              </span>
              <span className="mt-0.5 block text-[10px] leading-relaxed text-zinc-500">
                {deliverable.summary}
              </span>
            </span>
            <span className="mt-1 shrink-0 text-[10px] text-zinc-600 transition group-open:rotate-180">
              ▾
            </span>
          </summary>
          <div className="border-t border-white/[0.06] px-2.5 py-2.5">
            <pre className="whitespace-pre-wrap break-words font-sans text-[11px] leading-relaxed text-zinc-400">
              {deliverable.body}
            </pre>
            {deliverable.metric && (
              <p className="mt-2 font-mono text-[9px] uppercase tracking-wide text-zinc-600">
                Metrik: {deliverable.metric}
              </p>
            )}
          </div>
        </details>
      ))}
    </div>
  );
}

function TriadTimeline({ transcript }: { transcript: SprintTranscript }) {
  if (transcript.kind !== "TRIAD") return null;

  const optionsById = new Map(
    transcript.ideator.options.map((option) => [option.id, option]),
  );

  return (
    <div className="space-y-3">
      <AgentBlock
        emoji="💡"
        name={transcript.ideator.agentName}
        role="Pembuat Ide"
        at={transcript.ideator.at}
      >
        {transcript.ideator.options.map((option) => (
          <div
            key={option.id}
            className="rounded-lg border border-white/[0.06] bg-black/20 p-2.5"
          >
            <div className="flex items-baseline gap-2">
              <span className="shrink-0 font-mono text-[9px] text-zinc-600">
                {option.id}
              </span>
              <p className="text-[11px] font-medium leading-snug text-zinc-200">
                {option.title}
              </p>
            </div>
            <p className="mt-1 text-[10px] leading-relaxed text-zinc-500">
              {option.summary}
            </p>
            <p className="mt-1 text-[10px] leading-relaxed text-zinc-600">
              <span className="text-zinc-500">Alasan:</span> {option.rationale}
            </p>
            <p className="mt-0.5 text-[10px] leading-relaxed text-zinc-600">
              <span className="text-zinc-500">Dampak:</span>{" "}
              {option.expectedImpact}
            </p>
          </div>
        ))}
        <p className="rounded-lg border border-lime-300/15 bg-lime-300/[0.04] px-2.5 py-2 text-[10px] leading-relaxed text-lime-100/80">
          <span className="font-medium">Rekomendasi: </span>
          {transcript.ideator.recommendation}
        </p>
      </AgentBlock>

      <AgentBlock
        emoji="🛡️"
        name={transcript.challenger.agentName}
        role="Pembantah"
        at={transcript.challenger.at}
      >
        {transcript.challenger.challenges.map((challenge) => (
          <div
            key={challenge.optionId}
            className="rounded-lg border border-white/[0.06] bg-black/20 p-2.5"
          >
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono text-[9px] text-zinc-600">
                {challenge.optionId}
              </span>
              <span className="min-w-0 flex-1 truncate text-[10px] text-zinc-400">
                {optionsById.get(challenge.optionId)?.title ?? "Opsi"}
              </span>
              <span
                className={`rounded-full border px-1.5 py-0.5 text-[8px] font-medium uppercase tracking-wide ${
                  VERDICT_STYLES[challenge.verdict]
                }`}
              >
                {challenge.verdict}
              </span>
              <span
                className={`rounded-full border px-1.5 py-0.5 text-[8px] font-medium uppercase tracking-wide ${
                  SEVERITY_STYLES[challenge.severity]
                }`}
              >
                {challenge.severity}
              </span>
            </div>
            <ul className="mt-1.5 space-y-1">
              {challenge.weakPoints.map((point) => (
                <li
                  key={point}
                  className="flex gap-1.5 text-[10px] leading-relaxed text-zinc-500"
                >
                  <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-rose-400/70" />
                  {point}
                </li>
              ))}
            </ul>
            {challenge.riskIfShipped && (
              <p className="mt-1.5 text-[10px] leading-relaxed text-rose-200/60">
                Jika tetap jalan: {challenge.riskIfShipped}
              </p>
            )}
          </div>
        ))}
        <p className="rounded-lg border border-rose-400/15 bg-rose-400/[0.04] px-2.5 py-2 text-[10px] leading-relaxed text-rose-100/70">
          <span className="font-medium">Keberatan utama: </span>
          {transcript.challenger.overallConcern}
        </p>
      </AgentBlock>

      <AgentBlock
        emoji="⚖️"
        name={transcript.synthesizer.agentName}
        role="Kesimpulan"
        at={transcript.synthesizer.at}
      >
        <div>
          <p className="text-[12px] font-medium leading-snug text-zinc-100">
            {transcript.synthesizer.finalTitle}
          </p>
          <p className="mt-1 text-[10px] leading-relaxed text-zinc-500">
            {transcript.synthesizer.finalSummary}
          </p>
        </div>
        <div className="rounded-lg border border-white/[0.06] bg-black/20 p-2.5">
          <p className="text-[10px] leading-relaxed text-zinc-500">
            <span className="text-zinc-300">Alasan keputusan: </span>
            {transcript.synthesizer.rationale}
          </p>
          <p className="mt-1.5 text-[10px] leading-relaxed text-zinc-500">
            <span className="text-zinc-300">Jawaban atas bantahan: </span>
            {transcript.synthesizer.challengeResolution}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="font-mono text-[9px] uppercase tracking-wide text-zinc-600">
            Keyakinan
          </span>
          <span className="h-1 flex-1 overflow-hidden rounded-full bg-white/[0.06]">
            <span
              className="block h-full rounded-full bg-lime-300/80"
              style={{
                width: `${Math.round(
                  transcript.synthesizer.confidence * 100,
                )}%`,
              }}
            />
          </span>
          <span className="font-mono text-[9px] text-zinc-500">
            {Math.round(transcript.synthesizer.confidence * 100)}%
          </span>
        </div>
        {transcript.synthesizer.remainingRisks.length > 0 && (
          <ul className="space-y-1">
            {transcript.synthesizer.remainingRisks.map((risk) => (
              <li
                key={risk}
                className="flex gap-1.5 text-[10px] leading-relaxed text-zinc-600"
              >
                <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-amber-400/70" />
                {risk}
              </li>
            ))}
          </ul>
        )}
      </AgentBlock>
    </div>
  );
}

function LinearTimeline({ transcript }: { transcript: SprintTranscript }) {
  if (transcript.kind !== "LINEAR") return null;

  return (
    <div className="space-y-3">
      {transcript.steps.map((step) => (
        <AgentBlock
          key={step.agentId}
          emoji={step.agentId === "uploader_solo" ? "🚀" : "✍️"}
          name={step.agentName}
          role={step.role}
          at={step.at}
        >
          <p className="text-[11px] font-medium text-zinc-200">
            {step.headline}
          </p>
          <p className="text-[10px] leading-relaxed text-zinc-500">
            {step.body}
          </p>
        </AgentBlock>
      ))}
    </div>
  );
}

function RoomBody({
  room,
  roomId,
  sprint,
}: {
  room: SprintRoom | null;
  roomId: string;
  sprint: SprintDetail | null;
}) {
  const config = ROOM_BY_ID[roomId];

  if (!config) {
    return (
      <p className="text-[11px] text-zinc-500">Ruangan tidak dikenali.</p>
    );
  }

  if (!room) {
    return (
      <div className="space-y-3">
        <div className="rounded-xl border border-dashed border-white/[0.08] p-4">
          <p className="text-[11px] font-medium text-zinc-300">
            Ruangan belum dijalankan
          </p>
          <p className="mt-1 text-[10px] leading-relaxed text-zinc-500">
            Kirim arahan dari Ruang CEO. Operations Manager akan mengerahkan
            divisi ini bila masuk cakupan sprint, lalu transkrip debat muncul di
            sini.
          </p>
        </div>
        <div>
          <SectionLabel>Karyawan AI</SectionLabel>
          <div className="mt-1.5 grid gap-1.5">
            {config.agents.map((agent) => (
              <div
                key={agent.id}
                className="flex items-center gap-2 rounded-lg border border-white/[0.05] bg-white/[0.015] px-2.5 py-1.5"
              >
                <span className="flex h-6 w-6 items-center justify-center rounded-full border border-white/[0.08] bg-white/[0.03] text-[8px] font-semibold text-zinc-400">
                  {agent.name
                    .split(/\s+/)
                    .slice(0, 2)
                    .map((part) => part[0]?.toUpperCase() ?? "")
                    .join("")}
                </span>
                <span className="text-[11px] text-zinc-300">{agent.name}</span>
                <span className="ml-auto font-mono text-[9px] text-zinc-600">
                  standby
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="rounded-full border border-white/[0.08] bg-white/[0.02] px-2 py-0.5 text-[9px] font-medium uppercase tracking-wide text-zinc-400">
          {room.kind}
        </span>
        {room.approval === "APPROVED" && (
          <span className="rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2 py-0.5 text-[9px] font-medium uppercase tracking-wide text-emerald-200">
            Disetujui CEO
          </span>
        )}
        <span
          className={`rounded-full border px-2 py-0.5 text-[9px] font-medium uppercase tracking-wide ${
            room.status === "COMPLETED"
              ? "border-emerald-400/25 bg-emerald-400/10 text-emerald-200"
              : room.status === "WORKING"
                ? "border-lime-300/30 bg-lime-300/10 text-lime-200"
                : room.status === "FAILED"
                  ? "border-rose-400/30 bg-rose-400/10 text-rose-200"
                  : "border-white/[0.08] bg-white/[0.02] text-zinc-500"
          }`}
        >
          {room.status}
        </span>
        {room.mode && (
          <span
            className="rounded-full border border-white/[0.08] bg-white/[0.02] px-2 py-0.5 font-mono text-[9px] text-zinc-500"
            title={room.fallbackReason ?? room.llm ?? undefined}
          >
            {room.mode}
            {room.llm ? ` · ${room.llm}` : ""}
          </span>
        )}
        {room.confidence !== null && (
          <span className="ml-auto font-mono text-[9px] text-zinc-600">
            confidence {Math.round(room.confidence * 100)}%
          </span>
        )}
      </div>

      {room.error && (
        <p className="rounded-lg border border-rose-400/20 bg-rose-400/[0.05] px-2.5 py-2 text-[10px] leading-relaxed text-rose-200">
          {room.error}
        </p>
      )}

      {room.fallbackReason && (
        <p className="rounded-lg border border-amber-400/15 bg-amber-400/[0.04] px-2.5 py-2 text-[10px] leading-relaxed text-amber-200/80">
          Mode fallback deterministik: {room.fallbackReason}
        </p>
      )}

      {room.transcript ? (
        <div>
          <SectionLabel>
            {room.transcript.kind === "TRIAD"
              ? "Timeline debat 3 arah"
              : "Alur kerja ruangan"}
          </SectionLabel>
          <div className="mt-2">
            {room.transcript.kind === "TRIAD" ? (
              <TriadTimeline transcript={room.transcript} />
            ) : (
              <LinearTimeline transcript={room.transcript} />
            )}
          </div>
        </div>
      ) : room.status === "PENDING" ? (
        <p className="rounded-lg border border-dashed border-white/[0.07] px-3 py-2.5 text-[11px] text-zinc-500">
          Ruangan menunggu giliran. Transkrip akan muncul saat agen mulai
          bekerja.
        </p>
      ) : null}

      <div>
        <SectionLabel>Deliverable ruangan</SectionLabel>
        <div className="mt-2">
          <DeliverableList deliverables={room.deliverables} />
        </div>
      </div>

      {roomId === "upload" && sprint && sprint.linkedCampaignId && (
        <StudioLinkCard sprint={sprint} />
      )}
    </div>
  );
}

function ReportBody({ sprint }: { sprint: SprintDetail | null }) {
  const report = sprint?.managerReport ?? null;

  if (!sprint || !report) {
    return (
      <div className="rounded-xl border border-dashed border-white/[0.08] p-4">
        <p className="text-[11px] font-medium text-zinc-300">
          Laporan belum tersedia
        </p>
        <p className="mt-1 text-[10px] leading-relaxed text-zinc-500">
          Operations Manager sedang mengompilasi hasil divisi. Badge laporan
          akan berdenyut saat Executive Report siap di-ACC.
        </p>
      </div>
    );
  }

  const tone = readinessTone(report.readinessScore);

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-white/[0.08] bg-gradient-to-b from-white/[0.04] to-transparent p-3.5">
        <div className="flex items-end justify-between gap-3">
          <div>
            <SectionLabel>Skor kesiapan</SectionLabel>
            <p className="mt-1 font-mono text-3xl leading-none text-zinc-50">
              {report.readinessScore.toFixed(1)}
              <span className="text-sm text-zinc-600">/10</span>
            </p>
            <p className={`mt-1 text-[10px] font-medium ${tone.text}`}>
              {tone.label}
            </p>
          </div>
          <span
            className={`rounded-full border px-2 py-0.5 text-[9px] font-medium uppercase tracking-wide ${
              RISK_STYLES[report.riskAssessment.level]
            }`}
          >
            risiko {report.riskAssessment.level}
          </span>
        </div>
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
          <div
            className={`h-full rounded-full ${tone.bar}`}
            style={{ width: `${(report.readinessScore / 10) * 100}%` }}
          />
        </div>
        <p className="mt-2 font-mono text-[9px] text-zinc-600">
          {SCOPE_LABELS[report.scope]} · {report.plannedRooms.length} ruangan ·{" "}
          {report.mode}
        </p>
      </div>

      {sprint.linkedCampaignId && <StudioLinkCard sprint={sprint} />}

      <div>
        <SectionLabel>Executive summary</SectionLabel>
        <p className="mt-1.5 text-[11px] leading-relaxed text-zinc-300">
          {report.executiveSummary}
        </p>
      </div>

      {report.keyDebateHighlights.length > 0 && (
        <div>
          <SectionLabel>Poin debat penting</SectionLabel>
          <div className="mt-2 space-y-2">
            {report.keyDebateHighlights.map((highlight) => (
              <div
                key={highlight.teamId}
                className="rounded-lg border border-white/[0.07] bg-white/[0.018] p-2.5"
              >
                <p className="text-[10px] font-semibold uppercase tracking-wide text-lime-300/80">
                  {highlight.teamName}
                </p>
                <p className="mt-1 text-[10px] leading-relaxed text-zinc-400">
                  <span className="text-zinc-500">Diusulkan: </span>
                  {highlight.contestedIdea}
                </p>
                <p className="mt-0.5 text-[10px] leading-relaxed text-rose-200/60">
                  <span className="text-rose-300/70">Dibantah: </span>
                  {highlight.challenge}
                </p>
                <p className="mt-0.5 text-[10px] leading-relaxed text-emerald-200/70">
                  <span className="text-emerald-300/70">Kesimpulan: </span>
                  {highlight.resolution}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      <div>
        <SectionLabel>
          Deliverable siap eksekusi ({report.deliverables.length})
        </SectionLabel>
        <div className="mt-2 space-y-1.5">
          {report.deliverables.map((deliverable, index) => (
            <div
              key={`${deliverable.teamId}-${deliverable.title}-${index}`}
              className="rounded-lg border border-white/[0.06] bg-[#090b0a] px-2.5 py-2"
            >
              <p className="text-[11px] font-medium leading-snug text-zinc-200">
                {deliverable.title}
              </p>
              <p className="mt-0.5 text-[10px] leading-relaxed text-zinc-500">
                {deliverable.summary}
              </p>
              <p className="mt-1 font-mono text-[8px] uppercase tracking-wide text-zinc-600">
                {deliverable.teamName} ·{" "}
                {deliverable.type.replaceAll("_", " ")}
              </p>
            </div>
          ))}
        </div>
      </div>

      <div>
        <SectionLabel>Risiko & catatan</SectionLabel>
        <ul className="mt-1.5 space-y-1">
          {report.riskAssessment.notes.map((note) => (
            <li
              key={note}
              className="flex gap-1.5 text-[10px] leading-relaxed text-zinc-500"
            >
              <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-amber-400/70" />
              {note}
            </li>
          ))}
        </ul>
        <p className="mt-2 rounded-lg border border-lime-300/15 bg-lime-300/[0.04] px-2.5 py-2 text-[10px] leading-relaxed text-lime-100/80">
          <span className="font-medium">Langkah berikutnya: </span>
          {report.recommendedNextStep}
        </p>
      </div>

      {sprint.ceoFeedback && (
        <div className="rounded-lg border border-amber-400/20 bg-amber-400/[0.05] px-2.5 py-2">
          <p className="text-[9px] font-semibold uppercase tracking-wide text-amber-300/80">
            Catatan CEO terakhir
          </p>
          <p className="mt-1 text-[10px] leading-relaxed text-amber-100/80">
            {sprint.ceoFeedback}
          </p>
        </div>
      )}

    </div>
  );
}

function ReportDecisionPanel({
  sprint,
  deciding,
  onDecide,
}: {
  sprint: SprintDetail;
  deciding: boolean;
  onDecide: (
    decision: "APPROVE" | "REVISE",
    feedback?: string,
  ) => void | Promise<void>;
}) {
  const [feedback, setFeedback] = useState("");
  const canApprove = sprint.status === DECIDABLE;
  const canRevise = REVISABLE.includes(sprint.status);
  const feedbackTooShort = feedback.trim().length < 10;

  return (
    <footer className="border-t border-white/[0.06] bg-[#090b0a] px-4 py-3">
      <label className="block">
        <span className="text-[9px] font-semibold uppercase tracking-[0.16em] text-zinc-500">
          Catatan revisi (opsional)
        </span>
        <textarea
          value={feedback}
          onChange={(event) => setFeedback(event.target.value)}
          rows={2}
          maxLength={2_000}
          placeholder="Contoh: Kurangi klaim berlebihan dan tonjolkan bukti proses lokal."
          className="mt-1 w-full resize-none rounded-lg border border-white/[0.08] bg-[#0b0e0c] px-2.5 py-2 text-[11px] leading-relaxed text-zinc-200 outline-none transition placeholder:text-zinc-600 focus:border-lime-300/40"
        />
      </label>

      {!canApprove && (
        <p className="mt-1.5 text-[10px] leading-relaxed text-zinc-500">
          {sprint.status === "APPROVED_EXECUTING" ||
          sprint.status === "COMPLETED"
            ? "Sprint sudah di-ACC. Anda masih bisa mengirim revisi untuk menjalankan ulang divisi."
            : sprint.status === "FAILED"
              ? "Sprint gagal. Kirim catatan revisi agar Manager menjalankan ulang seluruh divisi."
              : "ACC tersedia saat laporan menunggu keputusan CEO."}
        </p>
      )}

      <div className="mt-2 flex gap-2">
        <button
          type="button"
          disabled={deciding || !canApprove}
          onClick={() => void onDecide("APPROVE")}
          className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-[11px] font-semibold transition ${
            canApprove
              ? "bg-lime-300 text-[#0b0e0c] hover:bg-lime-200"
              : "cursor-not-allowed bg-white/[0.06] text-zinc-500"
          }`}
        >
          {deciding ? (
            <span className="h-3 w-3 animate-spin rounded-full border-2 border-[#0b0e0c]/30 border-t-[#0b0e0c]" />
          ) : (
            <Icon name="check" className="h-3.5 w-3.5" />
          )}
          ACC & Jalankan Eksekusi
        </button>
        <button
          type="button"
          disabled={deciding || !canRevise || feedbackTooShort}
          onClick={() => void onDecide("REVISE", feedback.trim())}
          className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-amber-400/30 px-2.5 py-2 text-[10px] font-medium text-amber-200 transition hover:bg-amber-400/10 disabled:cursor-not-allowed disabled:border-white/[0.07] disabled:text-zinc-600"
        >
          Kembalikan dengan Catatan Revisi
        </button>
      </div>
      <p className="mt-1.5 text-[9px] leading-relaxed text-zinc-600">
        Revisi membutuhkan minimal 10 karakter. ACC langsung membuat campaign di
        Studio Lab, merender PNG 1080×1350, lalu menautkannya ke /studio.
      </p>
    </footer>
  );
}

export function OfficeInspectorDrawer({
  target,
  sprint,
  deciding,
  onClose,
  onDecide,
}: Props) {
  useEffect(() => {
    if (!target) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [target, onClose]);

  if (!target) return null;

  const isReport = target.kind === "report";
  const room = isReport ? null : sprint?.departmentStates[target.roomId] ?? null;
  const config = isReport ? null : ROOM_BY_ID[target.roomId];

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <button
        type="button"
        aria-label="Tutup panel"
        onClick={onClose}
        className="absolute inset-0 cursor-default bg-black/60 backdrop-blur-[2px]"
      />

      <aside
        role="dialog"
        aria-modal="true"
        aria-label={
          isReport ? "CEO Executive Report" : `Inspector ${config?.name ?? "ruangan"}`
        }
        className="animate-drawer-in relative flex h-full w-full max-w-[540px] flex-col border-l border-white/[0.08] bg-[#0b0e0c] shadow-2xl shadow-black/60"
      >
        <header className="flex items-start gap-3 border-b border-white/[0.06] px-4 py-3.5">
          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.03] text-[16px]">
            {isReport ? "🗂️" : config?.icon ?? "🏢"}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[9px] font-semibold uppercase tracking-[0.18em] text-lime-300/70">
              {isReport ? "AI Operations Manager" : WING_LABELS[room?.wing ?? config?.wing ?? "SOCIAL"]}
            </p>
            <h2 className="mt-0.5 truncate text-sm font-semibold tracking-tight text-zinc-100">
              {isReport ? "CEO Executive Report" : config?.name ?? "Ruangan"}
            </h2>
            <p className="mt-0.5 truncate text-[10px] text-zinc-500">
              {isReport
                ? sprint
                  ? `${SPRINT_STATUS_LABELS[sprint.status]} · ${SCOPE_LABELS[sprint.sprintScope]}`
                  : "Belum ada sprint dipilih"
                : config?.detail}
            </p>
          </div>
          {sprint && (
            <span
              className={`shrink-0 rounded-full border px-2 py-0.5 text-[9px] font-medium ${
                SPRINT_STATUS_STYLES[sprint.status]
              }`}
            >
              {SPRINT_STATUS_LABELS[sprint.status]}
            </span>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup panel"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-white/[0.07] text-zinc-500 transition hover:border-white/20 hover:text-zinc-200"
          >
            <Icon name="close" className="h-3.5 w-3.5" />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
          {isReport ? (
            <ReportBody sprint={sprint} />
          ) : (
            <RoomBody room={room} roomId={target.roomId} sprint={sprint} />
          )}
        </div>

        {isReport && sprint && (
          <ReportDecisionPanel
            key={`${sprint.id}-${sprint.status}`}
            sprint={sprint}
            deciding={deciding}
            onDecide={onDecide}
          />
        )}
      </aside>
    </div>
  );
}
