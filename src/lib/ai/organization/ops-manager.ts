/**
 * AI Operations Manager.
 *
 * Responsibilities:
 * 1. Decide which divisions a CEO directive deploys (`planSprint`).
 * 2. Compile every room's debate into one Executive Report for the CEO
 *    (`compileExecutiveReport`), including readiness score and risks.
 *
 * Scope selection is a deterministic keyword plan so it is predictable and
 * testable; an explicit scope from the CEO always wins.
 */
import { generateObject } from "ai";
import type { ClientContext } from "../context";
import { describeLlm, llmAbortSignal, resolveLlm } from "../llm";
import { OPS_MANAGER, SCOPE_LABEL, SCOPE_ROOMS, type TeamId } from "./roster";
import {
  ManagerReportSchema,
  type ManagerReport,
  type RoomState,
  type SprintScopeValue,
} from "./schemas";

export type SprintPlan = {
  scope: SprintScopeValue;
  roomIds: TeamId[];
  rationale: string;
  mode: "RULE" | "CEO";
};

const SOCIAL_SIGNALS = [
  "instagram",
  "reels",
  "tiktok",
  "carousel",
  "caption",
  "konten",
  "sosmed",
  "social",
  "engagement",
  "follower",
  "posting",
  "script",
  "brand awareness",
  "viral",
];

const ECOMMERCE_SIGNALS = [
  "shopee",
  "tokopedia",
  "lazada",
  "tiktok shop",
  "gmv",
  "iklan",
  "ads",
  "roas",
  "promo",
  "bundling",
  "etalase",
  "toko",
  "checkout",
  "keranjang",
  "margin",
  "voucher",
  "diskon",
  "penjualan",
  "omzet",
  "konversi",
  "produk",
];

export function planSprint(input: {
  directive: string;
  requestedScope?: SprintScopeValue;
}): SprintPlan {
  if (input.requestedScope) {
    return {
      scope: input.requestedScope,
      roomIds: SCOPE_ROOMS[input.requestedScope],
      rationale: `CEO memilih cakupan ${SCOPE_LABEL[input.requestedScope]}; Operations Manager mengerahkan ruangan terkait.`,
      mode: "CEO",
    };
  }

  const haystack = ` ${input.directive.toLowerCase()} `;
  const social = SOCIAL_SIGNALS.filter((signal) => haystack.includes(signal));
  const ecommerce = ECOMMERCE_SIGNALS.filter((signal) => haystack.includes(signal));

  let scope: SprintScopeValue;
  if (social.length > 0 && ecommerce.length > 0) {
    scope = "FULL_AGENCY_SPRINT";
  } else if (ecommerce.length > 0) {
    scope = "ECOMMERCE_SPRINT";
  } else if (social.length > 0) {
    scope = "SOCIAL_SPRINT";
  } else {
    scope = "FULL_AGENCY_SPRINT";
  }

  const rationale =
    scope === "FULL_AGENCY_SPRINT"
      ? `Arahan menyentuh sisi konten dan penjualan sekaligus (${[...social, ...ecommerce].slice(0, 4).join(", ") || "tanpa kata kunci spesifik"}); seluruh divisi dikerahkan.`
      : scope === "SOCIAL_SPRINT"
        ? `Arahan berfokus pada konten sosial (${social.slice(0, 4).join(", ")}); Divisi Kreatif & Sosmed dikerahkan.`
        : `Arahan berfokus pada performa toko (${ecommerce.slice(0, 4).join(", ")}); Divisi E-Commerce dikerahkan.`;

  return {
    scope,
    roomIds: SCOPE_ROOMS[scope],
    rationale,
    mode: "RULE",
  };
}

