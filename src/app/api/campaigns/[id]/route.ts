import { Prisma } from "@prisma/client";
import { connection } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  handleRouteError,
  jsonError,
  readJsonBody,
  requireClientId,
} from "@/lib/api/http";
import { agentLog, appendAgentLogs } from "@/lib/ai/agent-log";
import { UpdateCampaignInputSchema } from "@/lib/ai/schemas";
import { assertClientAccess, requireSessionUser } from "@/lib/auth/session";

type RouteParams = { params: Promise<{ id: string }> };

const EDIT_BLOCKING_STATUSES = ["QUEUED", "RESEARCHING", "GENERATING"];

export async function GET(
  request: Request,
  { params }: RouteParams,
): Promise<Response> {
  const { id } = await params;
  await connection();

  try {
    const user = await requireSessionUser();
    const clientId = requireClientId(request);
    if (clientId instanceof Response) return clientId;
    await assertClientAccess(user.id, clientId);

    const campaign = await prisma.campaign.findFirst({
      where: { id, clientId },
      include: {
        slides: {
          orderBy: { slideNumber: "asc" },
        },
      },
    });

    if (!campaign) {
      return jsonError("Campaign tidak ditemukan untuk client ini", 404);
    }

    return Response.json({ campaign });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function PATCH(
  request: Request,
  { params }: RouteParams,
): Promise<Response> {
  try {
    const user = await requireSessionUser();
    const clientId = requireClientId(request);
    if (clientId instanceof Response) return clientId;
    await assertClientAccess(user.id, clientId);

    const { id } = await params;

    const body = await readJsonBody(request, UpdateCampaignInputSchema);
    if (!body.ok) return body.response;

    const existing = await prisma.campaign.findFirst({
      where: { id, clientId },
      select: { id: true, status: true },
    });

    if (!existing) {
      return jsonError("Campaign tidak ditemukan untuk client ini", 404);
    }

    if (EDIT_BLOCKING_STATUSES.includes(existing.status)) {
      return jsonError(
        `Campaign sedang diproses (${existing.status}); edit caption/hashtag ditolak agar tidak tertimpa pipeline`,
        409,
      );
    }

    const { caption, hashtags, scheduledAt } = body.data;

    const campaign = await prisma.campaign.update({
      where: { id },
      data: {
        ...(caption === undefined ? {} : { caption }),
        ...(hashtags === undefined
          ? {}
          : { hashtags: hashtags as Prisma.InputJsonValue }),
        ...(scheduledAt === undefined
          ? {}
          : { scheduledAt: scheduledAt ? new Date(scheduledAt) : null }),
      },
      include: {
        slides: {
          orderBy: { slideNumber: "asc" },
        },
      },
    });

    const changedFields = Object.keys(body.data);
    try {
      await appendAgentLogs(id, clientId, [
        agentLog(
          "EDITOR",
          "INFO",
          `Edit campaign manual: ${changedFields.join(", ")}.`,
          { fields: changedFields },
        ),
      ]);
    } catch (logError) {
      console.error("[api:campaign-log]", logError);
    }

    return Response.json({ campaign });
  } catch (error) {
    return handleRouteError(error);
  }
}
