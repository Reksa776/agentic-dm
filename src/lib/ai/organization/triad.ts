/**
 * Adversarial Debate Triad engine.
 *
 * Three sequential employees per strategic team:
 *   1. Proposer / Ideator   → 3–4 grounded options
 *   2. Challenger           → attacks every option (devil's advocate)
 *   3. Synthesizer          → locks exactly one decision + deliverables
 *
 * Each step is a separate `generateObject` call with its own Zod schema. If the
 * LLM is unavailable (or returns an unusable decision) the whole step falls back
 * to deterministic output derived from Brand DNA, so a sprint never dead-ends.
 */
import { generateObject } from "ai";
import type { ClientContext } from "../context";
import { pickProduct, sanitizeBannedWords } from "../brand-rules";
import { describeLlm, llmAbortSignal, resolveLlm } from "../llm";
import { buildFallbackDeliverables, firstSentence } from "./deliverables";
import type { AgentDefinition, TeamDefinition } from "./roster";
import {
  ChallengerOutputSchema,
  ProposerOutputSchema,
  TriadDecisionSchema,
  type Challenge,
  type ChallengerOutput,
  type DebateOption,
  type Deliverable,
  type ProposerOutput,
  type TriadDecision,
  type TriadTranscript,
} from "./schemas";

export type TriadPhase = "IDEATION" | "CHALLENGE" | "SYNTHESIS";

export type TriadProgressHandler = (progress: {
  phase: TriadPhase;
  activeAgentId: string;
}) => Promise<void> | void;

