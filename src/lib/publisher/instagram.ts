/**
 * Instagram Business publisher.
 *
 * The access token is decrypted on the server only and never returned to a
 * client. Seeded demo tokens (`seed-only:...`) and disabled live mode both run
 * in dry-run: a `dryrun_` externalPostId is recorded with no network call.
 *
 * Publishing is claimed atomically: an APPROVED/SCHEDULED campaign with no
 * externalPostId is moved to PUBLISHED in a single conditional UPDATE, so two
 * concurrent workers cannot publish the same campaign twice.
 */
import { prisma } from "@/lib/prisma";
import { agentLog, appendAgentLogs } from "@/lib/ai/agent-log";
import { decryptAccessToken, isDemoAccessToken } from "@/lib/crypto/tokens";

const GRAPH_VERSION = "v21.0";
const GRAPH_BASE = `https://graph.facebook.com/${GRAPH_VERSION}`;

export type InstagramPublishResult = {
  ok: boolean;
  skipped?: boolean;
  mode: "LIVE" | "DRY_RUN";
  externalPostId?: string | null;
  reason?: string;
  error?: string;
};

function normalizeHashtags(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item): item is string => typeof item === "string" && item.trim().length > 0,
  );
}

function toPublicUrl(url: string, base: string | null): string | null {
  if (/^https?:\/\//i.test(url)) return url;
  if (!base) return null;

  try {
    return new URL(url, base.endsWith("/") ? base : `${base}/`).toString();
  } catch {
    return null;
  }
}

async function graphPost(
  path: string,
  params: Record<string, string>,
): Promise<string> {
  const response = await fetch(`${GRAPH_BASE}/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params),
    signal: AbortSignal.timeout(45_000),
  });

  const body = (await response.json().catch(() => null)) as
    | { id?: string; error?: { message?: string } }
    | null;

  if (!response.ok || !body?.id) {
    throw new Error(
      body?.error?.message ?? `Instagram Graph API membalas ${response.status}`,
    );
  }

  return body.id;
}

async function publishToGraph(args: {
  accessToken: string;
  igUserId: string;
  imageUrls: string[];
  caption: string;
}): Promise<string> {
  const { accessToken, igUserId, imageUrls, caption } = args;

  if (imageUrls.length === 1) {
    const containerId = await graphPost(`${igUserId}/media`, {
      image_url: imageUrls[0],
      caption,
      access_token: accessToken,
    });
    return graphPost(`${igUserId}/media_publish`, {
      creation_id: containerId,
      access_token: accessToken,
    });
  }

  const itemIds: string[] = [];
  for (const imageUrl of imageUrls) {
    itemIds.push(
      await graphPost(`${igUserId}/media`, {
        image_url: imageUrl,
        is_carousel_item: "true",
        access_token: accessToken,
      }),
    );
  }

  const carouselId = await graphPost(`${igUserId}/media`, {
    media_type: "CAROUSEL",
    children: itemIds.join(","),
    caption,
    access_token: accessToken,
  });

  return graphPost(`${igUserId}/media_publish`, {
    creation_id: carouselId,
    access_token: accessToken,
  });
}

async function failPublish(
  campaignId: string,
  clientId: string,
  message: string,
): Promise<InstagramPublishResult> {
  const failureReason = message.slice(0, 1_000);

  await prisma.campaign.updateMany({
    where: { id: campaignId, clientId },
    data: { status: "APPROVED", publishedAt: null, failureReason },
  });

  try {
    await appendAgentLogs(campaignId, clientId, [
      agentLog("PUBLISHER", "ERROR", `Publish Instagram gagal: ${failureReason}`, {
        status: "APPROVED",
      }),
    ]);
  } catch {
    // Logging must not hide the original publish error.
  }

  return { ok: false, mode: "LIVE", error: failureReason };
}

export async function publishInstagramCampaign(input: {
  campaignId: string;
  clientId: string;
}): Promise<InstagramPublishResult> {
  const { campaignId, clientId } = input;

  const campaign = await prisma.campaign.findFirst({
    where: { id: campaignId, clientId },
    select: {
      id: true,
      status: true,
      caption: true,
      hashtags: true,
      externalPostId: true,
      client: { select: { name: true } },
      slides: {
        orderBy: { slideNumber: "asc" },
        select: { slideNumber: true, headline: true, finalRenderedUrl: true },
      },
    },
  });

  if (!campaign) {
    return {
      ok: false,
      mode: "DRY_RUN",
      error: "Campaign tidak ditemukan untuk client ini",
    };
  }

  if (campaign.externalPostId) {
    return {
      ok: true,
      skipped: true,
      mode: "DRY_RUN",
      externalPostId: campaign.externalPostId,
    };
  }

  if (!["APPROVED", "SCHEDULED"].includes(campaign.status)) {
    return {
      ok: false,
      mode: "DRY_RUN",
      error: `Campaign berstatus ${campaign.status}; publish dilewati`,
    };
  }

  const claimed = await prisma.campaign.updateMany({
    where: {
      id: campaignId,
      clientId,
      externalPostId: null,
      status: { in: ["APPROVED", "SCHEDULED"] },
    },
    // Claim marker: a concurrent publisher sees PUBLISHED and backs off.
    data: { status: "PUBLISHED", publishedAt: new Date() },
  });

  if (claimed.count === 0) {
    const current = await prisma.campaign.findFirst({
      where: { id: campaignId, clientId },
      select: { externalPostId: true, status: true },
    });

    if (current?.externalPostId) {
      return {
        ok: true,
        skipped: true,
        mode: "DRY_RUN",
        externalPostId: current.externalPostId,
      };
    }

    return {
      ok: false,
      mode: "DRY_RUN",
      error: `Campaign berstatus ${current?.status ?? "UNKNOWN"}; publish dilewati`,
    };
  }

  try {
    const account = await prisma.socialAccount.findFirst({
      where: { clientId, platform: "INSTAGRAM", isActive: true },
      orderBy: { createdAt: "asc" },
      select: {
        accountName: true,
        platformAccountId: true,
        encryptedAccessToken: true,
      },
    });

    const baseUrl = process.env.PUBLIC_BASE_URL?.trim() || null;
    const liveEnabled = process.env.INSTAGRAM_PUBLISH_ENABLED === "true";
    const demoToken = !account || isDemoAccessToken(account.encryptedAccessToken);

    const dryRunReasons: string[] = [];
    if (!liveEnabled) dryRunReasons.push("INSTAGRAM_PUBLISH_ENABLED belum true");
    if (!baseUrl) dryRunReasons.push("PUBLIC_BASE_URL kosong");
    if (!account) dryRunReasons.push("akun Instagram aktif tidak ditemukan");
    if (!account?.platformAccountId) {
      dryRunReasons.push("platformAccountId Instagram kosong");
    }
    if (demoToken) dryRunReasons.push("access token demo (seed-only)");

    const imageUrls = campaign.slides
      .map((slide) => (slide.finalRenderedUrl ? toPublicUrl(slide.finalRenderedUrl, baseUrl) : null))
      .filter((url): url is string => Boolean(url));

    if (campaign.slides.length === 0) {
      return await failPublish(campaignId, clientId, "Campaign belum memiliki slide");
    }

    const hashtags = normalizeHashtags(campaign.hashtags);
    const caption = [campaign.caption ?? campaign.slides[0]?.headline ?? "", hashtags.join(" ")]
      .filter((part) => part.trim().length > 0)
      .join("\n\n")
      .slice(0, 2_200);

    if (dryRunReasons.length > 0) {
      const externalPostId = `dryrun_ig_${Date.now().toString(36)}_${campaignId.slice(-6)}`;
      const reason = dryRunReasons.join("; ");

      await prisma.campaign.updateMany({
        where: { id: campaignId, clientId },
        data: {
          status: "PUBLISHED",
          publishedAt: new Date(),
          externalPostId,
          failureReason: null,
        },
      });

      await appendAgentLogs(campaignId, clientId, [
        agentLog(
          "PUBLISHER",
          "WARN",
          `Publish Instagram DRY-RUN: ${externalPostId}. ${reason}. Tidak ada panggilan API nyata.`,
          {
            mode: "DRY_RUN",
            externalPostId,
            reason,
            account: account?.accountName ?? null,
            slides: campaign.slides.length,
          },
        ),
      ]);

      return {
        ok: true,
        mode: "DRY_RUN",
        externalPostId,
        reason,
      };
    }

    if (imageUrls.length !== campaign.slides.length) {
      return await failPublish(
        campaignId,
        clientId,
        "Sebagian slide belum memiliki PNG final; render ulang sebelum publish.",
      );
    }

    const accessToken = decryptAccessToken(account!.encryptedAccessToken);
    const externalPostId = await publishToGraph({
      accessToken,
      igUserId: account!.platformAccountId!,
      imageUrls,
      caption,
    });

    await prisma.campaign.updateMany({
      where: { id: campaignId, clientId },
      data: {
        status: "PUBLISHED",
        publishedAt: new Date(),
        externalPostId,
        failureReason: null,
      },
    });

    await appendAgentLogs(campaignId, clientId, [
      agentLog(
        "PUBLISHER",
        "SUCCESS",
        `Dipublikasikan ke Instagram @${account!.accountName} (${externalPostId}); ${imageUrls.length} slide.`,
        {
          mode: "LIVE",
          externalPostId,
          account: account!.accountName,
          slides: imageUrls.length,
        },
      ),
    ]);

    return { ok: true, mode: "LIVE", externalPostId };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Publish Instagram gagal";
    return await failPublish(campaignId, clientId, message);
  }
}
