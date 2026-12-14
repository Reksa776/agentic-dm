/**
 * Zod contracts shared by the AI pipeline and the API layer.
 *
 * These schemas are the single source of truth for:
 * - Brand DNA parsed out of Prisma `Json` columns
 * - What each agent is allowed to return
 * - The append-only `Campaign.agentLogs` trace
 */
import { z } from "zod";

// ---------------------------------------------------------------------------
// Prisma Json helpers
// ---------------------------------------------------------------------------

/**
 * Prisma returns `Json` columns as already-parsed values, but seeds/imports can
 * hand us JSON strings. Normalise both shapes before schema validation.
 */
export function parseJsonArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (typeof value === "string") {
    try {
      const parsed: unknown = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

export function parseJsonObject(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  if (typeof value === "string") {
    try {
      const parsed: unknown = JSON.parse(value);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return {};
    }
  }
  return {};
}

// ---------------------------------------------------------------------------
// Brand DNA
// ---------------------------------------------------------------------------

export const ProductSchema = z.object({
  name: z.string().trim().min(1).max(160),
  description: z.string().trim().max(2_000).default(""),
  priceIdr: z.number().int().nonnegative().optional(),
  isHero: z.boolean().default(false),
});

export type Product = z.infer<typeof ProductSchema>;

export const BrandDnaSchema = z.object({
  id: z.string().min(1),
  slug: z.string().min(1),
  name: z.string().min(1),
  industry: z.string().min(1),
  logoUrl: z.string().nullable().optional(),
  primaryColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, "primaryColor must be a #RRGGBB hex value"),
  secondaryColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, "secondaryColor must be a #RRGGBB hex value"),
  fontFamily: z.string().min(1),
  toneOfVoice: z.string().min(1),
  targetAudience: z.string().min(1),
  bannedWords: z.preprocess(
    parseJsonArray,
    z.array(z.string().trim().min(1)).default([]),
  ),
  products: z.preprocess(parseJsonArray, z.array(ProductSchema).default([])),
  timezone: z.string().min(1).default("Asia/Jakarta"),
});

export type BrandDna = z.infer<typeof BrandDnaSchema>;

// ---------------------------------------------------------------------------
// Researcher
// ---------------------------------------------------------------------------

export const ResearchTrendSchema = z.object({
  topic: z.string().trim().min(2).max(200),
  momentum: z.string().trim().min(1).max(120),
  insight: z.string().trim().max(600).default(""),
});

export const ResearchAngleSchema = z.object({
  title: z.string().trim().min(2).max(160),
  rationale: z.string().trim().max(600).default(""),
  hook: z.string().trim().max(280).default(""),
});

export const ResearchSourceSchema = z.object({
  title: z.string().trim().min(1).max(300),
  url: z.string().url(),
  provider: z.string().trim().min(1).max(60),
});