// ---------------------------------------------------------------------------
// Executive report
// ---------------------------------------------------------------------------

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function clip(value: string, max: number): string {
  const text = value.trim();
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(1, max - 1)).trim()}…`;
}

function readinessFor(rooms: RoomState[]): number {
  const completed = rooms.filter((room) => room.status === "COMPLETED");
  if (completed.length === 0) return 0;

  const averageConfidence =
    completed.reduce((total, room) => total + (room.confidence ?? 0.6), 0) /
    completed.length;

  const score =
    4.2 + completed.length * 0.18 + averageConfidence * 4 - (rooms.length - completed.length) * 0.5;
  return round1(Math.min(9.2, Math.max(0, score)));
}

function fallbackReport(args: {
  scope: SprintScopeValue;
  rooms: RoomState[];
  planRooms: TeamId[];
  ctx: ClientContext;
  planRationale: string;
}): ManagerReport {
  const { scope, rooms, planRooms, ctx, planRationale } = args;
  const completed = rooms.filter((room) => room.status === "COMPLETED");
  const readiness = readinessFor(rooms);
  const averageConfidence =
    completed.length > 0
      ? completed.reduce((total, room) => total + (room.confidence ?? 0.6), 0) /
        completed.length
      : 0;

  const highlights = rooms
    .filter((room) => room.status === "COMPLETED" && room.transcript?.kind === "TRIAD")
    .map((room) => {
      const transcript = room.transcript;
      if (!transcript || transcript.kind !== "TRIAD") return null;
      return {
        teamId: room.teamId,
        teamName: room.name,
        contestedIdea: transcript.ideator.output.recommendation,
        challenge: transcript.challenger.output.overallConcern,
        resolution: transcript.synthesizer.output.challengeResolution,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .slice(0, 8);

  const deliverables = rooms
    .flatMap((room) =>
      room.deliverables.map((deliverable) => ({
        teamId: room.teamId,
        teamName: room.name,
        type: deliverable.type,
        title: deliverable.title,
        summary: deliverable.summary,
      })),
    )
    .slice(0, 24);

  const riskNotes = [
    ...rooms.flatMap((room) => {
      if (room.transcript?.kind !== "TRIAD") return [];
      return room.transcript.synthesizer.output.remainingRisks.map(
        (risk) => `${room.name}: ${risk}`,
      );
    }),
    ...rooms
      .filter((room) => room.status === "FAILED")
      .map((room) => `${room.name} gagal: ${room.error ?? "tanpa detail"}`),
  ].slice(0, 8);

  const strongest = [...deliverables].sort((a, b) =>
    a.title.localeCompare(b.title),
  )[0];

  return ManagerReportSchema.parse({
    scope,
    executiveSummary: clip(
      [
        `Sprint ${SCOPE_LABEL[scope]} untuk ${ctx.client.name} selesai dengan ${completed.length} dari ${rooms.length} ruangan tuntas.`,
        `${planRationale}`,
        `Rata-rata keyakinan keputusan ${(averageConfidence * 100).toFixed(0)}%; deliverable utama: ${strongest?.title ?? "belum ada"}.`,
        `Skor kesiapan ${readiness}/10. Keputusan akhir tetap di tangan CEO sebelum apa pun dieksekusi.`,
      ].join(" "),
      3_000,
    ),
    keyDebateHighlights: highlights,
    deliverables,
    riskAssessment: {
      level: readiness >= 8.2 ? "LOW" : readiness >= 6.5 ? "MEDIUM" : "HIGH",
      notes:
        riskNotes.length > 0
          ? riskNotes
          : ["Belum ada risiko kritis yang tercatat pada sprint ini."],
    },
    readinessScore: readiness,
    recommendedNextStep:
      "Tinjau transkrip debat di tiap ruangan, lalu tekan ACC & Teruskan ke Eksekusi agar deliverable masuk ke Studio Lab (render PNG + penjadwalan).",
    compiledBy: OPS_MANAGER.id,
    mode: "FALLBACK",
    plannedRooms: planRooms,
  });
}

function roomDigest(room: RoomState) {
  const base = {
    teamId: room.teamId,
    teamName: room.name,
    status: room.status,
    confidence: room.confidence,
    deliverables: room.deliverables.map((deliverable) => ({
      type: deliverable.type,
      title: deliverable.title,
    })),
  };

  if (room.transcript?.kind === "TRIAD") {
    return {
      ...base,
      debate: {
        recommended: room.transcript.ideator.output.recommendation,
        options: room.transcript.ideator.output.options.map((option) => option.title),
        challenge: room.transcript.challenger.output.overallConcern,
        decision: room.transcript.synthesizer.output.finalTitle,
        resolution: room.transcript.synthesizer.output.challengeResolution,
        remainingRisks: room.transcript.synthesizer.output.remainingRisks,
      },
    };
  }

  if (room.transcript?.kind === "LINEAR") {
    return {
      ...base,
      steps: room.transcript.steps.map((step) => ({
        agent: step.agentId,
        headline: step.headline,
      })),
    };
  }

  return base;
}

const ManagerReportDraftSchema = ManagerReportSchema.omit({
  scope: true,
  compiledBy: true,
  mode: true,
  plannedRooms: true,
});

export async function compileExecutiveReport(args: {
  directive: string;
  scope: SprintScopeValue;
  planRooms: TeamId[];
  planRationale: string;
  rooms: RoomState[];
  ctx: ClientContext;
}): Promise<ManagerReport> {
  const fallback = fallbackReport({
    scope: args.scope,
    rooms: args.rooms,
    planRooms: args.planRooms,
    ctx: args.ctx,
    planRationale: args.planRationale,
  });

  const resolution = resolveLlm();
  if (!resolution.runtime) return fallback;

  try {
    const { object } = await generateObject({
      model: resolution.runtime.model,
      schema: ManagerReportDraftSchema,
      system: OPS_MANAGER.systemPrompt,
      prompt: [
        `Brand: ${JSON.stringify({
          name: args.ctx.client.name,
          industry: args.ctx.client.industry,
          toneOfVoice: args.ctx.client.toneOfVoice,
          targetAudience: args.ctx.client.targetAudience,
        })}`,
        `Arahan CEO: ${args.directive}`,
        `Cakupan sprint: ${args.scope}. ${args.planRationale}`,
        `Hasil tiap ruangan: ${JSON.stringify(args.rooms.map(roomDigest))}`,
        "Tulis executiveSummary 3–4 kalimat untuk CEO, pilih keyDebateHighlights paling penting, daftar deliverables yang benar-benar siap dieksekusi, riskAssessment, readinessScore 0.0–10.0, dan satu recommendedNextStep.",
        "Jangan mengarang metrik atau angka performa. Bahasa Indonesia.",
      ].join("\n"),
      abortSignal: llmAbortSignal(),
    });

    const parsed = ManagerReportDraftSchema.parse(object);

    return ManagerReportSchema.parse({
      ...parsed,
      readinessScore: round1(
        Math.min(10, Math.max(0, parsed.readinessScore)),
      ),
      scope: args.scope,
      compiledBy: OPS_MANAGER.id,
      mode: "LLM",
      plannedRooms: args.planRooms,
    });
  } catch (error) {
    console.error(
      `[agency:ops-manager] fallback: ${error instanceof Error ? error.message : String(error)}`,
    );
    return fallback;
  }
}

export const OPS_MANAGER_MODEL_HINT = describeLlm;
