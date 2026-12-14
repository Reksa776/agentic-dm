import { Prisma } from "@prisma/client";
import { connection } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  handleRouteError,
  jsonError,
  readJsonBody,
  requireClientId,
} from "@/lib/api/http";
import {
  CreateAgencySprintInputSchema,
} from "@/lib/ai/organization/schemas";
import { planSprint } from "@/lib/ai/organization/ops-manager";
import {
  createPendingRooms,
  dispatchAgencySprint,
} from "@/lib/ai/organization/sprint";
import { assertClientAccess, requireSessionUser } from "@/lib/auth/session";
import {
  clientAiActionRule,
  consumeRateLimit,
  rateLimitResponse,
} from "@/lib/rate-limit";

const SPRINT_SUMMARY_SELECT = {
  id: true,
  clientId: true,
  sprintScope: true,
  status: true,
  ceoDirective: true,
  activeRoom: true,
  ceoFeedback: true,
  linkedCampaignId: true,
  managerReport: true,
  createdAt: true,
  updatedAt: true,
} as const;

export async function GET(request: Request): Promise<Response> {
  await connection();

  try {
    const user = await requireSessionUser();
    const clientId = requireClientId(request);
    if (clientId instanceof Response) return clientId;
    await assertClientAccess(user.id, clientId);

    const sprints = await prisma.agencySprint.findMany({
      where: { clientId },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: SPRINT_SUMMARY_SELECT,
    });

    return Response.json({ sprints });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    const user = await requireSessionUser();

    const body = await readJsonBody(request, CreateAgencySprintInputSchema);
    if (!body.ok) return body.response;

    await assertClientAccess(user.id, body.data.clientId);

    // A sprint deploys 9 divisions of paid AI work: quota it per tenant.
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

    // The Operations Manager picks the divisions unless the CEO already chose.
    const plan = planSprint({
      directive: body.data.ceoDirective,
      requestedScope: body.data.sprintScope,
    });

    const sprint = await prisma.agencySprint.create({
      data: {
        clientId: body.data.clientId,
        createdByUserId: user.id,
        ceoDirective: body.data.ceoDirective,
        sprintScope: plan.scope,
        status: "QUEUED",
        departmentStates: createPendingRooms(
          plan.roomIds,
        ) as unknown as Prisma.InputJsonValue,
      },
      select: {
        id: true,
        clientId: true,
        sprintScope: true,
        status: true,
        ceoDirective: true,
        activeRoom: true,
        departmentStates: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    const queue = await dispatchAgencySprint({
      sprintId: sprint.id,
      clientId: sprint.clientId,
    });

    return Response.json(
      {
        sprint,
        plan,
        queue,
        message:
          "Arahan CEO diterima. Operations Manager mengerahkan divisi dan laporan akan muncul saat debat selesai.",
      },
      { status: 202 },
    );
  } catch (error) {
    return handleRouteError(error);
  }
}
