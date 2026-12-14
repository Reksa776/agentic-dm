import { connection } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  handleRouteError,
  jsonError,
  requireClientId,
} from "@/lib/api/http";
import { assertClientAccess, requireSessionUser } from "@/lib/auth/session";

type RouteParams = { params: Promise<{ id: string }> };

export async function GET(
  request: Request,
  { params }: RouteParams,
): Promise<Response> {
  await connection();

  try {
    const user = await requireSessionUser();
    const clientId = requireClientId(request);
    if (clientId instanceof Response) return clientId;
    await assertClientAccess(user.id, clientId);

    const { id } = await params;

    const sprint = await prisma.agencySprint.findFirst({
      where: { id, clientId },
      select: {
        id: true,
        clientId: true,
        createdByUserId: true,
        ceoDirective: true,
        sprintScope: true,
        status: true,
        activeRoom: true,
        departmentStates: true,
        managerReport: true,
        ceoFeedback: true,
        linkedCampaignId: true,
        createdAt: true,
        updatedAt: true,
        createdBy: { select: { id: true, name: true } },
      },
    });

    if (!sprint) {
      return jsonError("Sprint tidak ditemukan untuk client ini", 404);
    }

    return Response.json({ sprint });
  } catch (error) {
    return handleRouteError(error);
  }
}
