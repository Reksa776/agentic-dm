/**
 * Copywriter agent.
 *
 * `generateObject` is used whenever an LLM key is configured. The deterministic
 * fallback is intentionally good enough to exercise the full pipeline offline:
 * it follows the brief (including a forbidden phrase explicitly requested by
 * the brief) so the Critic can catch it and force a revision.
 */
import { generateObject } from "ai";
import type { CampaignFormat } from "@prisma/client";
import type { ClientContext } from "./context";
import { pickProduct, sanitizeBannedWords } from "./brand-rules";
import { describeLlm, llmAbortSignal, resolveLlm } from "./llm";
import {
  CopywriterOutputSchema,
  SlideRevisionOutputSchema,
  type CopywriterOutput,
  type ResearchOutput,
  type SlideRevisionOutput,
} from "./schemas";

export type CopywriterArgs = {
  ctx: ClientContext;
  research: ResearchOutput;
  briefPrompt: string;
  format: CampaignFormat;
  previous?: CopywriterOutput;
  revisionInstructions?: string[];
};

export type CopywriterResult = {
  output: CopywriterOutput;
  mode: "LLM" | "FALLBACK";
  llm: string | null;
  fallbackReason?: string;
  /** Set only when the deterministic draft followed a forbidden phrase in the brief. */
  bannedWordFromBrief?: string;
};

export type SlideRevisionResult = {
  output: SlideRevisionOutput;
  mode: "LLM" | "FALLBACK";
  llm: string | null;
  fallbackReason?: string;
};

function clip(value: string, max: number): string {
  if (value.length <= max) return value;
  const sliced = value.slice(0, Math.max(1, max - 1));
  const lastSpace = sliced.lastIndexOf(" ");
  return `${(lastSpace > max * 0.6 ? sliced.slice(0, lastSpace) : sliced).trim()}…`;
}

function firstSentence(value: string, max = 240): string {
  const sentence = value.split(/(?<=[.!?])\s+/)[0]?.trim() || value.trim();
  return clip(sentence, max);
}