export const ResearchOutputSchema = z.object({
  trends: z.array(ResearchTrendSchema).min(1).max(8),
  contentAngles: z.array(ResearchAngleSchema).min(1).max(8),
  hashtags: z
    .array(
      z
        .string()
        .trim()
        .regex(/^#[\p{L}\p{N}_]+$/u, "hashtag must start with # and contain no spaces"),
    )
    .min(1)
    .max(12),
  sources: z.array(ResearchSourceSchema).max(10).default([]),
  /** How this research was produced; surfaced in agent logs and the UI. */
  mode: z.enum(["LLM", "SEARCH", "FALLBACK"]).default("FALLBACK"),
  fallbackReason: z.string().max(500).optional(),
});

export type ResearchOutput = z.infer<typeof ResearchOutputSchema>;

// ---------------------------------------------------------------------------
// Copywriter
// ---------------------------------------------------------------------------

export const CopySlideSchema = z.object({
  slideNumber: z.number().int().min(1).max(10),
  headline: z.string().trim().min(1).max(160),
  bodyText: z.string().trim().min(1).max(1_000),
  visualPrompt: z.string().trim().min(1).max(1_500),
});

export const CopywriterOutputSchema = z
  .object({
    caption: z.string().trim().min(1).max(2_200),
    hashtags: z
      .array(
        z
          .string()
          .trim()
          .regex(
            /^#[\p{L}\p{N}_]+$/u,
            "hashtag must start with # and contain no spaces",
          ),
      )
      .min(1)
      .max(12),
    slides: z.array(CopySlideSchema).min(1).max(10),
  })
  .superRefine((value, ctx) => {
    const seen = new Set<number>();
    value.slides.forEach((slide, index) => {
      if (seen.has(slide.slideNumber)) {
        ctx.addIssue({
          code: "custom",
          path: ["slides", index, "slideNumber"],
          message: `Duplicate slideNumber ${slide.slideNumber}`,
        });
      }
      seen.add(slide.slideNumber);
      if (slide.slideNumber !== index + 1) {
        ctx.addIssue({
          code: "custom",
          path: ["slides", index, "slideNumber"],
          message: "Slides must be sequential starting at 1",
        });
      }
    });
  });

export type CopywriterOutput = z.infer<typeof CopywriterOutputSchema>;

export const SlideRevisionOutputSchema = z.object({
  headline: z.string().trim().min(1).max(160),
  bodyText: z.string().trim().min(1).max(1_000),
  visualPrompt: z.string().trim().min(1).max(1_500),
});

export type SlideRevisionOutput = z.infer<typeof SlideRevisionOutputSchema>;

// ---------------------------------------------------------------------------
// Critic / QA
// ---------------------------------------------------------------------------

export const QA_PASS_THRESHOLD = 8;
export const MAX_QA_REVISIONS = 2;

export const CriticViolationSchema = z.object({
  rule: z.string().trim().min(1).max(120),
  detail: z.string().trim().min(1).max(800),
  severity: z.enum(["LOW", "MEDIUM", "HIGH"]),
  slideNumber: z.number().int().min(1).max(10).optional(),
});

export type CriticViolation = z.infer<typeof CriticViolationSchema>;

export const CriticOutputSchema = z.object({
  qaScore: z.number().min(0).max(10),
  passed: z.boolean(),
  violations: z.array(CriticViolationSchema).max(30).default([]),
  revisionInstructions: z.array(z.string().trim().min(1).max(500)).max(12).default([]),
});

export type CriticOutput = z.infer<typeof CriticOutputSchema>;

/** Round to one decimal and hard-clamp to the 0.0–10.0 scale used by the DB. */
export function clampQaScore(score: number): number {
  const safe = Number.isFinite(score) ? score : 0;
  return Math.min(10, Math.max(0, Math.round(safe * 10) / 10));
}

// ---------------------------------------------------------------------------
// Agent log (append-only)
// ---------------------------------------------------------------------------

export const AGENT_NAMES = [
  "ORCHESTRATOR",
  "STRATEGIST",
  "RESEARCHER",
  "COPYWRITER",
  "VISUAL",
  "CRITIC",
  "EDITOR",
  "QUEUE",
  "PUBLISHER",
  "ANALYTICS",
] as const;

export const AgentLogEntrySchema = z.object({
  at: z.iso.datetime(),
  agent: z.enum(AGENT_NAMES),
  type: z.enum(["INFO", "SUCCESS", "WARN", "ERROR"]),
  message: z.string().trim().min(1).max(2_000),
  meta: z.record(z.string(), z.unknown()).optional(),
});

export type AgentLogEntry = z.infer<typeof AgentLogEntrySchema>;
export type AgentLogInput = Omit<AgentLogEntry, "at"> & { at?: string };

export const AgentLogsSchema = z.array(AgentLogEntrySchema);

export function createAgentLog(input: AgentLogInput): AgentLogEntry {
  return AgentLogEntrySchema.parse({
    at: input.at ?? new Date().toISOString(),
    agent: input.agent,
    type: input.type,
    message: input.message,
    ...(input.meta ? { meta: input.meta } : {}),
  });
}

// ---------------------------------------------------------------------------
// API request contracts
// ---------------------------------------------------------------------------

export const CampaignFormatSchema = z.enum([
  "IG_CAROUSEL",
  "SINGLE_POST",
  "TIKTOK_REELS_SCRIPT",
]);

export const CampaignStatusSchema = z.enum([
  "QUEUED",
  "RESEARCHING",
  "GENERATING",
  "QA_REVIEW",
  "READY",
  "APPROVED",
  "SCHEDULED",
  "PUBLISHED",
  "FAILED",
]);

export const CreateCampaignInputSchema = z.object({
  clientId: z.string().trim().min(1),
  briefPrompt: z.string().trim().min(10).max(4_000),
  format: CampaignFormatSchema,
  scheduledAt: z.iso.datetime().optional(),
});

export const UpdateClientInputSchema = z
  .object({
    name: z.string().trim().min(1).max(160).optional(),
    industry: z.string().trim().min(1).max(160).optional(),
    logoUrl: z.string().url().nullable().optional(),
    primaryColor: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/, "primaryColor must be a #RRGGBB hex value")
      .optional(),
    secondaryColor: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/, "secondaryColor must be a #RRGGBB hex value")
      .optional(),
    fontFamily: z.string().trim().min(1).max(120).optional(),
    toneOfVoice: z.string().trim().min(10).max(2_000).optional(),
    targetAudience: z.string().trim().min(10).max(2_000).optional(),
    bannedWords: z.array(z.string().trim().min(1).max(120)).max(100).optional(),
    products: z.array(ProductSchema).max(50).optional(),
    timezone: z.string().trim().min(1).max(80).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one Brand DNA field is required",
  });

