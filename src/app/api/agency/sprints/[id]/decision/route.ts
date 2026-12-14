import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  handleRouteError,
  jsonError,
  readJsonBody,
  requireClientId,
} from "@/lib/api/http";
import {
  SprintDecisionInputSchema,
} from "@/lib/ai/organization/schemas";
import { planSprint } from "@/lib/ai/organization/ops-manager";
import { executeSprintDecision } from "@/lib/ai/organization/executor";
import { createPendingRooms, dispatchAgencySprint } from "@/lib/ai/organization/sprint";
import { assertClientAccess, requireSessionUser } from "@/lib/auth/session";

type RouteParams = { params: Promise<{ id: string }> };

const REVISABLE_STATUSES = [
  "AWAITING_CEO_APPROVAL",
  "APPROVED_EXECUTING",
  "COMPLETED",
  "FAILED",
];

const SPRINT_DECISION_SELECT = {
  id: true,
  status: true,
  sprintScope: true,
  managerReport: true,
  linkedCampaignId: true,
  ceoFeedback: true,
  updatedAt: true,
} as const;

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

    const body = await readJsonBody(request, SprintDecisionInputSchema);
    if (!body.ok) return body.response;

    const sprint = await prisma.agencySprint.findFirst({
      where: { id, clientId },
      select: {
        id: true,
        status: true,
        ceoDirective: true,
        sprintScope: true,
      },
    });

    if (!sprint) {
      return jsonError("Sprint tidak ditemukan untuk client ini", 404);
    }

    // -- CEO rejects the report: send the note back to the Operations Manager --
    if (body.data.decision === "REVISE") {
      if (!REVISABLE_STATUSES.includes(sprint.status)) {
        return jsonError(
          `Sprint berstatus ${sprint.status}; catatan revisi hanya bisa dikirim setelah laporan siap.`,
          409,
        );
      }

      const plan = planSprint({
        directive: sprint.ceoDirective,
        requestedScope: sprint.sprintScope,
      });

      const updated = await prisma.agencySprint.update({
        where: { id },
        data: {
          status: "QUEUED",
          ceoFeedback: body.data.feedback ?? null,
          managerReport: Prisma.DbNull,
          activeRoom: null,
          linkedCampaignId: null,
          departmentStates: createPendingRooms(
            plan.roomIds,
          ) as unknown as Prisma.InputJsonValue,
        },
        select: {
          id: true,
          sprintScope: true,
          status: true,
          ceoFeedback: true,
          activeRoom: true,
          updatedAt: true,
        },
      });

      const queue = await dispatchAgencySprint({ sprintId: id, clientId });

      return Response.json(
        {
          sprint: updated,
          queue,
          message:
            "Catatan revisi dikirim ke AI Operations Manager. Seluruh divisi dijalankan ulang dengan arahan yang diperbarui.",
        },
        { status: 202 },
      );
    }

    // -- CEO accepts the report ----------------------------------------------
    const current = await prisma.agencySprint.findFirst({
      where: { id, clientId },
      select: SPRINT_DECISION_SELECT,
    });

    if (!current) {
      return jsonError("Sprint tidak ditemukan untuk client ini", 404);
    }

    // Idempotent: the bridge already ran for this sprint.
    if (current.linkedCampaignId || current.status === "COMPLETED") {
      return Response.json({
        sprint: current,
        execution: {
          sprintId: id,
          clientId,
          status: current.status,
          linkedCampaignId: current.linkedCampaignId,
          campaignCreated: false,
          slidesRendered: 0,
          renderFailures: 0,
          idempotent: true,
        },
        idempotent: true,
        message:
          "Sprint ini sudah di-ACC dan dieksekusi. Campaign tidak dibuat ulang.",
      });
    }

    if (current.status === "APPROVED_EXECUTING") {
      return Response.json(
        {
          sprint: current,
          idempotent: true,
          message:
            "Eksekusi sprint ini sedang berjalan; campaign tidak dibuat dua kali.",
        },
        { status: 202 },
      );
    }

    if (current.status !== "AWAITING_CEO_APPROVAL") {
      return jsonError(
        `Sprint berstatus ${current.status}; ACC hanya bisa diberikan saat laporan menunggu keputusan CEO.`,
        409,
      );
    }

    // Claim the sprint atomically so two ACC requests cannot both execute it.
    const claimed = await prisma.agencySprint.updateMany({
      where: { id, clientId, status: "AWAITING_CEO_APPROVAL" },
      data: { status: "APPROVED_EXECUTING", activeRoom: null },
    });

    if (claimed.count === 0) {
      const raced = await prisma.agencySprint.findFirst({
        where: { id, clientId },
        select: SPRINT_DECISION_SELECT,
      });

      return Response.json(
        {
          sprint: raced,
          idempotent: true,
          message:
            "Keputusan ACC sudah diproses oleh permintaan lain; campaign tidak dibuat dua kali.",
        },
        { status: 202 },
      );
    }

    const execution = await executeSprintDecision({ sprintId: id, clientId });

    if (!execution.ok) {
      return jsonError(
        execution.error ?? "Eksekusi Studio Lab gagal",
        execution.status === "NOT_FOUND" ? 404 : 500,
      );
    }

    const updated = await prisma.agencySprint.findFirst({
      where: { id, clientId },
      select: SPRINT_DECISION_SELECT,
    });

    return Response.json({
      sprint: updated,
      execution,
      message:
        execution.linkedCampaignId !== null
          ? `ACC CEO dieksekusi: campaign ${execution.slidesRendered} slide PNG dibuat dan ditautkan ke Studio Lab.`
          : "ACC CEO dieksekusi: deliverable E-Commerce disetujui. Sprint selesai tanpa deliverable sosmed untuk dirender.",
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