function slideCountFor(format: CampaignFormat): number {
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

function productFor(ctx: ClientContext, briefPrompt?: string) {
  return pickProduct(ctx.client.products, briefPrompt);
}

/** Only follow a forbidden phrase when the brief explicitly asks for it. */
function bannedWordRequestedByBrief(
  briefPrompt: string,
  bannedWords: string[],
): string | undefined {
  const lower = briefPrompt.toLocaleLowerCase("id-ID");
  const explicitlyAsked =
    /\b(pakai|gunakan|gunakanlah|tonjolkan|sebutkan|tulis|masukkan)\b/i.test(
      lower,
    );
  const forbiddenIntent = /\b(jangan|hindari|tanpa|tidak boleh|bebas dari)\b/i.test(
    lower,
  );

  if (!explicitlyAsked || forbiddenIntent) return undefined;

  return bannedWords.find((word) =>
    lower.includes(word.toLocaleLowerCase("id-ID")),
  );
}

function safeHashtags(research: ResearchOutput, ctx: ClientContext): string[] {
  const base = research.hashtags.length > 0 ? research.hashtags : ["#BrandStory"];
  const brand = `#${ctx.client.name
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .join("")}`;

  return Array.from(new Set([...base, brand].filter((tag) => tag.length > 1))).slice(
    0,
    8,
  );
}

function visualPromptFor(args: {
  ctx: ClientContext;
  productName: string;
  productDetail: string;
  slideNumber: number;
  totalSlides: number;
}): string {
  const scenes = [
    "editorial close-up of the product on a textured surface, soft window light, negative space for headline",
    "behind-the-scenes craft process, hands working, documentary photography, warm natural light",
    "flat-lay of the product with everyday objects that signal the target audience's routine",
    "portrait-oriented lifestyle moment showing the product in use, calm authentic mood",
  ];
  const scene = scenes[(args.slideNumber - 1) % scenes.length];

  return `${scene}. Subject: ${args.productName} — ${args.productDetail}. Brand mood: ${args.ctx.client.industry}, premium but approachable, palette led by ${args.ctx.client.primaryColor} and ${args.ctx.client.secondaryColor}. Composition leaves clean space for overlay text. No text, no logo, no watermark. Slide ${args.slideNumber} of ${args.totalSlides}.`;
}

function buildFallback(args: CopywriterArgs): {
  output: CopywriterOutput;
  bannedWordFromBrief?: string;
} {
  const { ctx, research, briefPrompt, format } = args;
  const product = productFor(ctx, briefPrompt);
  const angle = research.contentAngles[0] ?? {
    title: "Di balik layar",
    rationale: "Tunjukkan proses dan nilai yang jarang terlihat.",
    hook: "Ada cerita di balik produk ini.",
  };
  const detail = firstSentence(product.description, 180);
  const hashtags = safeHashtags(research, ctx);
  const total = slideCountFor(format);
  const requestedBannedWord = args.previous
    ? undefined
    : bannedWordRequestedByBrief(briefPrompt, ctx.client.bannedWords);

  const slides = Array.from({ length: total }, (_, index) => {
    const slideNumber = index + 1;
    const sourceAngle =
      research.contentAngles[index % research.contentAngles.length] ?? angle;

    const headline =
      slideNumber === 1
        ? clip(sourceAngle.hook || `${product.name}, lebih dekat`, 90)
        : clip(sourceAngle.title || `Bagian ${slideNumber}`, 90);

    const body =
      slideNumber === 1
        ? clip(
            `${detail} Kami ingin kamu mengenalnya lebih dekat, bukan hanya dari klaim di kemasan.`,
            260,
          )
        : clip(
            `${sourceAngle.rationale || detail} ${detail}`,
            260,
          );

    return {
      slideNumber,
      headline,
      bodyText: body,
      visualPrompt: visualPromptFor({
        ctx,
        productName: product.name,
        productDetail: detail,
        slideNumber,
        totalSlides: total,
      }),
    };
  });

  const cta =
    format === "TIKTOK_REELS_SCRIPT"
      ? "Simpan video ini untuk inspirasimu nanti."
      : "Detail lengkapnya ada di tautan bio.";

  const captionParts = [
    requestedBannedWord ? `Kabar spesial: ${requestedBannedWord}.` : null,
    angle.hook,
    `${detail} ${angle.rationale}`.trim(),
    cta,
  ].filter((part): part is string => Boolean(part));

  const output = CopywriterOutputSchema.parse({
    caption: clip(captionParts.join("\n\n"), 2_100),
    hashtags,
    slides,
  });

  return { output, bannedWordFromBrief: requestedBannedWord };
}

function buildFallbackRevision(args: CopywriterArgs): CopywriterOutput {
  const previous = args.previous;
  if (!previous) throw new Error("Fallback revision requires previous copy");

  const banned = args.ctx.client.bannedWords;
  const instructions = (args.revisionInstructions ?? []).join(" ").toLowerCase();
  const product = productFor(args.ctx, args.briefPrompt);
  const detail = firstSentence(product.description, 180);

  const slides = previous.slides.map((slide) => {
    let headline = sanitizeBannedWords(slide.headline, banned) || slide.headline;
    let bodyText = sanitizeBannedWords(slide.bodyText, banned);

    if (/singkat|pendek|ringkas/.test(instructions)) {
      bodyText = firstSentence(bodyText, 150);
    }

    if (/cta|ajakan|tautan bio/.test(instructions) && !/tautan bio|link di bio/i.test(bodyText)) {
      bodyText = `${bodyText} Cek detailnya di tautan bio.`.trim();
    }

    if (/formal|profesional/.test(instructions)) {
      bodyText = bodyText.replace(/\bkamu\b/gi, "Anda");
      headline = headline.replace(/\bkamu\b/gi, "Anda");
    }

    if (bodyText.length < 30) {
      bodyText = `${detail} ${args.ctx.client.targetAudience.split(/[.!?]/)[0] ?? ""}`.trim();
    }

    if (headline.length < 3) {
      headline = clip(args.research.contentAngles[0]?.title ?? product.name, 90);
    }

    return {
      ...slide,
      headline: clip(headline, 160),
      bodyText: clip(bodyText, 1_000),
      visualPrompt: sanitizeBannedWords(slide.visualPrompt, banned),
    };
  });

  let caption = sanitizeBannedWords(previous.caption, banned);
  if (!/tautan bio|link di bio|simpan video/i.test(caption)) {
    caption = `${caption}\n\nDetail lengkapnya ada di tautan bio.`;
  }
  if (caption.length < 80) {
    caption = `${detail}\n\n${caption}`;
  }

  return CopywriterOutputSchema.parse({
    caption: clip(caption, 2_100),
    hashtags: previous.hashtags.map((tag) => sanitizeBannedWords(tag, banned)),
    slides,
  });
}

export async function runCopywriter(
  args: CopywriterArgs,
): Promise<CopywriterResult> {
  const llm = resolveLlm();
  const isRevision = Boolean(args.previous && args.revisionInstructions?.length);

  if (llm.runtime) {
    try {
      const total = args.previous?.slides.length ?? slideCountFor(args.format);
      const { object } = await generateObject({
        model: llm.runtime.model,
        schema: CopywriterOutputSchema,
        system: [
          "Kamu adalah Copywriter senior di agensi marketing Indonesia.",
          "Tulis dalam Bahasa Indonesia yang natural, spesifik, dan sesuai tone brand.",
          "Jangan pernah memakai banned words, klaim kesehatan, atau angka yang tidak ada di brief.",
          "Buat caption yang utuh dan slide yang saling melanjutkan.",
          "Jangan menyertakan hashtag di dalam caption; taruh di field hashtags.",
        ].join(" "),
        prompt: [
          `Brand DNA: ${JSON.stringify({
            name: args.ctx.client.name,
            industry: args.ctx.client.industry,
            toneOfVoice: args.ctx.client.toneOfVoice,
            targetAudience: args.ctx.client.targetAudience,
            bannedWords: args.ctx.client.bannedWords,
            products: args.ctx.client.products,
          })}`,
          `Winning patterns: ${JSON.stringify(args.ctx.winningPatterns)}`,
          `Research: ${JSON.stringify(args.research)}`,
          `Brief: ${args.briefPrompt}`,
          `Format: ${args.format}. Jumlah slide harus tepat ${total}, slideNumber berurutan 1..${total}.`,
          isRevision
            ? `Revisi wajib. Salinan sebelumnya: ${JSON.stringify(args.previous)}. Instruksi Critic: ${JSON.stringify(args.revisionInstructions)}`
            : "Buat draft pertama.",
          "Hashtag 5–8 buah, diawali #.",
        ].join("\n"),
        abortSignal: llmAbortSignal(),
      });

      return {
        output: CopywriterOutputSchema.parse(object),
        mode: "LLM",
        llm: describeLlm(llm.runtime),
      };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Panggilan LLM gagal";
      return {
        ...(args.previous
          ? { output: buildFallbackRevision(args) }
          : buildFallback(args)),
        mode: "FALLBACK",
        llm: null,
        fallbackReason: `LLM (${describeLlm(llm.runtime)}) gagal: ${message}`,
      };
    }
  }

  return {
    ...(args.previous
      ? {
          output: buildFallbackRevision(args),
          fallbackReason: isRevision
            ? "Revisi deterministik: banned words dibersihkan tanpa LLM."
            : llm.reason,
        }
      : buildFallback(args)),
    mode: "FALLBACK",
    llm: null,
    fallbackReason: isRevision
      ? "Revisi deterministik: banned words dibersihkan tanpa LLM."
      : llm.reason,
  };
}

// ---------------------------------------------------------------------------
// Single-slide micro revision
// ---------------------------------------------------------------------------

function fallbackSlideRevision(args: {
  ctx: ClientContext;
  research: ResearchOutput;
  briefPrompt: string;
  currentSlide: SlideRevisionOutput & { slideNumber: number };
  instruction: string;
}): SlideRevisionOutput {
  const banned = args.ctx.client.bannedWords;
  const instruction = args.instruction.toLowerCase();
  const product = productFor(args.ctx, args.briefPrompt);
  const detail = firstSentence(product.description, 180);

  let headline = sanitizeBannedWords(args.currentSlide.headline, banned);
  let bodyText = sanitizeBannedWords(args.currentSlide.bodyText, banned);
  let visualPrompt = sanitizeBannedWords(args.currentSlide.visualPrompt, banned);

  if (/headline|judul/.test(instruction)) {
    const angle =
      args.research.contentAngles[
        args.currentSlide.slideNumber % args.research.contentAngles.length
      ];
    headline = clip(
      sanitizeBannedWords(angle?.title ?? headline, banned) || headline,
      120,
    );
  }

  if (/singkat|pendek|ringkas/.test(instruction)) {
    bodyText = firstSentence(bodyText, 130);
    headline = clip(headline, 70);
  }

  if (/cta|ajakan|tautan bio/.test(instruction)) {
    if (!/tautan bio|link di bio/i.test(bodyText)) {
      bodyText = `${bodyText} Cek detailnya di tautan bio.`;
    }
  }

  if (/formal|profesional/.test(instruction)) {
    bodyText = bodyText.replace(/\bkamu\b/gi, "Anda");
    headline = headline.replace(/\bkamu\b/gi, "Anda");
  }

  if (/hangat|personal|dekat/.test(instruction)) {
    bodyText = `${bodyText} Kami ingin kamu merasa dekat dengan prosesnya.`;
  }

  if (!/headline|judul|singkat|pendek|ringkas|cta|ajakan|formal|profesional|hangat|personal|dekat/.test(instruction)) {
    // Unknown intent: rewrite with a grounded product sentence so the edit is visible.
    bodyText = `${firstSentence(bodyText, 180)} ${detail}`.trim();
  }

  if (bodyText.length < 30) {
    bodyText = `${detail} ${args.ctx.client.targetAudience.split(/[.!?]/)[0] ?? ""}`.trim();
  }
  if (headline.length < 3) {
    headline = clip(product.name, 90);
  }

  visualPrompt = `${visualPrompt.replace(/\.$/, "")}. Refined composition, keep brand palette ${args.ctx.client.primaryColor} and ${args.ctx.client.secondaryColor}, no text, no logo.`;

  return SlideRevisionOutputSchema.parse({
    headline: clip(headline, 160),
    bodyText: clip(bodyText, 1_000),
    visualPrompt: clip(visualPrompt, 1_500),
  });
}

export async function runSlideRevision(args: {
  ctx: ClientContext;
  research: ResearchOutput;
  briefPrompt: string;
  currentSlide: SlideRevisionOutput & { slideNumber: number };
  instruction: string;
}): Promise<SlideRevisionResult> {
  const llm = resolveLlm();

  if (llm.runtime) {
    try {
      const { object } = await generateObject({
        model: llm.runtime.model,
        schema: SlideRevisionOutputSchema,
        system: [
          "Kamu adalah Copywriter senior di agensi marketing Indonesia.",
          "Revisi HANYA satu slide yang diberikan, jangan menulis slide lain.",
          "Pertahankan tone brand dan jangan pernah memakai banned words.",
        ].join(" "),
        prompt: [
          `Brand: ${JSON.stringify(args.ctx.client)}`,
          `Research: ${JSON.stringify(args.research)}`,
          `Brief kampanye: ${args.briefPrompt}`,
          `Slide saat ini: ${JSON.stringify(args.currentSlide)}`,
          `Instruksi revisi: ${args.instruction}`,
          "Kembalikan headline, bodyText, dan visualPrompt yang sudah direvisi.",
        ].join("\n"),
        abortSignal: llmAbortSignal(),
      });

      return {
        output: SlideRevisionOutputSchema.parse(object),
        mode: "LLM",
        llm: describeLlm(llm.runtime),
      };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Panggilan LLM gagal";
      return {
        output: fallbackSlideRevision(args),
        mode: "FALLBACK",
        llm: null,
        fallbackReason: `LLM (${describeLlm(llm.runtime)}) gagal: ${message}`,
      };
    }
  }

  return {
    output: fallbackSlideRevision(args),
    mode: "FALLBACK",
    llm: null,
    fallbackReason: llm.reason,
  };
}
