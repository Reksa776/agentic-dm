import { Prisma } from "@prisma/client";
import { connection } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  handleRouteError,
  jsonError,
  readJsonBody,
  requireClientId,
} from "@/lib/api/http";
import { agentLog } from "@/lib/ai/agent-log";
import { CreateCampaignInputSchema } from "@/lib/ai/schemas";
import { assertClientAccess, requireSessionUser } from "@/lib/auth/session";
import { dispatchCampaignGeneration } from "@/lib/queue/dispatch";
import {
  clientAiActionRule,
  consumeRateLimit,
  rateLimitResponse,
} from "@/lib/rate-limit";

export async function GET(request: Request): Promise<Response> {
  await connection();

  try {
    const user = await requireSessionUser();
    const clientId = requireClientId(request);
    if (clientId instanceof Response) return clientId;
    await assertClientAccess(user.id, clientId);

    const client = await prisma.client.findUnique({
      where: { id: clientId },
      select: { id: true },
    });
    if (!client) {
      return jsonError("Client tidak ditemukan", 404);
    }

    const campaigns = await prisma.campaign.findMany({
      where: { clientId },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        clientId: true,
        briefPrompt: true,
        format: true,
        status: true,
        scheduledAt: true,
        publishedAt: true,
        caption: true,
        hashtags: true,
        qaScore: true,
        qaRevisionCount: true,
        externalPostId: true,
        failureReason: true,
        createdAt: true,
        updatedAt: true,
        _count: { select: { slides: true } },
      },
    });

    return Response.json({ campaigns });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    const user = await requireSessionUser();

    const body = await readJsonBody(request, CreateCampaignInputSchema);
    if (!body.ok) return body.response;

    await assertClientAccess(user.id, body.data.clientId);

    const limit = await consumeRateLimit({
      scope: "client-ai-actions",
      identifier: body.data.clientId,
      rule: clientAiActionRule(),
    });
    if (!limit.allowed) {
      return rateLimitResponse(
        limit,
        "Kuota aksi AI untuk klien ini tercapai. Coba lagi setelah jendela rate limit berakhir.",
      );
    }

    const client = await prisma.client.findUnique({
      where: { id: body.data.clientId },
      select: { id: true },
    });
    if (!client) {
      return jsonError("Client tidak ditemukan", 404);
    }

    const scheduledAt = body.data.scheduledAt
      ? new Date(body.data.scheduledAt)
      : null;

    const campaign = await prisma.campaign.create({
      data: {
        clientId: body.data.clientId,
        briefPrompt: body.data.briefPrompt,
        format: body.data.format,
        status: "QUEUED",
        scheduledAt,
        agentLogs: [
          agentLog(
            "ORCHESTRATOR",
            "INFO",
            `Campaign dibuat via API (${body.data.format}). Menunggu antrean.`,
          ),
        ] as unknown as Prisma.InputJsonValue,
      },
      select: {
        id: true,
        clientId: true,
        briefPrompt: true,
        format: true,
        status: true,
        scheduledAt: true,
        qaScore: true,
        qaRevisionCount: true,
        agentLogs: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    const queue = await dispatchCampaignGeneration({
      campaignId: campaign.id,
      clientId: campaign.clientId,
    });

    return Response.json(
      {
        campaign,
        queue,
        message:
          queue.mode === "bullmq"
            ? "Campaign diantrekan ke BullMQ. Worker akan memproses pipeline."
            : "Campaign dijalankan in-process karena Redis tidak aktif (mode dev).",
      },
      { status: 202 },
    );
  } catch (error) {
    return handleRouteError(error);
  }
}
