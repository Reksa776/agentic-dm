/**
 * Pattern Distiller Agent (Tahap 5).
 *
 * Evaluates measured metrics for a `PUBLISHED` campaign and, when it clears the
 * performance threshold, writes one `WinningPattern` that the context loader
 * feeds into the next generation run.
 *
 * Idempotency: a `sourceCampaignId` may only ever produce one pattern. The check
 * runs inside a process-wide serialization chain so a worker sweep and a manual
 * sync cannot create two rows for the same campaign.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { agentLog, appendAgentLogs } from "@/lib/ai/agent-log";
import {
  PERFORMANCE_THRESHOLDS,
  fetchCampaignMetrics,
  type CampaignMetrics,
} from "@/lib/analytics/instagram";

export type DistillOutcome =
  | "EXTRACTED"
  | "DUPLICATE"
  | "BELOW_THRESHOLD"
  | "SKIPPED"
  | "ERROR";

export type DistilledPattern = {
  id: string;
  patternSummary: string;
  metricHighlight: string;
  sourceCampaignId: string | null;
  createdAt: Date;
};

export type DistillResult = {
  campaignId: string;
  clientId: string;
  outcome: DistillOutcome;
  pattern?: DistilledPattern;
  metrics?: CampaignMetrics;
  message: string;
  error?: string;
};

export function passesPerformanceThreshold(
  metrics: Pick<CampaignMetrics, "engagementRate" | "saveRate">,
): boolean {
  return (
    metrics.engagementRate >= PERFORMANCE_THRESHOLDS.engagementRate ||
    metrics.saveRate >= PERFORMANCE_THRESHOLDS.saveRate
  );
}

function truncate(value: string, max: number): string {
  return value.length <= max ? value : `${value.slice(0, max - 1).trimEnd()}…`;
}

function buildPatternSummary(input: {
  format: string;
  slides: Array<{ headline: string; bodyText: string }>;
  captionLength: number;
  hashtagCount: number;
  metrics: CampaignMetrics;
}): string {
  const { format, slides, captionLength, hashtagCount, metrics } = input;
  const slideCount = slides.length;

  const formatLabel =
    format === "IG_CAROUSEL"
      ? `Carousel ${slideCount} slide`
      : format === "SINGLE_POST"
        ? "Single post"
        : `Script Reels ${slideCount} adegan`;

  const hook = slides[0]?.headline?.trim() ?? "";
  const hookStyle = /\d/.test(hook)
    ? "angka"
    : hook.endsWith("?")
      ? "pertanyaan"
      : "pernyataan";
  const captionBucket =
    captionLength >= 450
      ? "panjang"
      : captionLength >= 150
        ? "sedang"
        : "ringkas";

  const driver =
    metrics.saveRate >= PERFORMANCE_THRESHOLDS.saveRate &&
    metrics.engagementRate < PERFORMANCE_THRESHOLDS.engagementRate
      ? "save rate"
      : "engagement";

  const lead = `${formatLabel}${hook ? ` dengan hook ${hookStyle} "${truncate(hook, 70)}"` : ""}`;

  return `${lead}, caption ${captionBucket} (${captionLength} karakter) dan ${hashtagCount} hashtag menonjol lewat ${driver}: ER ${metrics.engagementRate.toFixed(1)}% · save ${metrics.saveRate.toFixed(1)}%. Pertahankan struktur ini untuk brief serupa.`;
}

// ---------------------------------------------------------------------------
// Serialization + idempotency
// ---------------------------------------------------------------------------

let distillChain: Promise<unknown> = Promise.resolve();

function serialize<T>(task: () => Promise<T>): Promise<T> {
  const run = distillChain.then(task, task);
  distillChain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

async function distillUnlocked(input: {
  campaignId: string;
  clientId: string;
}): Promise<DistillResult> {
  const { campaignId, clientId } = input;

  const campaign = await prisma.campaign.findFirst({
    where: { id: campaignId, clientId },
    select: {
      id: true,
      status: true,
      format: true,
      caption: true,
      hashtags: true,
      slides: {
        orderBy: { slideNumber: "asc" },
        select: { headline: true, bodyText: true },
      },
    },
  });

  if (!campaign) {
    return {
      campaignId,
      clientId,
      outcome: "SKIPPED",
      message: "Campaign tidak ditemukan untuk client ini",
      error: "Campaign tidak ditemukan untuk client ini",
    };
  }

  if (campaign.status !== "PUBLISHED") {
    return {
      campaignId,
      clientId,
      outcome: "SKIPPED",
      message: `Campaign berstatus ${campaign.status}; distilasi hanya untuk PUBLISHED`,
    };
  }

  const insights = await fetchCampaignMetrics({ campaignId, clientId });
  if (!insights.ok) {
    return {
      campaignId,
      clientId,
      outcome: insights.skipped ? "SKIPPED" : "ERROR",
      message: insights.error,
      error: insights.error,
    };
  }

  const metrics = insights.metrics;

  if (!passesPerformanceThreshold(metrics)) {
    return {
      campaignId,
      clientId,
      outcome: "BELOW_THRESHOLD",
      metrics,
      message: `ER ${metrics.engagementRate.toFixed(1)}% dan save rate ${metrics.saveRate.toFixed(1)}% masih di bawah ambang (${PERFORMANCE_THRESHOLDS.engagementRate}% / ${PERFORMANCE_THRESHOLDS.saveRate}%).`,
    };
  }

  // Idempotent: one pattern per source campaign.
  const existing = await prisma.winningPattern.findFirst({
    where: { clientId, sourceCampaignId: campaignId },
    select: { id: true },
  });

  if (existing) {
    return {
      campaignId,
      clientId,
      outcome: "DUPLICATE",
      metrics,
      message: `Winning pattern untuk campaign ini sudah ada (${existing.id}).`,
    };
  }

  const patternSummary = buildPatternSummary({
    format: campaign.format,
    slides: campaign.slides,
    captionLength: campaign.caption?.trim().length ?? 0,
    hashtagCount: Array.isArray(campaign.hashtags)
      ? campaign.hashtags.filter(
          (tag): tag is string =>
            typeof tag === "string" && tag.trim().length > 0,
        ).length
      : 0,
    metrics,
  });

  const metricHighlight = `ER ${metrics.engagementRate.toFixed(1)}% · save ${metrics.saveRate.toFixed(1)}%`;

  let pattern;
  try {
    pattern = await prisma.winningPattern.create({
      data: {
        clientId,
        patternSummary,
        metricHighlight,
        sourceCampaignId: campaignId,
      },
      select: {
        id: true,
        patternSummary: true,
        metricHighlight: true,
        sourceCampaignId: true,
        createdAt: true,
      },
    });
  } catch (error) {
    // The unique index on sourceCampaignId is the cross-process safety net:
    // another worker won the race, so this campaign already has its pattern.
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return {
        campaignId,
        clientId,
        outcome: "DUPLICATE",
        metrics,
        message: "Winning pattern untuk campaign ini baru saja dibuat proses lain.",
      };
    }
    throw error;
  }

  try {
    await appendAgentLogs(campaignId, clientId, [
      agentLog(
        "ANALYTICS",
        "SUCCESS",
        `Winning pattern diekstrak (${pattern.id}): ${metricHighlight}. Pola ini dipakai context loader pada brief berikutnya.`,
        {
          patternId: pattern.id,
          mode: metrics.mode,
          engagementRate: metrics.engagementRate,
          saveRate: metrics.saveRate,
        },
      ),
    ]);
  } catch (error) {
    console.error(
      `[distiller:log] ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  return {
    campaignId,
    clientId,
    outcome: "EXTRACTED",
    pattern,
    metrics,
    message: `Winning pattern baru: ${metricHighlight}.`,
  };
}

export function distillCampaign(input: {
  campaignId: string;
  clientId: string;
}): Promise<DistillResult> {
  return serialize(() => distillUnlocked(input));
}
