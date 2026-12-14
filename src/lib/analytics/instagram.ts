/**
 * Instagram Insights adapter (Tahap 5).
 *
 * Metrics are fetched for a `PUBLISHED` campaign through its
 * `Campaign.externalPostId`. Live calls only happen when
 * `INSTAGRAM_INSIGHTS_ENABLED=true`, the account token is real, and the post is
 * not a `dryrun_` post. Every other case falls back to a deterministic
 * simulator seeded from the campaign id + slide/caption characteristics, so the
 * feedback loop is fully testable locally. Both modes are recorded in
 * `Campaign.agentLogs` (agent `ANALYTICS`).
 */
import { prisma } from "@/lib/prisma";
import { agentLog, appendAgentLogs } from "@/lib/ai/agent-log";
import { parseJsonArray } from "@/lib/ai/schemas";
import { decryptAccessToken, isDemoAccessToken } from "@/lib/crypto/tokens";

const GRAPH_VERSION = "v21.0";
const GRAPH_BASE = `https://graph.facebook.com/${GRAPH_VERSION}`;

export const PERFORMANCE_THRESHOLDS = {
  engagementRate: 4.0,
  saveRate: 3.0,
} as const;

export type MetricsMode = "LIVE" | "SIMULATED";

export type CampaignMetrics = {
  campaignId: string;
  clientId: string;
  externalPostId: string | null;
  reach: number;
  impressions: number;
  likes: number;
  comments: number;
  saves: number;
  shares: number;
  engagements: number;
  /** Percentages, one decimal. */
  engagementRate: number;
  saveRate: number;
  mode: MetricsMode;
  reason?: string;
  capturedAt: string;
};

export type InsightsResult =
  | { ok: true; metrics: CampaignMetrics }
  | { ok: false; skipped?: boolean; error: string };

type RawCounts = {
  reach: number;
  impressions: number;
  likes: number;
  comments: number;
  saves: number;
  shares: number;
};

