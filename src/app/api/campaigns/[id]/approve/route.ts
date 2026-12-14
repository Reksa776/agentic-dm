import { prisma } from "@/lib/prisma";
import {
  handleRouteError,
  jsonError,
  requireClientId,
} from "@/lib/api/http";
import { agentLog, appendAgentLogs } from "@/lib/ai/agent-log";
import { ApproveCampaignInputSchema } from "@/lib/ai/schemas";
import { assertClientAccess, requireSessionUser } from "@/lib/auth/session";
import { dispatchPublish } from "@/lib/queue/dispatch";
import { ensureCampaignRendered } from "@/lib/renderer";

type RouteParams = { params: Promise<{ id: string }> };

const PIPELINE_STATUSES = ["QUEUED", "RESEARCHING", "GENERATING", "QA_REVIEW"];
const APPROVABLE_STATUSES = ["READY", "APPROVED", "SCHEDULED", "FAILED"];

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

    const rawBody: unknown = await request.json().catch(() => ({}));
    const parsedBody = ApproveCampaignInputSchema.safeParse(rawBody);
    if (!parsedBody.success) {
      return jsonError(
        "Validasi gagal",
        400,
        parsedBody.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      );
    }

    const campaign = await prisma.campaign.findFirst({
      where: { id, clientId },
      include: { slides: { orderBy: { slideNumber: "asc" } } },
    });

    if (!campaign) {
      return jsonError("Campaign tidak ditemukan untuk client ini", 404);
    }

    if (campaign.externalPostId || campaign.status === "PUBLISHED") {
      return Response.json({
        campaign,
        publish: { mode: "none", reason: "Campaign sudah dipublikasikan" },
        idempotent: true,
        message: "Campaign sudah punya externalPostId; tidak ada job publish baru.",
      });
    }

    if (PIPELINE_STATUSES.includes(campaign.status)) {
      return jsonError(
        `Campaign sedang diproses (${campaign.status}); approval ditolak`,
        409,
      );
    }

    if (!APPROVABLE_STATUSES.includes(campaign.status)) {
      return jsonError(
        `Campaign berstatus ${campaign.status} tidak dapat di-approve`,
        409,
      );
    }

    const scheduledAt =
      parsedBody.data.scheduledAt === undefined
        ? campaign.scheduledAt
        : parsedBody.data.scheduledAt
          ? new Date(parsedBody.data.scheduledAt)
          : null;

    const due =
      scheduledAt !== null && scheduledAt.getTime() > Date.now() + 2_000;
    const nextStatus = due ? "SCHEDULED" : "APPROVED";

    // Approval needs a PNG per slide; render missing ones first.
    let renderError: string | null = null;
    if (campaign.slides.some((slide) => !slide.finalRenderedUrl)) {
      try {
        await ensureCampaignRendered(id, clientId);
      } catch (error) {
        renderError =
          error instanceof Error ? error.message : "Render PNG gagal";
      }
    }

    await prisma.campaign.updateMany({
      where: { id, clientId },
      data: {
        status: nextStatus,
        scheduledAt,
        failureReason: null,
      },
    });

    await appendAgentLogs(id, clientId, [
      agentLog(
        "ORCHESTRATOR",
        "INFO",
        due
          ? `Disetujui manual. Campaign SCHEDULED untuk ${scheduledAt!.toISOString()} dan job publish dijadwalkan.`
          : "Disetujui manual. Campaign APPROVED dan job publish diantrekan sekarang.",
        {
          status: nextStatus,
          scheduledAt: scheduledAt?.toISOString() ?? null,
          renderError,
        },
      ),
    ]);

    const publish = await dispatchPublish({
      campaignId: id,
      clientId,
      delayMs: due ? scheduledAt!.getTime() - Date.now() : 0,
    });

    const updated = await prisma.campaign.findFirst({
      where: { id, clientId },
      include: { slides: { orderBy: { slideNumber: "asc" } } },
    });

    return Response.json({
      campaign: updated,
      publish,
      renderError,
      message:
        publish.mode === "bullmq"
          ? "Approval diterima; job publish masuk BullMQ."
          : "Approval diterima; publish dijalankan in-process (mode dev).",
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
