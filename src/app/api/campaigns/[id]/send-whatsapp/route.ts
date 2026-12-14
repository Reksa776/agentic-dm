import { prisma } from "@/lib/prisma";
import {
  handleRouteError,
  jsonError,
  requireClientId,
} from "@/lib/api/http";
import { agentLog, appendAgentLogs } from "@/lib/ai/agent-log";
import { ensureCampaignRendered } from "@/lib/renderer";
import { assertClientAccess, requireSessionUser } from "@/lib/auth/session";
import { sendWhatsAppPreview } from "@/lib/whatsapp/client";

type RouteParams = { params: Promise<{ id: string }> };

const ACTIVE_STATUSES = ["QUEUED", "RESEARCHING", "GENERATING"];

function absoluteUrl(url: string, origin: string): string {
  if (/^https?:\/\//i.test(url)) return url;
  try {
    return new URL(url, origin).toString();
  } catch {
    return url;
  }
}

function maskRecipient(value: string | null): string | null {
  if (!value) return null;
  return value.replace(/.(?=.{4})/g, "•");
}

export async function POST(
  request: Request,
  { params }: RouteParams,
): Promise<Response> {
  try {
    const user = await requireSessionUser();
    const clientId = requireClientId(request);
    if (clientId instanceof Response) return clientId;
    await assertClientAccess(user.id, clientId);

    const { id } = await params;

    const campaign = await prisma.campaign.findFirst({
      where: { id, clientId },
      select: {
        id: true,
        status: true,
        caption: true,
        externalPostId: true,
        client: { select: { name: true } },
        slides: {
          orderBy: { slideNumber: "asc" },
          select: {
            slideNumber: true,
            headline: true,
            finalRenderedUrl: true,
          },
        },
      },
    });

    if (!campaign) {
      return jsonError("Campaign tidak ditemukan untuk client ini", 404);
    }

    if (ACTIVE_STATUSES.includes(campaign.status)) {
      return jsonError(
        `Campaign sedang diproses (${campaign.status}); preview WA ditolak`,
        409,
      );
    }

    if (campaign.slides.length === 0) {
      return jsonError("Campaign belum memiliki slide untuk dipreview", 409);
    }

    if (campaign.slides.some((slide) => !slide.finalRenderedUrl)) {
      await ensureCampaignRendered(id, clientId);
    }

    const refreshed = await prisma.campaign.findFirst({
      where: { id, clientId },
      select: {
        id: true,
        status: true,
        caption: true,
        externalPostId: true,
        client: { select: { name: true } },
        slides: {
          orderBy: { slideNumber: "asc" },
          select: {
            slideNumber: true,
            headline: true,
            finalRenderedUrl: true,
          },
        },
      },
    });

    if (!refreshed) {
      return jsonError("Campaign tidak ditemukan untuk client ini", 404);
    }

    const missing = refreshed.slides.filter(
      (slide) => !slide.finalRenderedUrl,
    );

    if (missing.length > 0) {
      await appendAgentLogs(id, clientId, [
        agentLog(
          "VISUAL",
          "ERROR",
          `Preview WA dibatalkan: ${missing.length} slide belum punya PNG final.`,
          { missing: missing.map((slide) => slide.slideNumber) },
        ),
      ]);
      return jsonError(
        "Render PNG gagal untuk sebagian slide; preview WA tidak dikirim",
        502,
        { missing: missing.map((slide) => slide.slideNumber) },
      );
    }

    const origin =
      process.env.PUBLIC_BASE_URL?.trim() ||
      process.env.NEXT_PUBLIC_APP_URL?.trim() ||
      new URL(request.url).origin;

    const mediaUrls = refreshed.slides.map((slide) =>
      absoluteUrl(slide.finalRenderedUrl!, origin),
    );

    const text = [
      `Preview campaign ${refreshed.client.name}`,
      "",
      "Balas:",
      `ACC ${refreshed.id}`,
      `REVISI ${refreshed.id} <catatan>`,
      "",
      ...refreshed.slides.map(
        (slide) => `Slide ${slide.slideNumber}: ${slide.headline}\n${absoluteUrl(slide.finalRenderedUrl!, origin)}`,
      ),
    ].join("\n");

    const result = await sendWhatsAppPreview({
      text,
      mediaUrls,
      recipient: process.env.WHATSAPP_PREVIEW_TO?.trim() || null,
    });

    if (result.error) {
      try {
        await appendAgentLogs(id, clientId, [
          agentLog("PUBLISHER", "ERROR", `Kirim preview WA gagal: ${result.error}`, {
            mode: result.mode,
            recipient: maskRecipient(result.recipient),
          }),
        ]);
      } catch {
        // Keep the original gateway error.
      }
      return jsonError(`Gateway WhatsApp gagal: ${result.error}`, 502);
    }

    await appendAgentLogs(id, clientId, [
      result.mode === "DRY_RUN"
        ? agentLog(
            "PUBLISHER",
            "WARN",
            `Preview WA DRY-RUN: ${refreshed.slides.length} slide siap, tidak ada pesan keluar. ${result.reason ?? ""}`.trim(),
            {
              mode: "DRY_RUN",
              slides: refreshed.slides.length,
              messageId: null,
              recipient: maskRecipient(result.recipient),
            },
          )
        : agentLog(
            "PUBLISHER",
            "SUCCESS",
            `Preview ${refreshed.slides.length} slide dikirim ke WhatsApp ${maskRecipient(result.recipient) ?? ""}.`.trim(),
            {
              mode: "LIVE",
              slides: refreshed.slides.length,
              messageId: result.messageId,
              recipient: maskRecipient(result.recipient),
            },
          ),
    ]);

    const updated = await prisma.campaign.findFirst({
      where: { id, clientId },
      include: { slides: { orderBy: { slideNumber: "asc" } } },
    });

    return Response.json({
      mode: result.mode,
      messageId: result.messageId,
      recipient: result.recipient,
      slides: mediaUrls,
      campaign: updated,
      message:
        result.mode === "DRY_RUN"
          ? `Mode DRY-RUN: gateway WA belum dikonfigurasi, preview dicatat di agentLogs. ${result.reason ?? ""}`.trim()
          : "Preview campaign dikirim ke WhatsApp.",
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
