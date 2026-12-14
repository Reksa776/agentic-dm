/**
 * Linear teams: the Copywriter desk (solo) and Seller Optimization (pair).
 *
 * Unlike the Debate Triad, these rooms do not debate — they produce, then (for
 * the pair) the second agent reviews the first one's work. Same LLM +
 * deterministic fallback contract as the triad so the floorplan can render both.
 */
import { generateObject } from "ai";
import type { ClientContext } from "../context";
import { describeLlm, llmAbortSignal, resolveLlm } from "../llm";
import { buildFallbackDeliverables, firstSentence } from "./deliverables";
import type { TeamDefinition } from "./roster";
import {
  LinearAgentOutputSchema,
  type Deliverable,
  type LinearTranscript,
  type LinearStep,
} from "./schemas";

export type LinearPhase = "DRAFT" | "REVIEW";

export type LinearProgressHandler = (progress: {
  phase: LinearPhase;
  activeAgentId: string;
}) => Promise<void> | void;

export type LinearResult = {
  transcript: LinearTranscript;
  deliverables: Deliverable[];
  confidence: number;
  mode: "LLM" | "FALLBACK";
  llm: string | null;
  fallbackReason: string | null;
};

function clip(value: string, max: number): string {
  const text = value.trim();
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(1, max - 1)).trim()}…`;
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : "Panggilan LLM gagal";
}

function fallbackStep(args: {
  team: TeamDefinition;
  ctx: ClientContext;
  agentName: string;
  index: number;
  directive: string;
  previous: LinearStep[];
}): { headline: string; body: string; deliverables: Deliverable[] } {
  const { team, ctx, agentName, index, directive, previous } = args;
  const seed = team.fallbackSeeds[index % team.fallbackSeeds.length] ?? team.focus;

  const base = buildFallbackDeliverables({
    team,
    ctx,
    title: seed,
    directive,
  });

  const deliverables = base.map((deliverable, deliverableIndex) => ({
    ...deliverable,
    title: clip(`${agentName} — ${deliverable.title}`, 200),
    summary:
      index === 0
        ? deliverable.summary
        : clip(
            `${deliverable.summary} Direview untuk kesiapan konversi.`,
            2_000,
          ),
    body:
      index === 0
        ? deliverable.body
        : [
            deliverable.body,
            "",
            "CATATAN REVIEW KONVERSI",
            `- Cek ulang ${team.metricFocus.toLowerCase()}: pastikan setiap klaim punya bukti di etalase.`,
            "- Pastikan harga, varian, dan stok konsisten dengan halaman toko.",
            `- Prioritas pertama: ${(previous[0]?.headline ?? seed).toLowerCase()}.`,
          ].join("\n"),
    ...(deliverableIndex === 0 ? {} : {}),
  }));

  return {
    headline: clip(
      index === 0
        ? `Draft ${team.name} — ${seed}`
        : `Validasi ${team.name} — ${firstSentence(previous[0]?.headline ?? seed, 90)}`,
      200,
    ),
    body: clip(
      index === 0
        ? `Rencana kerja ${team.name} untuk arahan CEO. Fokus metrik: ${team.metricFocus}. Semua langkah bisa dieksekusi dalam sprint ini.`
        : `Hasil draft ${agentName} divalidasi terhadap Brand DNA dan kesiapan eksekusi. Perbaikan utama sudah ditambahkan; keputusan akhir tetap di tangan CEO.`,
      4_000,
    ),
    deliverables,
  };
}

export async function runLinearTeam(args: {
  team: TeamDefinition;
  ctx: ClientContext;
  directive: string;
  ceoFeedback?: string | null;
  onProgress?: LinearProgressHandler;
}): Promise<LinearResult> {
  const { team, ctx, directive } = args;
  const resolution = resolveLlm();
  const runtime = resolution.runtime;
  const fallbackReasons: string[] = [];
  let usedLlm: string | null = null;
  const steps: LinearStep[] = [];

  const feedbackLine = args.ceoFeedback
    ? `Catatan revisi CEO yang WAJIB ditanggapi: ${args.ceoFeedback}`
    : "Ini sprint pertama untuk arahan ini.";

  for (const [index, agent] of team.agents.entries()) {
    const phase: LinearPhase = index === 0 ? "DRAFT" : "REVIEW";
    await args.onProgress?.({ phase, activeAgentId: agent.id });

    let output: { headline: string; body: string; deliverables: Deliverable[] };

    if (!runtime) {
      if (index === 0) fallbackReasons.push(resolution.reason);
      output = fallbackStep({
        team,
        ctx,
        agentName: agent.name,
        index,
        directive,
        previous: steps,
      });
    } else {
      try {
        const { object } = await generateObject({
          model: runtime.model,
          schema: LinearAgentOutputSchema,
          system: [
            agent.systemPrompt,
            `Kamu anggota tim "${team.name}" dengan fokus: ${team.focus}.`,
            "Selalu jawab dalam Bahasa Indonesia.",
          ].join(" "),
          prompt: [
            `Brand DNA: ${JSON.stringify({
              name: ctx.client.name,
              industry: ctx.client.industry,
              toneOfVoice: ctx.client.toneOfVoice,
              targetAudience: ctx.client.targetAudience,
              bannedWords: ctx.client.bannedWords,
              products: ctx.client.products,
              winningPatterns: ctx.winningPatterns,
            })}`,
            `Arahan CEO: ${directive}`,
            feedbackLine,
            steps.length > 0
              ? `Pekerjaan agen sebelumnya: ${JSON.stringify(steps)}`
              : "Kamu agen pertama di ruangan ini.",
            `Hasilkan headline, body, dan 1–3 deliverables dengan type "${team.deliverableType}".`,
            `Deliverable harus konkret dan mendorong ${team.metricFocus}; jangan mengarang angka.`,
          ].join("\n"),
          abortSignal: llmAbortSignal(),
        });
        usedLlm = describeLlm(runtime);
        output = LinearAgentOutputSchema.parse(object);
      } catch (error) {
        fallbackReasons.push(`Agen ${agent.id} fallback: ${message(error)}`);
        output = fallbackStep({
          team,
          ctx,
          agentName: agent.name,
          index,
          directive,
          previous: steps,
        });
      }
    }

    steps.push({
      agentId: agent.id,
      agentName: agent.name,
      role: agent.duty,
      at: new Date().toISOString(),
      headline: output.headline,
      body: output.body,
      deliverables: output.deliverables,
    });
  }

  const transcript: LinearTranscript = { kind: "LINEAR", steps };
  const lastStep = steps[steps.length - 1];
  const deliverables = lastStep?.deliverables ?? [];

  return {
    transcript,
    deliverables,
    confidence: 0.62,
    mode: fallbackReasons.length > 0 ? "FALLBACK" : "LLM",
    llm: usedLlm,
    fallbackReason:
      fallbackReasons.length > 0
        ? clip(fallbackReasons.join(" | "), 500)
        : null,
  };
}
