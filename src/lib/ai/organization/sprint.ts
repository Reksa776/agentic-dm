/**
 * Agency sprint orchestrator.
 *
 * Claims a QUEUED sprint atomically, walks the rooms chosen by the Operations
 * Manager one by one, persists progress after every phase (so the Virtual
 * Office can poll `activeRoom` / `activeAgentId`), then asks the manager to
 * compile the Executive Report and parks the sprint at AWAITING_CEO_APPROVAL.
 *
 * A failing room does not abort the whole sprint: it is marked FAILED and the
 * remaining divisions keep working. If every room fails, the sprint fails.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { loadClientContext } from "../context";
import { runLinearTeam } from "./linear";
import { compileExecutiveReport, planSprint } from "./ops-manager";
import { TEAM_BY_ID, type TeamId } from "./roster";
import type { DepartmentStates, RoomState } from "./schemas";
import { runDebateTriad } from "./triad";

export type SprintRunResult = {
  ok: boolean;
  sprintId: string;
  clientId: string;
  status: string;
  roomsCompleted?: number;
  readinessScore?: number;
  error?: string;
};

export type SprintDispatchResult = {
  mode: "in-process";
  reason: string;
};

function nowIso(): string {
  return new Date().toISOString();
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Kesalahan tidak diketahui";
}

function pendingRoom(teamId: TeamId): RoomState {
  const team = TEAM_BY_ID[teamId];
  return {
    teamId: team.id,
    name: team.name,
    wing: team.wing,
    kind: team.kind,
    status: "PENDING",
    phase: "IDLE",
    approval: null,
    activeAgentId: null,
    mode: null,
    llm: null,
    fallbackReason: null,
    transcript: null,
    deliverables: [],
    confidence: null,
    startedAt: null,
    finishedAt: null,
    error: null,
  };
}

/** Initial empty floorplan, stored at creation so the office renders instantly. */
export function createPendingRooms(roomIds: TeamId[]): DepartmentStates {
  return Object.fromEntries(roomIds.map((teamId) => [teamId, pendingRoom(teamId)]));
}

async function persistSprint(
  sprintId: string,
  clientId: string,
  data: { activeRoom?: string | null; departmentStates?: DepartmentStates },
): Promise<void> {
  await prisma.agencySprint.updateMany({
    where: { id: sprintId, clientId },
    data: {
      ...(data.activeRoom === undefined ? {} : { activeRoom: data.activeRoom }),
      ...(data.departmentStates === undefined
        ? {}
        : {
            departmentStates:
              data.departmentStates as unknown as Prisma.InputJsonValue,
          }),
    },
  });
}

