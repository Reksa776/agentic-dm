import { z } from "zod";
import { CampaignStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { handleRouteError, jsonError } from "@/lib/api/http";
import { agentLog, appendAgentLogs } from "@/lib/ai/agent-log";
import { dispatchPublish } from "@/lib/queue/dispatch";
import { parseWhatsAppCommand } from "@/lib/whatsapp/commands";
import { verifyWhatsAppSignature } from "@/lib/whatsapp/signature";

const WhatsAppWebhookBodySchema = z
  .object({
    text: z.string().optional(),
    body: z.string().optional(),
    message: z
      .union([
        z.string(),
        z
          .object({
            text: z.string().optional(),
            body: z.string().optional(),
          })
          .passthrough(),
      ])
      .optional(),
  })
  .passthrough();

const PIPELINE_STATUSES = ["QUEUED", "RESEARCHING", "GENERATING", "QA_REVIEW"];
const FINAL_STATUSES: CampaignStatus[] = [
  "APPROVED",
  "SCHEDULED",
  "PUBLISHED",
];

function extractMessageText(body: unknown): string | null {
  const parsed = WhatsAppWebhookBodySchema.safeParse(body);
  if (!parsed.success) return null;

  const { text, body: bodyText, message } = parsed.data;
  if (typeof text === "string" && text.trim()) return text;
  if (typeof bodyText === "string" && bodyText.trim()) return bodyText;

  if (typeof message === "string") return message;
  if (message && typeof message.text === "string") return message.text;
  if (message && typeof message.body === "string") return message.body;

  return null;
}

function signatureHeader(request: Request): string | null {
  return (
    request.headers.get("x-hub-signature-256") ??
    request.headers.get("x-whatsapp-signature") ??
    request.headers.get("x-signature")
  );
}

export async function POST(request: Request): Promise<Response> {
  try {
    // Raw body is required: the HMAC is calculated over the exact bytes.
    const rawBody = await request.text();

    const valid = verifyWhatsAppSignature(
      rawBody,
      signatureHeader(request),
      process.env.WHATSAPP_WEBHOOK_SECRET,
    );

    if (!valid) {
      return jsonError("Signature webhook WhatsApp tidak valid", 401);
    }

    let payload: unknown;
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return jsonError("Body webhook harus JSON yang valid", 400);
    }

    const text = extractMessageText(payload);
    if (!text) {
      return jsonError("Pesan webhook tidak berisi teks", 400);
    }

    const command = parseWhatsAppCommand(text);
    if (!command) {
      return Response.json({
        ok: true,
        ignored: true,
        message: "Perintah tidak dikenal. Gunakan ACC <id> atau REVISI <id> <catatan>.",
      });
    }

    const campaign = await prisma.campaign.findUnique({
      where: { id: command.campaignId },
      select: {
        id: true,
        clientId: true,
        status: true,
        scheduledAt: true,
        externalPostId: true,
      },
    });

    if (!campaign) {
      return jsonError("Campaign tidak ditemukan", 404);
    }

    const { clientId } = campaign;

    if (command.type === "ACC") {
      if (PIPELINE_STATUSES.includes(campaign.status)) {
        return jsonError(
          `Campaign sedang diproses (${campaign.status}); ACC ditolak`,
          409,
        );
      }

      if (FINAL_STATUSES.includes(campaign.status) || campaign.externalPostId) {
        await appendAgentLogs(campaign.id, clientId, [
          agentLog(
            "PUBLISHER",
            "INFO",
            `ACC WhatsApp berulang untuk campaign berstatus ${campaign.status}; diabaikan (idempotent).`,
            { idempotent: true, status: campaign.status },
          ),
        ]);

        return Response.json({
          ok: true,
          command: "ACC",
          campaignId: campaign.id,
          status: campaign.status,
          externalPostId: campaign.externalPostId,
          idempotent: true,
          message: "Campaign sudah dalam status final; tidak ada job duplikat.",
        });
      }

      const due =
        campaign.scheduledAt !== null &&
        campaign.scheduledAt.getTime() > Date.now() + 2_000;
      const nextStatus = due ? "SCHEDULED" : "APPROVED";

      // Atomic transition: a concurrent ACC sees a final status and backs off.
      const claimed = await prisma.campaign.updateMany({
        where: {
          id: campaign.id,
          clientId,
          status: { notIn: FINAL_STATUSES },
        },
        data: { status: nextStatus, failureReason: null },
      });

      if (claimed.count === 0) {
        const current = await prisma.campaign.findUnique({
          where: { id: campaign.id },
          select: { status: true, externalPostId: true },
        });

        return Response.json({
          ok: true,
          command: "ACC",
          campaignId: campaign.id,
          status: current?.status ?? campaign.status,
          externalPostId: current?.externalPostId ?? null,
          idempotent: true,
          message: "ACC sudah diproses oleh request lain.",
        });
      }

      await appendAgentLogs(campaign.id, clientId, [
        agentLog(
          "PUBLISHER",
          "SUCCESS",
          due
            ? `ACC via WhatsApp: campaign SCHEDULED ke ${campaign.scheduledAt!.toISOString()}; publish diantrekan.`
            : "ACC via WhatsApp: campaign APPROVED; publish diantrekan.",
          {
            source: "WHATSAPP",
            status: nextStatus,
            scheduledAt: campaign.scheduledAt?.toISOString() ?? null,
          },
        ),
      ]);

      const publish = await dispatchPublish({
        campaignId: campaign.id,
        clientId,
        delayMs:
          due && campaign.scheduledAt
            ? campaign.scheduledAt.getTime() - Date.now()
            : 0,
      });

      return Response.json({
        ok: true,
        command: "ACC",
        campaignId: campaign.id,
        status: nextStatus,
        idempotent: false,
        publish,
      });
    }

    // REVISI: log the note and hand the campaign back to READY.
    const updated = await prisma.campaign.updateMany({
      where: { id: campaign.id, clientId },
      data: { status: "READY" },
    });

    if (updated.count === 0) {
      return jsonError("Campaign tidak ditemukan untuk client ini", 404);
    }

    await appendAgentLogs(campaign.id, clientId, [
      agentLog("EDITOR", "WARN", `Revisi via WhatsApp: ${command.note}`, {
        source: "WHATSAPP",
        previousStatus: campaign.status,
        status: "READY",
      }),
    ]);

    return Response.json({
      ok: true,
      command: "REVISI",
      campaignId: campaign.id,
      status: "READY",
      note: command.note,
      idempotent: false,
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