export type TriadResult = {
  transcript: TriadTranscript;
  decision: TriadDecision;
  deliverables: Deliverable[];
  confidence: number;
  mode: "LLM" | "FALLBACK";
  llm: string | null;
  fallbackReason: string | null;
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function clip(value: string, max: number): string {
  const text = value.trim();
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(1, max - 1)).trim()}…`;
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : "Panggilan LLM gagal";
}

function brandBrief(ctx: ClientContext): string {
  return JSON.stringify({
    name: ctx.client.name,
    industry: ctx.client.industry,
    toneOfVoice: ctx.client.toneOfVoice,
    targetAudience: ctx.client.targetAudience,
    bannedWords: ctx.client.bannedWords,
    products: ctx.client.products,
    winningPatterns: ctx.winningPatterns,
  });
}

/** Recursively replace banned words so no room transcript can surface them. */
function scrub<T>(value: T, bannedWords: string[]): T {
  if (bannedWords.length === 0) return value;
  if (typeof value === "string") {
    return sanitizeBannedWords(value, bannedWords) as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => scrub(item, bannedWords)) as T;
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, item]) => [
        key,
        scrub(item, bannedWords),
      ]),
    ) as T;
  }
  return value;
}

function severityWeight(severity: Challenge["severity"]): number {
  switch (severity) {
    case "HIGH":
      return 3;
    case "MEDIUM":
      return 2;
    default:
      return 1;
  }
}

const VERDICT_WEIGHT: Record<Challenge["verdict"], number> = {
  KEEP: 0,
  REVISE: 2,
  REJECT: 3,
};

// ---------------------------------------------------------------------------
// Deterministic fallback
// ---------------------------------------------------------------------------

const CHALLENGE_PLAN: Array<{
  verdict: Challenge["verdict"];
  severity: Challenge["severity"];
  weakPoints: string[];
  riskIfShipped: string;
}> = [
  {
    verdict: "REVISE",
    severity: "HIGH",
    weakPoints: [
      "Sudut ini sudah padat di kategori ini; pembeda terhadap kompetitor belum terlihat.",
      "Belum ada bukti atau angka yang menopang klaim utama.",
    ],
    riskIfShipped:
      "Konten tenggelam di feed dan metrik utama tidak bergerak meski produksi selesai.",
  },
  {
    verdict: "KEEP",
    severity: "MEDIUM",
    weakPoints: [
      "Risiko overclaim karena Brand DNA belum memuat bukti untuk klaim ini.",
      "Produksi lebih berat sehingga jadwal tayang bisa meleset.",
    ],
    riskIfShipped:
      "Kepercayaan audiens turun bila klaim tidak bisa dibuktikan di konten.",
  },
  {
    verdict: "REVISE",
    severity: "MEDIUM",
    weakPoints: [
      "CTA belum eksplisit sehingga audiens tidak tahu langkah berikutnya.",
      "Belum jelas metrik keberhasilan sprint ini.",
    ],
    riskIfShipped:
      "Audiens memahami pesannya tetapi tidak bertindak, sehingga dampaknya kecil.",
  },
  {
    verdict: "KEEP",
    severity: "LOW",
    weakPoints: ["Eksekusi terasa aman tetapi kurang menonjol di kategori."],
    riskIfShipped: "Dampak kecil namun aman untuk reputasi brand.",
  },
];

function fallbackProposal(args: {
  team: TeamDefinition;
  ctx: ClientContext;
  directive: string;
  feedback?: string | null;
}): ProposerOutput {
  const { team, ctx, directive } = args;
  const product = pickProduct(ctx.client.products, directive);
  const audience = firstSentence(ctx.client.targetAudience, 160);
  const tone = firstSentence(ctx.client.toneOfVoice, 110);
  const pattern = ctx.winningPatterns[0]?.patternSummary;

  const seeds = team.fallbackSeeds.length >= 3
    ? team.fallbackSeeds.slice(0, 3)
    : [...team.fallbackSeeds, "Sudut alternatif", "Sudut eksperimen"].slice(0, 3);

  const options: DebateOption[] = seeds.map((seed, index) => ({
    id: `OPT-${index + 1}`,
    title: clip(seed, 180),
    summary: clip(
      `${seed} untuk ${product.name}, disampaikan dengan nada ${tone}.`,
      600,
    ),
    rationale: clip(
      pattern
        ? `Sejalan dengan pola yang terbukti: ${pattern}`
        : `Relevan untuk ${audience} dan produk ${product.name}.`,
      600,
    ),
    expectedImpact: clip(
      `Mendorong ${team.metricFocus} secara kualitatif; target angka ditetapkan CEO.`,
      300,
    ),
    risk: "Butuh eksekusi cepat dan konsistensi visual agar tidak terlihat generik.",
  }));

  return ProposerOutputSchema.parse({
    options,
    recommendation: clip(
      `Saya menyarankan ${options[0].id} karena paling dekat dengan Brand DNA dan brief CEO.`,
      600,
    ),
    reasoning: clip(
      args.feedback
        ? `Revisi menanggapi catatan CEO: ${firstSentence(args.feedback, 200)}. Opsi disusun ulang agar lebih spesifik dan tetap aman untuk brand.`
        : `Opsi disusun dari Brand DNA (${ctx.client.industry}) dan memori performa klien. Fokus penilaian: ${team.metricFocus}.`,
      800,
    ),
  });
}

function fallbackChallenges(args: {
  proposal: ProposerOutput;
  ctx: ClientContext;
}): ChallengerOutput {
  const challenges: Challenge[] = args.proposal.options.map((option, index) => {
    const plan = CHALLENGE_PLAN[index % CHALLENGE_PLAN.length];
    return {
      optionId: option.id,
      verdict: plan.verdict,
      severity: plan.severity,
      weakPoints: plan.weakPoints.map((point) =>
        point.includes("kategori ini")
          ? point.replace("kategori ini", `kategori ${args.ctx.client.industry}`)
          : point,
      ),
      riskIfShipped: plan.riskIfShipped,
    };
  });

  const worst = challenges.reduce((current, candidate) =>
    severityWeight(candidate.severity) > severityWeight(current.severity)
      ? candidate
      : current,
  );

  return ChallengerOutputSchema.parse({
    challenges,
    overallConcern: clip(
      `Keberatan terberat ada pada ${worst.optionId}: ${worst.weakPoints[0]}`,
      600,
    ),
  });
}

function challengeScore(challenge: Challenge | undefined): number {
  if (!challenge) return 6;
  return VERDICT_WEIGHT[challenge.verdict] + severityWeight(challenge.severity);
}

function fallbackDecision(args: {
  team: TeamDefinition;
  ctx: ClientContext;
  proposal: ProposerOutput;
  challenges: ChallengerOutput;
  directive: string;
}): TriadDecision {
  const { team, ctx, proposal, challenges, directive } = args;

  const ranked = [...proposal.options].sort((a, b) => {
    const scoreA = challengeScore(
      challenges.challenges.find((challenge) => challenge.optionId === a.id),
    );
    const scoreB = challengeScore(
      challenges.challenges.find((challenge) => challenge.optionId === b.id),
    );
    return scoreA - scoreB;
  });

  const chosen = ranked[0] ?? proposal.options[0];
  const chosenChallenge = challenges.challenges.find(
    (challenge) => challenge.optionId === chosen.id,
  );
  const rejected = [...proposal.options]
    .filter((option) => option.id !== chosen.id)
    .sort(
      (a, b) =>
        challengeScore(
          challenges.challenges.find((challenge) => challenge.optionId === b.id),
        ) -
        challengeScore(
          challenges.challenges.find((challenge) => challenge.optionId === a.id),
        ),
    )[0];
  const rejectedChallenge = challenges.challenges.find(
    (challenge) => challenge.optionId === rejected?.id,
  );

  const mitigations = (chosenChallenge?.weakPoints ?? []).slice(0, 2);
  const product = pickProduct(ctx.client.products, directive);
  const deliverables = buildFallbackDeliverables({
    team,
    ctx,
    title: chosen.title,
    directive,
  });

  const confidence =
    Math.round(
      Math.max(
        0.35,
        0.86 -
          (chosenChallenge ? severityWeight(chosenChallenge.severity) * 0.06 : 0),
      ) * 100,
    ) / 100;

  return TriadDecisionSchema.parse({
    chosenOptionId: chosen.id,
    finalTitle: clip(chosen.title, 200),
    finalSummary: clip(
      `${chosen.summary} Eksekusi dikunci dengan penyesuaian: ${mitigations.join("; ") || "tetap fokus pada satu pesan utama"}.`,
      2_000,
    ),
    rationale: clip(
      `Dipilih karena beban tantangannya paling ringan (${chosenChallenge?.severity ?? "LOW"}) dibanding opsi lain, dan tetap selaras dengan Brand DNA ${ctx.client.name}.`,
      2_000,
    ),
    challengeResolution: clip(
      `${mitigations[0] ?? "Risiko eksekusi"} dijawab dengan membatasi konten pada satu bukti konkret dari ${product.name}. ${
        rejectedChallenge
          ? `Keberatan pada ${rejected?.title ?? "opsi lain"} (${rejectedChallenge.severity}) tidak bisa ditutup dalam sprint ini, sehingga opsi itu dilepas.`
          : ""
      }`,
      2_000,
    ),
    confidence,
    deliverables,
    remainingRisks: [
      ...(chosenChallenge ? [chosenChallenge.riskIfShipped] : []),
      "Metrik aktual baru tervalidasi setelah konten/etalase berjalan minimal 7 hari.",
    ].slice(0, 4),
  });
}

// ---------------------------------------------------------------------------
// Engine
// ---------------------------------------------------------------------------

export async function runDebateTriad(args: {
  team: TeamDefinition;
  ctx: ClientContext;
  directive: string;
  ceoFeedback?: string | null;
  onProgress?: TriadProgressHandler;
}): Promise<TriadResult> {
  const { team, ctx, directive } = args;
  const [ideator, challenger, synthesizer] = team.agents;

  if (!ideator || !challenger || !synthesizer) {
    throw new Error(`Tim ${team.id} tidak memiliki tiga agen untuk Debate Triad`);
  }

  const llm = resolveLlm();
  const runtime = llm.runtime;
  const fallbackReasons: string[] = [];
  let usedLlm: string | null = null;

  const feedbackLine = args.ceoFeedback
    ? `Catatan revisi CEO yang WAJIB ditanggapi: ${args.ceoFeedback}`
    : "Ini sprint pertama untuk arahan ini.";

  const banned = ctx.client.bannedWords.join(", ") || "(tidak ada)";

  // -- Step 1: ideation -----------------------------------------------------
  await args.onProgress?.({ phase: "IDEATION", activeAgentId: ideator.id });

  let proposal: ProposerOutput;
  if (!runtime) {
    fallbackReasons.push(llm.reason);
    proposal = fallbackProposal({ team, ctx, directive, feedback: args.ceoFeedback });
  } else {
    try {
      const { object } = await generateObject({
        model: runtime.model,
        schema: ProposerOutputSchema,
        system: [
          ideator.systemPrompt,
          `Kamu anggota tim "${team.name}" dengan fokus: ${team.focus}.`,
          "Selalu jawab dalam Bahasa Indonesia yang natural.",
        ].join(" "),
        prompt: [
          `Brand DNA & memori performa: ${brandBrief(ctx)}`,
          `Arahan CEO: ${directive}`,
          feedbackLine,
          'Ajukan 3–4 opsi dengan id "OPT-1" sampai "OPT-4".',
          "Setiap opsi harus berbeda secara strategis, bukan sinonim.",
          "Isi title, summary (apa yang dibuat), rationale (kenapa cocok dengan Brand DNA), expectedImpact, dan risk.",
          "recommendation: sebut id opsi yang kamu sarankan. reasoning: pertimbangan strategis menyeluruh.",
          `Banned words yang dilarang: ${banned}. Jangan mengarang angka atau statistik.`,
        ].join("\n"),
        abortSignal: llmAbortSignal(),
      });
      usedLlm = describeLlm(runtime);
      proposal = ProposerOutputSchema.parse(object);
    } catch (error) {
      fallbackReasons.push(`Ideator fallback: ${message(error)}`);
      proposal = fallbackProposal({ team, ctx, directive, feedback: args.ceoFeedback });
    }
  }

  // -- Step 2: challenge ----------------------------------------------------
  await args.onProgress?.({ phase: "CHALLENGE", activeAgentId: challenger.id });

  let challenge: ChallengerOutput;
  if (!runtime) {
    challenge = fallbackChallenges({ proposal, ctx });
  } else {
    try {
      const { object } = await generateObject({
        model: runtime.model,
        schema: ChallengerOutputSchema,
        system: [
          challenger.systemPrompt,
          `Kamu anggota tim "${team.name}". Tugasmu membantah, bukan menyetujui.`,
          "Selalu jawab dalam Bahasa Indonesia.",
        ].join(" "),
        prompt: [
          `Brand DNA: ${brandBrief(ctx)}`,
          `Arahan CEO: ${directive}`,
          feedbackLine,
          `Opsi dari Ideator: ${JSON.stringify(proposal)}`,
          "Bantah SETIAP opsi (optionId harus cocok). Untuk tiap opsi isi verdict KEEP/REVISE/REJECT, severity LOW/MEDIUM/HIGH, weakPoints konkret, dan riskIfShipped.",
          "Cari kejenuhan pasar, risiko brand/overclaim, ketidaksesuaian audiens, dan peluang boncos.",
          `Banned words yang dilarang: ${banned}.`,
        ].join("\n"),
        abortSignal: llmAbortSignal(),
      });
      challenge = ChallengerOutputSchema.parse(object);
    } catch (error) {
      fallbackReasons.push(`Challenger fallback: ${message(error)}`);
      challenge = fallbackChallenges({ proposal, ctx });
    }
  }

  // -- Step 3: synthesis ----------------------------------------------------
  await args.onProgress?.({ phase: "SYNTHESIS", activeAgentId: synthesizer.id });

  let decision: TriadDecision;
  if (!runtime) {
    decision = fallbackDecision({ team, ctx, proposal, challenges: challenge, directive });
  } else {
    try {
      const { object } = await generateObject({
        model: runtime.model,
        schema: TriadDecisionSchema,
        system: [
          synthesizer.systemPrompt,
          `Kamu anggota tim "${team.name}". Fokus tim: ${team.focus}.`,
          "Selalu jawab dalam Bahasa Indonesia.",
        ].join(" "),
        prompt: [
          `Brand DNA: ${brandBrief(ctx)}`,
          `Arahan CEO: ${directive}`,
          feedbackLine,
          `Opsi ideator: ${JSON.stringify(proposal)}`,
          `Bantahan challenger: ${JSON.stringify(challenge)}`,
          "Pilih TEPAT satu chosenOptionId yang ada di daftar opsi.",
          "finalSummary harus sudah menyerap perbaikan dari bantahan; challengeResolution harus menjawab setiap keberatan severity HIGH.",
          `deliverables: 1–3 item konkret dengan type "${team.deliverableType}", lengkap dengan langkah eksekusi.`,
          `Target metrik tim: ${team.metricFocus}. Jangan mengarang angka. Banned words: ${banned}.`,
        ].join("\n"),
        abortSignal: llmAbortSignal(),
      });
      const parsed = TriadDecisionSchema.parse(object);
      const valid = proposal.options.some(
        (option) => option.id === parsed.chosenOptionId,
      );
      decision = valid
        ? parsed
        : fallbackDecision({ team, ctx, proposal, challenges: challenge, directive });
      if (!valid) {
        fallbackReasons.push("Synthesizer memilih opsi yang tidak ada; keputusan deterministik dipakai.");
      }
    } catch (error) {
      fallbackReasons.push(`Synthesizer fallback: ${message(error)}`);
      decision = fallbackDecision({ team, ctx, proposal, challenges: challenge, directive });
    }
  }

  const transcript = scrub<TriadTranscript>(
    {
      kind: "TRIAD",
      ideator: {
        agentId: ideator.id,
        agentName: ideator.name,
        at: new Date().toISOString(),
        output: proposal,
      },
      challenger: {
        agentId: challenger.id,
        agentName: challenger.name,
        at: new Date().toISOString(),
        output: challenge,
      },
      synthesizer: {
        agentId: synthesizer.id,
        agentName: synthesizer.name,
        at: new Date().toISOString(),
        output: decision,
      },
    },
    ctx.client.bannedWords,
  );

  return {
    transcript,
    decision: transcript.synthesizer.output,
    deliverables: transcript.synthesizer.output.deliverables,
    confidence: transcript.synthesizer.output.confidence,
    mode: fallbackReasons.length > 0 ? "FALLBACK" : "LLM",
    llm: usedLlm,
    fallbackReason:
      fallbackReasons.length > 0 ? clip(fallbackReasons.join(" | "), 500) : null,
  };
}

/** Exposed for the room inspector / tests that need the raw agent definitions. */
export type TriadAgents = [AgentDefinition, AgentDefinition, AgentDefinition];
