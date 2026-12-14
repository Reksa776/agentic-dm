import { prisma } from "@/lib/prisma";
import {
  handleRouteError,
  jsonError,
  parseSlideNumber,
  readJsonBody,
  requireClientId,
} from "@/lib/api/http";
import { ReviseSlideInputSchema } from "@/lib/ai/schemas";
import { assertClientAccess, requireSessionUser } from "@/lib/auth/session";
import { dispatchSlideRevision } from "@/lib/queue/dispatch";
import {
  clientAiActionRule,
  consumeRateLimit,
  rateLimitResponse,
} from "@/lib/rate-limit";

type RouteParams = {
  params: Promise<{ id: string; slideNumber: string }>;
};

const ACTIVE_STATUSES = ["QUEUED", "RESEARCHING", "GENERATING"];

export async function POST(
  request: Request,
  { params }: RouteParams,
): Promise<Response> {
  try {
    const user = await requireSessionUser();
    const clientId = requireClientId(request);
    if (clientId instanceof Response) return clientId;
    await assertClientAccess(user.id, clientId);

    const limit = await consumeRateLimit({
      scope: "client-ai-actions",
      identifier: clientId,
      rule: clientAiActionRule(),
    });
    if (!limit.allowed) {
      return rateLimitResponse(
        limit,
        "Kuota aksi AI untuk klien ini tercapai. Coba lagi setelah jendela rate limit berakhir.",
      );
    }

    const { id, slideNumber: rawSlideNumber } = await params;
    const slideNumber = parseSlideNumber(rawSlideNumber);
    if (slideNumber === null) {
      return jsonError("slideNumber harus bilangan bulat positif", 400);
    }

    const body = await readJsonBody(request, ReviseSlideInputSchema);
    if (!body.ok) return body.response;

    const campaign = await prisma.campaign.findFirst({
      where: { id, clientId },
      select: {
        id: true,
        status: true,
        slides: {
          where: { slideNumber },
          select: { id: true },
        },
      },
    });

    if (!campaign) {
      return jsonError("Campaign tidak ditemukan untuk client ini", 404);
    }

    if (ACTIVE_STATUSES.includes(campaign.status)) {
      return jsonError(
        `Campaign sedang diproses (${campaign.status}); revisi slide ditolak`,
        409,
      );
    }

    if (campaign.slides.length === 0) {
      return jsonError("Slide tidak ditemukan pada campaign ini", 404);
    }

    const queue = await dispatchSlideRevision({
      campaignId: id,
      clientId,
      slideNumber,
      instruction: body.data.instruction,
    });

    return Response.json(
      {
        accepted: true,
        campaignId: id,
        clientId,
        slideNumber,
        instruction: body.data.instruction,
        queue,
        message:
          queue.mode === "bullmq"
            ? "Revisi slide diantrekan ke BullMQ."
            : "Revisi slide dijalankan in-process karena Redis tidak aktif (mode dev).",
      },
      { status: 202 },
    );
  } catch (error) {
    return handleRouteError(error);
  }
}
