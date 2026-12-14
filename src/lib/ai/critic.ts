/**
 * Critic / QA agent.
 *
 * Banned-word enforcement is deterministic and always runs first. The LLM adds
 * tone/brief judgement on top, but it cannot override a deterministic violation
 * or lift a failing score above the pass threshold.
 */
import { generateObject } from "ai";
import type { CampaignFormat } from "@prisma/client";
import type { ClientContext } from "./context";
import { findBannedWords } from "./brand-rules";
import { describeLlm, llmAbortSignal, resolveLlm } from "./llm";
import {
  CriticOutputSchema,
  QA_PASS_THRESHOLD,
  clampQaScore,
  type CopywriterOutput,
  type CriticOutput,
  type CriticViolation,
  type ResearchOutput,
} from "./schemas";

export type CriticResult = CriticOutput & {
  mode: "LLM" | "FALLBACK";
  llm: string | null;
  fallbackReason?: string;
  deterministicViolations: number;
};

function expectedSlides(format: CampaignFormat): number {
  switch (format) {
    case "SINGLE_POST":
      return 1;
    case "TIKTOK_REELS_SCRIPT":
      return 3;
    case "IG_CAROUSEL":
    default:
      return 4;
  }
}

function deterministicViolations(
  copy: CopywriterOutput,
  ctx: ClientContext,
  format: CampaignFormat,
): CriticViolation[] {
  const violations: CriticViolation[] = [];

  for (const banned of ctx.client.bannedWords) {
    const locations: string[] = [];
    const captionMatch = findBannedWords(copy.caption, [banned]);
    if (captionMatch.length > 0) locations.push("caption");

    if (findBannedWords(copy.hashtags.join(" "), [banned]).length > 0) {
      locations.push("hashtags");
    }

    for (const slide of copy.slides) {
      if (
        findBannedWords(
          `${slide.headline}\n${slide.bodyText}`,
          [banned],
        ).length > 0
      ) {
        locations.push(`slide ${slide.slideNumber}`);
      }
    }

    if (locations.length > 0) {
      violations.push({
        rule: `banned_word:${banned}`,
        detail: `Frasa terlarang "${banned}" ditemukan di ${locations.join(", ")}.`,
        severity: "HIGH",
      });
    }
  }

  if (copy.caption.length < 80) {
    violations.push({
      rule: "caption_too_short",
      detail: `Caption hanya ${copy.caption.length} karakter; minimum 80 agar konteks cukup.`,
      severity: "MEDIUM",
    });
  }

  if (!/tautan bio|link di bio|simpan video|komentar|dm|kunjungi/i.test(copy.caption)) {
    violations.push({
      rule: "missing_cta",
      detail: "Caption belum punya ajakan bertindak yang jelas.",
      severity: "LOW",
    });
  }

  if (copy.hashtags.length < 3) {
    violations.push({
      rule: "too_few_hashtags",
      detail: `Hanya ada ${copy.hashtags.length} hashtag; minimal 3.`,
      severity: "LOW",
    });
  }

  if (copy.hashtags.length > 8) {
    violations.push({
      rule: "too_many_hashtags",
      detail: `Ada ${copy.hashtags.length} hashtag; maksimal 8 agar tidak terlihat spam.`,
      severity: "LOW",
    });
  }

  const expected = expectedSlides(format);
  if (copy.slides.length !== expected) {
    violations.push({
      rule: "slide_count_mismatch",
      detail: `Format ${format} membutuhkan ${expected} slide, ditemukan ${copy.slides.length}.`,
      severity: "MEDIUM",
    });
  }

  return violations;
}

function heuristicScore(violations: CriticViolation[]): number {
  let score = 8.8;
  for (const violation of violations) {
    if (violation.severity === "HIGH") score -= 2.6;
    if (violation.severity === "MEDIUM") score -= 1.2;
    if (violation.severity === "LOW") score -= 0.3;
  }
  return clampQaScore(score);
}

function deterministicInstructions(
  violations: CriticViolation[],
): string[] {
  return violations.map((violation) => {
    if (violation.rule.startsWith("banned_word:")) {
      const word = violation.rule.slice("banned_word:".length);
      return `Hapus frasa "${word}" dan ganti dengan bahasa yang sesuai tone brand tanpa klaim berlebihan.`;
    }
    switch (violation.rule) {
      case "caption_too_short":
        return "Perpanjang caption dengan konteks produk dan alasan audiens harus peduli.";
      case "missing_cta":
        return "Tambahkan CTA yang jelas di akhir caption.";
      case "too_few_hashtags":
      case "too_many_hashtags":
        return "Sesuaikan jumlah hashtag menjadi 5–8 yang relevan.";
      case "slide_count_mismatch":
        return "Sesuaikan jumlah slide dengan format kampanye.";
      default:
        return violation.detail;
    }
  });
}

