/**
 * Analytics sweep (Tahap 5).
 *
 * Processes PUBLISHED campaigns that are old enough to have meaningful metrics
 * (>= 72 hours by default) and distils winning patterns. `forceAllPublished`
 * bypasses the age gate for instant testing / manual sync.
 */
import { prisma } from "@/lib/prisma";
import { distillCampaign, type DistillResult } from "@/lib/ai/distiller";

export const DEFAULT_LOOKBACK_HOURS = 72;

export type AnalyticsSweepOptions = {
  forceAllPublished?: boolean;
  lookbackHours?: number;
  limit?: number;
  clientId?: string;
};

export type AnalyticsSweepResult = {
  scanned: number;
  extracted: number;
  duplicates: number;
  belowThreshold: number;
  failed: number;
  simulated: number;
  forceAllPublished: boolean;
  lookbackHours: number;
  results: DistillResult[];
};

function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.round(value)));
}

export async function runAnalyticsSweep(
  options: AnalyticsSweepOptions = {},
): Promise<AnalyticsSweepResult> {
  const lookbackHours = clampInt(
    options.lookbackHours ??
      Number(process.env.ANALYTICS_MIN_AGE_HOURS ?? DEFAULT_LOOKBACK_HOURS),
    1,
    720,
  );
  const limit = clampInt(options.limit ?? 25, 1, 200);
  const forceAllPublished = options.forceAllPublished === true;
  const cutoff = new Date(Date.now() - lookbackHours * 60 * 60 * 1_000);

  const campaigns = await prisma.campaign.findMany({
    where: {
      status: "PUBLISHED",
      ...(options.clientId ? { clientId: options.clientId } : {}),
      ...(forceAllPublished
        ? {}
        : {
            OR: [
              { publishedAt: { lte: cutoff } },
              { publishedAt: null, updatedAt: { lte: cutoff } },
            ],
          }),
    },
    orderBy: [{ publishedAt: "asc" }, { createdAt: "asc" }],
    take: limit,
    select: { id: true, clientId: true },
  });

  const results: DistillResult[] = [];

  for (const campaign of campaigns) {
    try {
      results.push(
        await distillCampaign({
          campaignId: campaign.id,
          clientId: campaign.clientId,
        }),
      );
    } catch (error) {
      results.push({
        campaignId: campaign.id,
        clientId: campaign.clientId,
        outcome: "ERROR",
        message: "Sweep analytics gagal",
        error: error instanceof Error ? error.message : "unknown",
      });
    }
  }

  const count = (outcome: DistillResult["outcome"]) =>
    results.filter((result) => result.outcome === outcome).length;

  return {
    scanned: campaigns.length,
    extracted: count("EXTRACTED"),
    duplicates: count("DUPLICATE"),
    belowThreshold: count("BELOW_THRESHOLD"),
    failed: count("ERROR"),
    simulated: results.filter((result) => result.metrics?.mode === "SIMULATED")
      .length,
    forceAllPublished,
    lookbackHours,
    results,
  };
}
