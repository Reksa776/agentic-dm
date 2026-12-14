import { prisma } from "@/lib/prisma";
import {
  handleRouteError,
  jsonError,
  readJsonBody,
  requireClientId,
} from "@/lib/api/http";
import { CreateWinningPatternInputSchema } from "@/lib/ai/schemas";
import { assertClientAccess, requireSessionUser } from "@/lib/auth/session";

/** Manual curation entry for the Winning Vault. */
export async function POST(request: Request): Promise<Response> {
  try {
    const user = await requireSessionUser();
    const clientId = requireClientId(request);
    if (clientId instanceof Response) return clientId;
    await assertClientAccess(user.id, clientId);

    const body = await readJsonBody(request, CreateWinningPatternInputSchema);
    if (!body.ok) return body.response;

    if (body.data.sourceCampaignId) {
      const campaign = await prisma.campaign.findFirst({
        where: { id: body.data.sourceCampaignId, clientId },
        select: { id: true },
      });
      if (!campaign) {
        return jsonError(
          "Campaign sumber tidak ditemukan untuk client ini",
          404,
        );
      }
    }

    const pattern = await prisma.winningPattern.create({
      data: {
        clientId,
        patternSummary: body.data.patternSummary,
        metricHighlight: body.data.metricHighlight,
        sourceCampaignId: body.data.sourceCampaignId ?? null,
      },
      select: {
        id: true,
        patternSummary: true,
        metricHighlight: true,
        sourceCampaignId: true,
        createdAt: true,
      },
    });

    return Response.json({ pattern }, { status: 201 });
  } catch (error) {
    return handleRouteError(error);
  }
}