function mergeInstructions(...groups: string[][]): string[] {
  const seen = new Set<string>();
  const merged: string[] = [];

  for (const instruction of groups.flat()) {
    const key = instruction.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    merged.push(instruction.trim());
  }

  return merged.slice(0, 12);
}

function finalise(
  score: number,
  passed: boolean,
  violations: CriticViolation[],
  instructions: string[],
): CriticOutput {
  const safeScore = clampQaScore(score);
  const hasBlocking = violations.some(
    (violation) =>
      violation.severity === "HIGH" || violation.severity === "MEDIUM",
  );

  return CriticOutputSchema.parse({
    qaScore: safeScore,
    passed: !hasBlocking && passed && safeScore >= QA_PASS_THRESHOLD,
    violations,
    revisionInstructions: mergeInstructions(
      deterministicInstructions(violations),
      instructions,
    ),
  });
}

export async function runCritic(args: {
  ctx: ClientContext;
  research: ResearchOutput;
  briefPrompt: string;
  format: CampaignFormat;
  copy: CopywriterOutput;
}): Promise<CriticResult> {
  const deterministic = deterministicViolations(
    args.copy,
    args.ctx,
    args.format,
  );
  const llm = resolveLlm();

  if (llm.runtime) {
    try {
      const { object } = await generateObject({
        model: llm.runtime.model,
        schema: CriticOutputSchema,
        system: [
          "Kamu adalah Critic / QA lead di agensi marketing Indonesia.",
          "Nilai copy berdasarkan Brand DNA, brief, dan kualitas eksekusi.",
          "qaScore memakai skala 0.0 sampai 10.0. Ambang lulus adalah 8.0.",
          "Banned words selalu menjadi pelanggaran HIGH dan membuat passed=false.",
          "Bersikap tegas tetapi konstruktif; revisionInstructions harus bisa dieksekusi.",
        ].join(" "),
        prompt: [
          `Brand DNA: ${JSON.stringify(args.ctx.client)}`,
          `Winning patterns: ${JSON.stringify(args.ctx.winningPatterns)}`,
          `Research: ${JSON.stringify(args.research)}`,
          `Brief: ${args.briefPrompt}`,
          `Format: ${args.format}`,
          `Copy: ${JSON.stringify(args.copy)}`,
          `Temuan deterministik yang WAJIB dipertahankan: ${JSON.stringify(deterministic)}`,
          "Nilai tone, kesesuaian brief, kejelasan, dan potensi performa.",
        ].join("\n"),
        abortSignal: llmAbortSignal(),
      });

      const llmViolations = object.violations.filter(
        (candidate) =>
          !deterministic.some(
            (existing) =>
              existing.rule.toLowerCase() === candidate.rule.toLowerCase(),
          ),
      );
      const violations = [...deterministic, ...llmViolations];

      const hasHigh = violations.some((v) => v.severity === "HIGH");
      const hasMedium = violations.some((v) => v.severity === "MEDIUM");
      let score = object.qaScore;
      if (hasHigh) score = Math.min(score, 6.9);
      else if (hasMedium) score = Math.min(score, 7.9);

      const output = finalise(
        score,
        object.passed,
        violations,
        object.revisionInstructions,
      );

      return {
        ...output,
        mode: "LLM",
        llm: describeLlm(llm.runtime),
        deterministicViolations: deterministic.length,
      };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Panggilan LLM gagal";
      const output = finalise(
        heuristicScore(deterministic),
        deterministic.length === 0,
        deterministic,
        deterministicInstructions(deterministic),
      );

      return {
        ...output,
        mode: "FALLBACK",
        llm: null,
        fallbackReason: `LLM (${describeLlm(llm.runtime)}) gagal: ${message}`,
        deterministicViolations: deterministic.length,
      };
    }
  }

  const output = finalise(
    heuristicScore(deterministic),
    deterministic.length === 0,
    deterministic,
    deterministicInstructions(deterministic),
  );

  return {
    ...output,
    mode: "FALLBACK",
    llm: null,
    fallbackReason: llm.reason,
    deterministicViolations: deterministic.length,
  };
}