export const UpdateSlideInputSchema = z
  .object({
    headline: z.string().trim().min(1).max(160).optional(),
    bodyText: z.string().trim().min(1).max(1_000).optional(),
    visualPrompt: z.string().trim().min(1).max(1_500).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one slide field is required",
  });

export const UpdateCampaignInputSchema = z
  .object({
    caption: z.string().trim().max(2_200).optional(),
    hashtags: z
      .array(
        z
          .string()
          .trim()
          .regex(
            /^#[\p{L}\p{N}_]+$/u,
            "hashtag harus diawali # dan tanpa spasi",
          ),
      )
      .max(12)
      .optional(),
    scheduledAt: z.iso.datetime().nullable().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "Minimal satu field campaign harus diisi",
  });

export const ReviseSlideInputSchema = z.object({
  instruction: z.string().trim().min(3).max(1_000),
});

export const ApproveCampaignInputSchema = z
  .object({
    scheduledAt: z.iso.datetime().nullable().optional(),
  })
  .default({});

export type ApproveCampaignInput = z.infer<typeof ApproveCampaignInputSchema>;

export const AnalyticsSyncInputSchema = z
  .object({
    /** Bypass the 72-hour age gate (manual sync / testing). */
    forceAllPublished: z.boolean().optional(),
    lookbackHours: z.number().int().min(1).max(720).optional(),
    limit: z.number().int().min(1).max(200).optional(),
  })
  .default({});

export type AnalyticsSyncInput = z.infer<typeof AnalyticsSyncInputSchema>;

export const LoginInputSchema = z.object({
  email: z
    .string()
    .trim()
    .min(3)
    .max(191)
    .regex(/^[^@\s]+@[^@\s]+\.[^@\s]+$/, "Format email tidak valid"),
  password: z.string().min(1, "Password wajib diisi").max(200),
});

export type LoginInput = z.infer<typeof LoginInputSchema>;

export const CreateWinningPatternInputSchema = z.object({
  patternSummary: z.string().trim().min(10).max(2_000),
  metricHighlight: z.string().trim().min(2).max(120),
  sourceCampaignId: z.string().trim().min(1).optional(),
});

export type CreateWinningPatternInput = z.infer<
  typeof CreateWinningPatternInputSchema
>;

export type CreateCampaignInput = z.infer<typeof CreateCampaignInputSchema>;
export type UpdateClientInput = z.infer<typeof UpdateClientInputSchema>;
export type UpdateSlideInput = z.infer<typeof UpdateSlideInputSchema>;
export type ReviseSlideInput = z.infer<typeof ReviseSlideInputSchema>;
export type UpdateCampaignInput = z.infer<typeof UpdateCampaignInputSchema>;