export async function runAgencySprint(input: {
  sprintId: string;
  clientId: string;
}): Promise<SprintRunResult> {
  const { sprintId, clientId } = input;

  const claimed = await prisma.agencySprint.updateMany({
    where: { id: sprintId, clientId, status: "QUEUED" },
    data: {
      status: "RUNNING",
      activeRoom: null,
      managerReport: Prisma.DbNull,
    },
  });

  if (claimed.count === 0) {
    const existing = await prisma.agencySprint.findFirst({
      where: { id: sprintId, clientId },
      select: { status: true },
    });

    return {
      ok: Boolean(existing),
      sprintId,
      clientId,
      status: existing?.status ?? "NOT_FOUND",
      error: existing ? undefined : "Sprint tidak ditemukan untuk client ini",
    };
  }

  const states: DepartmentStates = {};

  try {
    const sprint = await prisma.agencySprint.findFirst({
      where: { id: sprintId, clientId },
      select: {
        ceoDirective: true,
        sprintScope: true,
        ceoFeedback: true,
      },
    });

    if (!sprint) throw new Error("Sprint hilang setelah diklaim");

    const ctx = await loadClientContext(clientId);
    const plan = planSprint({
      directive: sprint.ceoDirective,
      requestedScope: sprint.sprintScope,
    });

    for (const teamId of plan.roomIds) {
      states[teamId] = pendingRoom(teamId);
    }

    await persistSprint(sprintId, clientId, {
      activeRoom: plan.roomIds[0] ?? null,
      departmentStates: states,
    });

    const rooms: RoomState[] = [];

    for (const teamId of plan.roomIds) {
      const team = TEAM_BY_ID[teamId];

      states[teamId] = {
        ...states[teamId],
        status: "WORKING",
        phase: team.kind === "TRIAD" ? "IDEATION" : "DRAFT",
        activeAgentId: team.agents[0]?.id ?? null,
        startedAt: nowIso(),
      };
      await persistSprint(sprintId, clientId, {
        activeRoom: teamId,
        departmentStates: states,
      });

      try {
        const onProgress = async (progress: {
          phase: RoomState["phase"];
          activeAgentId: string;
        }) => {
          states[teamId] = {
            ...states[teamId],
            phase: progress.phase,
            activeAgentId: progress.activeAgentId,
          };
          await persistSprint(sprintId, clientId, {
            activeRoom: teamId,
            departmentStates: states,
          });
        };

        const result =
          team.kind === "TRIAD"
            ? await runDebateTriad({
                team,
                ctx,
                directive: sprint.ceoDirective,
                ceoFeedback: sprint.ceoFeedback,
                onProgress,
              })
            : await runLinearTeam({
                team,
                ctx,
                directive: sprint.ceoDirective,
                ceoFeedback: sprint.ceoFeedback,
                onProgress,
              });

        states[teamId] = {
          ...states[teamId],
          status: "COMPLETED",
          phase: "DONE",
          activeAgentId: null,
          finishedAt: nowIso(),
          transcript: result.transcript,
          deliverables: result.deliverables,
          confidence: result.confidence,
          mode: result.mode,
          llm: result.llm,
          fallbackReason: result.fallbackReason,
          error: null,
        };
      } catch (error) {
        states[teamId] = {
          ...states[teamId],
          status: "FAILED",
          phase: "DONE",
          activeAgentId: null,
          finishedAt: nowIso(),
          error: errorMessage(error),
        };
      }

      rooms.push(states[teamId]);
      await persistSprint(sprintId, clientId, {
        activeRoom: null,
        departmentStates: states,
      });
    }

    const completed = rooms.filter((room) => room.status === "COMPLETED");

    if (completed.length === 0) {
      const failure =
        "Tidak ada ruangan yang berhasil menyelesaikan sprint. Periksa koneksi database dan konfigurasi model.";
      await prisma.agencySprint.updateMany({
        where: { id: sprintId, clientId },
        data: {
          status: "FAILED",
          activeRoom: null,
          departmentStates: states as unknown as Prisma.InputJsonValue,
          ceoFeedback: `${failure} ${rooms.map((room) => `${room.name}: ${room.error ?? "-"}`).join(" | ")}`.slice(0, 1_900),
        },
      });

      return {
        ok: false,
        sprintId,
        clientId,
        status: "FAILED",
        roomsCompleted: 0,
        error: failure,
      };
    }

    const report = await compileExecutiveReport({
      directive: sprint.ceoDirective,
      scope: plan.scope,
      planRooms: plan.roomIds,
      planRationale: plan.rationale,
      rooms,
      ctx,
    });

    await prisma.agencySprint.updateMany({
      where: { id: sprintId, clientId },
      data: {
        status: "AWAITING_CEO_APPROVAL",
        activeRoom: null,
        managerReport: report as unknown as Prisma.InputJsonValue,
        departmentStates: states as unknown as Prisma.InputJsonValue,
      },
    });

    return {
      ok: true,
      sprintId,
      clientId,
      status: "AWAITING_CEO_APPROVAL",
      roomsCompleted: completed.length,
      readinessScore: report.readinessScore,
    };
  } catch (error) {
    const message = errorMessage(error);

    try {
      await prisma.agencySprint.updateMany({
        where: { id: sprintId, clientId },
        data: {
          status: "FAILED",
          activeRoom: null,
          ceoFeedback: `Sprint gagal: ${message}`.slice(0, 1_900),
          ...(Object.keys(states).length > 0
            ? {
                departmentStates:
                  states as unknown as Prisma.InputJsonValue,
              }
            : {}),
        },
      });
    } catch {
      // Database itself may be down; keep the original error.
    }

    return {
      ok: false,
      sprintId,
      clientId,
      status: "FAILED",
      error: message,
    };
  }
}

/**
 * In-process dispatch, matching the campaign queue fallback. Sprint runs are
 * short-lived (deterministic fallback completes in milliseconds); a durable
 * BullMQ queue for the office is wired in the execution phase.
 */
export async function dispatchAgencySprint(input: {
  sprintId: string;
  clientId: string;
}): Promise<SprintDispatchResult> {
  void runAgencySprint(input).catch((error: unknown) => {
    console.error(`[agency:sprint] ${errorMessage(error)}`);
  });

  return {
    mode: "in-process",
    reason:
      "Sprint dijalankan di proses aplikasi; status dipantau lewat GET /api/agency/sprints/[id].",
  };
}
