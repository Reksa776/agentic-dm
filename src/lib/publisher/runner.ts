/**
 * Publish job runner + due-date sweep used when Redis is not available.
 */
import { prisma } from "@/lib/prisma";
import { publishInstagramCampaign } from "./instagram";

export type PublishJobInput = {
  campaignId: string;
  clientId: string;
};

export type PublishJobResult = {
  ok: boolean;
  campaignId: string;
  clientId: string;
  status?: string;
  externalPostId?: string | null;
  skipped?: boolean;
  error?: string;
};

export async function runPublishJob(
  input: PublishJobInput,
): Promise<PublishJobResult> {
  const { campaignId, clientId } = input;

  const campaign = await prisma.campaign.findFirst({
    where: { id: campaignId, clientId },
    select: {
      id: true,
      status: true,
      scheduledAt: true,
      externalPostId: true,
    },
  });

  if (!campaign) {
    return {
      ok: false,
      campaignId,
      clientId,
      error: "Campaign tidak ditemukan untuk client ini",
    };
  }

  if (campaign.externalPostId) {
    return {
      ok: true,
      skipped: true,
      campaignId,
      clientId,
      status: campaign.status,
      externalPostId: campaign.externalPostId,
    };
  }

  if (
    campaign.status === "SCHEDULED" &&
    campaign.scheduledAt &&
    campaign.scheduledAt.getTime() > Date.now() + 5_000
  ) {
    return {
      ok: true,
      skipped: true,
      campaignId,
      clientId,
      status: campaign.status,
      error: "Belum jatuh tempo",
    };
  }

  if (!["APPROVED", "SCHEDULED"].includes(campaign.status)) {
    return {
      ok: false,
      skipped: true,
      campaignId,
      clientId,
      status: campaign.status,
      error: `Status ${campaign.status} tidak siap publish`,
    };
  }

  const result = await publishInstagramCampaign({ campaignId, clientId });

  return {
    ok: result.ok,
    skipped: result.skipped,
    campaignId,
    clientId,
    externalPostId: result.externalPostId ?? null,
    error: result.error,
  };
}

/** Publish every SCHEDULED campaign whose scheduledAt has passed. */
export async function runDuePublishSweep(limit = 10): Promise<{
  processed: number;
  published: number;
  failed: number;
}> {
  const due = await prisma.campaign.findMany({
    where: {
      status: "SCHEDULED",
      externalPostId: null,
      scheduledAt: { lte: new Date() },
    },
    orderBy: { scheduledAt: "asc" },
    take: limit,
    select: { id: true, clientId: true },
  });

  let published = 0;
  let failed = 0;

  for (const campaign of due) {
    const result = await runPublishJob({
      campaignId: campaign.id,
      clientId: campaign.clientId,
    });

    if (result.skipped) continue;
    if (result.ok) published += 1;
    else failed += 1;
  }

  return { processed: due.length, published, failed };
}