type SimulatorTraits = {
  campaignId: string;
  caption: string | null;
  hashtags: string[];
  slides: Array<{ headline: string; bodyText: string }>;
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function clamp01(value: number): number {
  return clamp(value, 0, 1);
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/** FNV-1a — stable across processes and Node versions. */
function hashString(value: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** mulberry32 PRNG: deterministic, tiny, good enough for demo metrics. */
function createRng(seed: number): () => number {
  let state = seed || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function normalizeHashtags(value: unknown): string[] {
  return parseJsonArray(value).filter(
    (item): item is string => typeof item === "string" && item.trim().length > 0,
  );
}

function buildRates(counts: RawCounts): {
  engagements: number;
  engagementRate: number;
  saveRate: number;
} {
  const engagements =
    counts.likes + counts.comments + counts.saves + counts.shares;
  const denominator = counts.reach > 0 ? counts.reach : counts.impressions;

  return {
    engagements,
    engagementRate:
      denominator > 0 ? round1((engagements / denominator) * 100) : 0,
    saveRate:
      denominator > 0 ? round1((counts.saves / denominator) * 100) : 0,
  };
}

/**
 * Deterministic "realistic" metrics. Campaigns whose slides/caption look
 * stronger (numeric hook, fuller caption, healthy hashtag count, more slides)
 * skew higher; the id-seeded roll keeps campaigns from sharing one curve.
 */
function simulateCounts(traits: SimulatorTraits): RawCounts {
  const rng = createRng(hashString(`${traits.campaignId}:insights:v1`));

  const slideCount = Math.max(1, traits.slides.length);
  const captionLength = traits.caption?.trim().length ?? 0;
  const hashtagCount = traits.hashtags.length;
  const firstHeadline = traits.slides[0]?.headline ?? "";
  const averageBodyLength =
    traits.slides.length === 0
      ? 0
      : traits.slides.reduce((total, slide) => total + slide.bodyText.length, 0) /
        traits.slides.length;

  const quality = clamp01(
    0.4 * clamp01(hashtagCount / 6) +
      0.2 * clamp01(captionLength / 600) +
      0.14 * clamp01((slideCount - 1) / 5) +
      0.12 * (/\d/.test(firstHeadline) ? 1 : 0) +
      0.06 * (firstHeadline.trim().endsWith("?") ? 1 : 0) +
      0.08 * clamp01(averageBodyLength / 320),
  );

  const targetEngagementRate = clamp(
    1.4 + quality * 3.8 + (rng() - 0.5) * 1.5,
    0.9,
    7.4,
  );
  const targetSaveRate = clamp(
    0.6 + quality * 3.2 + (rng() - 0.5) * 1.4,
    0.3,
    4.8,
  );

  const reach = Math.round(1_600 + rng() * 26_000 + quality * 16_000);
  const impressions = Math.round(reach * (1.05 + rng() * 0.5));
  const saves = Math.max(1, Math.round((reach * targetSaveRate) / 100));

  const engagementBudget = Math.max(
    Math.round((reach * targetEngagementRate) / 100),
    saves + 8,
  );
  const remaining = engagementBudget - saves;
  const likes = Math.max(1, Math.round(remaining * 0.78));
  const comments = Math.max(1, Math.round(remaining * 0.12));
  const shares = Math.max(1, Math.round(remaining * 0.1));

  return { reach, impressions, likes, comments, saves, shares };
}

async function fetchLiveCounts(input: {
  externalPostId: string;
  accessToken: string;
}): Promise<RawCounts> {
  const params = new URLSearchParams({
    metric: "impressions,reach,saved,shares,likes,comments",
    period: "lifetime",
    access_token: input.accessToken,
  });

  const response = await fetch(
    `${GRAPH_BASE}/${encodeURIComponent(input.externalPostId)}/insights?${params.toString()}`,
    { signal: AbortSignal.timeout(20_000), cache: "no-store" },
  );

  const body = (await response.json().catch(() => null)) as
    | {
        data?: Array<{ name?: string; values?: Array<{ value?: number }> }>;
        error?: { message?: string };
      }
    | null;

  if (!response.ok || body?.error) {
    throw new Error(
      body?.error?.message ??
        `Instagram Insights membalas ${response.status}`,
    );
  }

  const values = new Map<string, number>();
  for (const entry of body?.data ?? []) {
    if (!entry.name) continue;
    values.set(entry.name, Number(entry.values?.[0]?.value ?? 0));
  }

  if (values.size === 0) {
    throw new Error("Instagram Insights tidak mengembalikan metrik");
  }

  return {
    reach: values.get("reach") ?? 0,
    impressions: values.get("impressions") ?? 0,
    likes: values.get("likes") ?? 0,
    comments: values.get("comments") ?? 0,
    saves: values.get("saved") ?? 0,
    shares: values.get("shares") ?? 0,
  };
}

function formatNumber(value: number): string {
  return value.toLocaleString("id-ID");
}

async function recordMetrics(metrics: CampaignMetrics): Promise<void> {
  const label =
    metrics.mode === "LIVE"
      ? `Metrik Instagram LIVE untuk ${metrics.externalPostId ?? "post"}: reach ${formatNumber(metrics.reach)} · ER ${metrics.engagementRate.toFixed(1)}% · save ${metrics.saveRate.toFixed(1)}%.`
      : `Metrik ${metrics.externalPostId ?? "(belum ada post)"} DISIMULASIKAN: reach ${formatNumber(metrics.reach)} · ER ${metrics.engagementRate.toFixed(1)}% · save ${metrics.saveRate.toFixed(1)}%. ${metrics.reason ?? ""}`.trim();

  try {
    await appendAgentLogs(metrics.campaignId, metrics.clientId, [
      agentLog(
        "ANALYTICS",
        metrics.mode === "LIVE" ? "SUCCESS" : "WARN",
        label,
        {
          mode: metrics.mode,
          reach: metrics.reach,
          impressions: metrics.impressions,
          likes: metrics.likes,
          comments: metrics.comments,
          saves: metrics.saves,
          shares: metrics.shares,
          engagementRate: metrics.engagementRate,
          saveRate: metrics.saveRate,
          ...(metrics.reason ? { reason: metrics.reason } : {}),
        },
      ),
    ]);
  } catch (error) {
    // Metrics are still returned; the log is a trace, not a prerequisite.
    console.error(
      `[analytics:log] ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

export async function fetchCampaignMetrics(input: {
  campaignId: string;
  clientId: string;
}): Promise<InsightsResult> {
  const { campaignId, clientId } = input;

  const campaign = await prisma.campaign.findFirst({
    where: { id: campaignId, clientId },
    select: {
      id: true,
      status: true,
      externalPostId: true,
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
      ok: false,
      error: "Campaign tidak ditemukan untuk client ini",
    };
  }

  if (campaign.status !== "PUBLISHED") {
    return {
      ok: false,
      skipped: true,
      error: `Campaign berstatus ${campaign.status}; metrik hanya untuk PUBLISHED`,
    };
  }

  const account = await prisma.socialAccount.findFirst({
    where: { clientId, platform: "INSTAGRAM", isActive: true },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      accountName: true,
      platformAccountId: true,
      encryptedAccessToken: true,
    },
  });

  const dryRunReasons: string[] = [];
  if (process.env.INSTAGRAM_INSIGHTS_ENABLED !== "true") {
    dryRunReasons.push("INSTAGRAM_INSIGHTS_ENABLED belum true");
  }
  if (!account) {
    dryRunReasons.push("akun Instagram aktif tidak ditemukan");
  } else {
    if (!account.platformAccountId) {
      dryRunReasons.push("platformAccountId Instagram kosong");
    }
    if (isDemoAccessToken(account.encryptedAccessToken)) {
      dryRunReasons.push("access token demo (seed-only)");
    }
  }
  if (!campaign.externalPostId) {
    dryRunReasons.push("externalPostId kosong");
  } else if (campaign.externalPostId.startsWith("dryrun_")) {
    dryRunReasons.push("post dry-run (tidak ada media nyata)");
  }

  const hashtags = normalizeHashtags(campaign.hashtags);
  const traits: SimulatorTraits = {
    campaignId: campaign.id,
    caption: campaign.caption,
    hashtags,
    slides: campaign.slides,
  };

  let mode: MetricsMode;
  let reason: string | undefined;
  let counts: RawCounts;

  if (dryRunReasons.length > 0) {
    mode = "SIMULATED";
    reason = dryRunReasons.join("; ");
    counts = simulateCounts(traits);
  } else {
    try {
      const accessToken = decryptAccessToken(account!.encryptedAccessToken);
      counts = await fetchLiveCounts({
        externalPostId: campaign.externalPostId!,
        accessToken,
      });
      mode = "LIVE";

      await prisma.socialAccount.updateMany({
        where: { id: account!.id, clientId },
        data: { lastSyncedAt: new Date() },
      });
    } catch (error) {
      mode = "SIMULATED";
      reason = `Instagram Insights gagal (${error instanceof Error ? error.message : "unknown"}); memakai simulator deterministik`;
      counts = simulateCounts(traits);
    }
  }

  const rates = buildRates(counts);
  const metrics: CampaignMetrics = {
    campaignId: campaign.id,
    clientId,
    externalPostId: campaign.externalPostId,
    ...counts,
    ...rates,
    mode,
    ...(reason ? { reason } : {}),
    capturedAt: new Date().toISOString(),
  };

  await recordMetrics(metrics);

  return { ok: true, metrics };
}
