import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  handleRouteError,
  jsonError,
  parseSlideNumber,
  readJsonBody,
  requireClientId,
} from "@/lib/api/http";
import { agentLog, appendAgentLogs } from "@/lib/ai/agent-log";
import { UpdateSlideInputSchema } from "@/lib/ai/schemas";
import { renderCampaignSlide } from "@/lib/renderer";
import { assertClientAccess, requireSessionUser } from "@/lib/auth/session";

type RouteParams = {
  params: Promise<{ id: string; slideNumber: string }>;
};

const ACTIVE_STATUSES = ["QUEUED", "RESEARCHING", "GENERATING"];

export async function PATCH(
  request: Request,
  { params }: RouteParams,
): Promise<Response> {
  try {
    const user = await requireSessionUser();
    const clientId = requireClientId(request);
    if (clientId instanceof Response) return clientId;
    await assertClientAccess(user.id, clientId);

    const { id, slideNumber: rawSlideNumber } = await params;
    const slideNumber = parseSlideNumber(rawSlideNumber);
    if (slideNumber === null) {
      return jsonError("slideNumber harus bilangan bulat positif", 400);
    }

    const body = await readJsonBody(request, UpdateSlideInputSchema);
    if (!body.ok) return body.response;

    const campaign = await prisma.campaign.findFirst({
      where: { id, clientId },
      select: { id: true, status: true },
    });

    if (!campaign) {
      return jsonError("Campaign tidak ditemukan untuk client ini", 404);
    }

    if (ACTIVE_STATUSES.includes(campaign.status)) {
      return jsonError(
        `Campaign sedang diproses (${campaign.status}); edit manual ditolak agar tidak tertimpa pipeline`,
        409,
      );
    }

    const updateData: Prisma.CampaignSlideUpdateManyMutationInput = {
      ...body.data,
      // The composite render still contains the old text.
      finalRenderedUrl: null,
    };

    const updated = await prisma.campaignSlide.updateMany({
      where: {
        campaignId: id,
        slideNumber,
        campaign: { is: { id, clientId } },
      },
      data: updateData,
    });

    if (updated.count === 0) {
      return jsonError("Slide tidak ditemukan pada campaign ini", 404);
    }

    // Re-render the composite PNG so finalRenderedUrl reflects the edit.
    const renderResult = await renderCampaignSlide(id, clientId, slideNumber).catch(
      (error: unknown) => ({
        slideNumber,
        url: null,
        bytes: 0,
        background: "GRADIENT" as const,
        error: error instanceof Error ? error.message : "Render PNG gagal",
      }),
    );

    const slide = await prisma.campaignSlide.findFirst({
      where: {
        campaignId: id,
        slideNumber,
        campaign: { is: { id, clientId } },
      },
    });

    try {
      await appendAgentLogs(id, clientId, [
        agentLog(
          "EDITOR",
          "INFO",
          `Edit manual slide ${slideNumber}: ${Object.keys(body.data).join(", ")}.`,
          { fields: Object.keys(body.data) },
        ),
        renderResult.error
          ? agentLog(
              "VISUAL",
              "WARN",
              `Render ulang slide ${slideNumber} setelah edit gagal: ${renderResult.error}.`,
            )
          : agentLog(
              "VISUAL",
              "SUCCESS",
              `Slide ${slideNumber} dirender ulang ke PNG 1080×1350 setelah edit manual.`,
              { finalRenderedUrl: renderResult.url },
            ),
      ]);
    } catch (logError) {
      console.error("[api:slide-log]", logError);
    }

    return Response.json({ slide });
  } catch (error) {
    return handleRouteError(error);
  }
}
