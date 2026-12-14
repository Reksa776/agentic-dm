/**
 * Client-side view of the Fase 1 sprint API.
 *
 * `departmentStates` and `managerReport` are Prisma `Json` columns, so every
 * value is normalised defensively here — the floorplan must never crash on a
 * partially written sprint while the organization engine is still working.
 */

export type SprintScope =
  | "SOCIAL_SPRINT"
  | "ECOMMERCE_SPRINT"
  | "FULL_AGENCY_SPRINT";

export type SprintStatus =
  | "QUEUED"
  | "RUNNING"
  | "AWAITING_CEO_APPROVAL"
  | "APPROVED_EXECUTING"
  | "COMPLETED"
  | "REVISION_REQUESTED"
  | "FAILED";

export type RoomWing = "SOCIAL" | "ECOMMERCE";
export type RoomKind = "TRIAD" | "SOLO" | "PAIR";
export type RoomStatus = "PENDING" | "WORKING" | "COMPLETED" | "FAILED";
export type RoomApproval = "PENDING" | "APPROVED";
export type RoomPhase =
  | "IDLE"
  | "IDEATION"
  | "CHALLENGE"
  | "SYNTHESIS"
  | "DRAFT"
  | "REVIEW"
  | "DONE";

export type SprintDeliverable = {
  type: string;
  title: string;
  summary: string;
  body: string;
  metric?: string;
};

export type DebateOption = {
  id: string;
  title: string;
  summary: string;
  rationale: string;
  expectedImpact: string;
  risk: string;
};

export type DebateChallenge = {
  optionId: string;
  verdict: "KEEP" | "REVISE" | "REJECT";
  severity: "LOW" | "MEDIUM" | "HIGH";
  weakPoints: string[];
  riskIfShipped: string;
};

export type SprintTranscript =
  | {
      kind: "TRIAD";
      ideator: {
        agentId: string;
        agentName: string;
        at: string;
        options: DebateOption[];
        recommendation: string;
        reasoning: string;
      };
      challenger: {
        agentId: string;
        agentName: string;
        at: string;
        challenges: DebateChallenge[];
        overallConcern: string;
      };
      synthesizer: {
        agentId: string;
        agentName: string;
        at: string;
        chosenOptionId: string;
        finalTitle: string;
        finalSummary: string;
        rationale: string;
        challengeResolution: string;
        confidence: number;
        deliverables: SprintDeliverable[];
        remainingRisks: string[];
      };
    }
  | {
      kind: "LINEAR";
      steps: Array<{
        agentId: string;
        agentName: string;
        role: string;
        at: string;
        headline: string;
        body: string;
        deliverables: SprintDeliverable[];
      }>;
    };

export type SprintRoom = {
  teamId: string;
  name: string;
  wing: RoomWing;
  kind: RoomKind;
  status: RoomStatus;
  phase: RoomPhase;
  approval: RoomApproval | null;
  activeAgentId: string | null;
  mode: "LLM" | "FALLBACK" | null;
  llm: string | null;
  fallbackReason: string | null;
  transcript: SprintTranscript | null;
  deliverables: SprintDeliverable[];
  confidence: number | null;
  startedAt: string | null;
  finishedAt: string | null;
  error: string | null;
};

export type SprintReport = {
  scope: SprintScope;
  executiveSummary: string;
  keyDebateHighlights: Array<{
    teamId: string;
    teamName: string;
    contestedIdea: string;
    challenge: string;
    resolution: string;
  }>;
  deliverables: Array<{
    teamId: string;
    teamName: string;
    type: string;
    title: string;
    summary: string;
  }>;
  riskAssessment: {
    level: "LOW" | "MEDIUM" | "HIGH";
    notes: string[];
  };
  readinessScore: number;
  recommendedNextStep: string;
  compiledBy: string;
  mode: "LLM" | "FALLBACK";
  plannedRooms: string[];
};

export type SprintSummary = {
  id: string;
  clientId: string;
  sprintScope: SprintScope;
  status: SprintStatus;
  ceoDirective: string;
  activeRoom: string | null;
  ceoFeedback: string | null;
  linkedCampaignId: string | null;
  managerReport: SprintReport | null;
  createdAt: string;
  updatedAt: string;
};

export type SprintDetail = SprintSummary & {
  departmentStates: Record<string, SprintRoom>;
  createdBy?: { id: string; name: string } | null;
};

// ---------------------------------------------------------------------------
// Labels
// ---------------------------------------------------------------------------

export const SPRINT_STATUS_LABELS: Record<SprintStatus, string> = {
  QUEUED: "Antrean",
  RUNNING: "Berjalan",
  AWAITING_CEO_APPROVAL: "Menunggu ACC",
  APPROVED_EXECUTING: "ACC Diterima",
  COMPLETED: "Selesai",
  REVISION_REQUESTED: "Minta Revisi",
  FAILED: "Gagal",
};

export const SPRINT_STATUS_STYLES: Record<SprintStatus, string> = {
  QUEUED: "border-sky-400/25 bg-sky-400/10 text-sky-200",
  RUNNING: "border-violet-400/25 bg-violet-400/10 text-violet-200",
  AWAITING_CEO_APPROVAL:
    "border-lime-300/35 bg-lime-300/10 text-lime-200",
  APPROVED_EXECUTING:
    "border-emerald-400/25 bg-emerald-400/10 text-emerald-200",
  COMPLETED: "border-emerald-400/25 bg-emerald-400/10 text-emerald-200",
  REVISION_REQUESTED:
    "border-amber-400/25 bg-amber-400/10 text-amber-200",
  FAILED: "border-rose-400/30 bg-rose-400/10 text-rose-200",
};

export const SCOPE_LABELS: Record<SprintScope, string> = {
  SOCIAL_SPRINT: "Sosmed Sprint",
  ECOMMERCE_SPRINT: "E-Commerce Sprint",
  FULL_AGENCY_SPRINT: "Full Agency Sprint",
};

export const SCOPE_OPTIONS: Array<{
  value: "" | SprintScope;
  label: string;
  hint: string;
}> = [
  {
    value: "",
    label: "Otomatis",
    hint: "Operations Manager mendeteksi divisi dari arahan.",
  },
  {
    value: "SOCIAL_SPRINT",
    label: "Sosmed Sprint",
    hint: "Strategi, analisis, brief & script, copywriting, upload.",
  },
  {
    value: "ECOMMERCE_SPRINT",
    label: "E-Commerce Sprint",
    hint: "Optimasi seller, promo, iklan, analisis funnel.",
  },
  {
    value: "FULL_AGENCY_SPRINT",
    label: "Full Agency Sprint",
    hint: "Seluruh 9 ruangan dikerahkan.",
  },
];

export function isSprintPolling(status: SprintStatus): boolean {
  return status === "QUEUED" || status === "RUNNING";
}

/**
 * Deep link into the Studio Lab for the campaign produced by this sprint.
 * Null while the execution bridge has not created (or linked) a campaign.
 */
export function studioCampaignHref(sprint: {
  clientId: string;
  linkedCampaignId: string | null;
}): string | null {
  if (!sprint.linkedCampaignId) return null;

  const params = new URLSearchParams({
    clientId: sprint.clientId,
    campaignId: sprint.linkedCampaignId,
  });
  return `/studio?${params.toString()}`;
}

export function readinessTone(score: number): {
  label: string;
  text: string;
  bar: string;
} {
  if (score >= 8.2) {
    return {
      label: "Siap eksekusi",
      text: "text-emerald-300",
      bar: "bg-emerald-400",
    };
  }
  if (score >= 6.5) {
    return {
      label: "Perlu catatan",
      text: "text-lime-300",
      bar: "bg-lime-300",
    };
  }
  return {
    label: "Berisiko",
    text: "text-amber-300",
    bar: "bg-amber-400",
  };
}

export function roomProgress(rooms: SprintRoom[]): {
  completed: number;
  total: number;
} {
  return {
    completed: rooms.filter((room) => room.status === "COMPLETED").length,
    total: rooms.length,
  };
}

// ---------------------------------------------------------------------------
// Normalisation helpers
// ---------------------------------------------------------------------------

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (typeof value === "string") {
    try {
      const parsed: unknown = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

function text(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function optionalText(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function numeric(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function normalizeDeliverable(raw: unknown): SprintDeliverable | null {
  if (!isRecord(raw) || typeof raw.title !== "string") return null;
  return {
    type: text(raw.type, "ANALYSIS"),
    title: raw.title,
    summary: text(raw.summary),
    body: text(raw.body),
    ...(typeof raw.metric === "string" ? { metric: raw.metric } : {}),
  };
}

function normalizeDeliverables(raw: unknown): SprintDeliverable[] {
  return parseArray(raw).flatMap((item) =>
    normalizeDeliverable(item) ? [normalizeDeliverable(item)!] : [],
  );
}

function normalizeStatus(value: unknown): SprintStatus {
  const statuses: SprintStatus[] = [
    "QUEUED",
    "RUNNING",
    "AWAITING_CEO_APPROVAL",
    "APPROVED_EXECUTING",
    "COMPLETED",
    "REVISION_REQUESTED",
    "FAILED",
  ];
  return statuses.find((status) => status === value) ?? "FAILED";
}

function normalizeScope(value: unknown): SprintScope {
  return value === "SOCIAL_SPRINT" || value === "ECOMMERCE_SPRINT"
    ? value
    : "FULL_AGENCY_SPRINT";
}

function normalizeWing(value: unknown): RoomWing {
  return value === "ECOMMERCE" ? "ECOMMERCE" : "SOCIAL";
}

function normalizeKind(value: unknown): RoomKind {
  return value === "SOLO" || value === "PAIR" ? value : "TRIAD";
}

function normalizeRoomStatus(value: unknown): RoomStatus {
  return value === "WORKING" || value === "COMPLETED" || value === "FAILED"
    ? value
    : "PENDING";
}

const PHASES: RoomPhase[] = [
  "IDLE",
  "IDEATION",
  "CHALLENGE",
  "SYNTHESIS",
  "DRAFT",
  "REVIEW",
  "DONE",
];

function normalizePhase(value: unknown): RoomPhase {
  return PHASES.find((phase) => phase === value) ?? "IDLE";
}

function normalizeTranscript(raw: unknown): SprintTranscript | null {
  if (!isRecord(raw)) return null;

  if (raw.kind === "TRIAD") {
    const ideator = isRecord(raw.ideator) ? raw.ideator : null;
    const challenger = isRecord(raw.challenger) ? raw.challenger : null;
    const synthesizer = isRecord(raw.synthesizer) ? raw.synthesizer : null;
    const proposal = isRecord(ideator?.output) ? ideator.output : null;
    const challenge = isRecord(challenger?.output) ? challenger.output : null;
    const decision = isRecord(synthesizer?.output) ? synthesizer.output : null;

    if (!ideator || !challenger || !synthesizer || !proposal || !challenge || !decision) {
      return null;
    }

    return {
      kind: "TRIAD",
      ideator: {
        agentId: text(ideator.agentId),
        agentName: text(ideator.agentName),
        at: text(ideator.at),
        options: parseArray(proposal.options).flatMap((item) => {
          if (!isRecord(item) || typeof item.title !== "string") return [];
          return [
            {
              id: text(item.id),
              title: item.title,
              summary: text(item.summary),
              rationale: text(item.rationale),
              expectedImpact: text(item.expectedImpact),
              risk: text(item.risk),
            },
          ];
        }),
        recommendation: text(proposal.recommendation),
        reasoning: text(proposal.reasoning),
      },
      challenger: {
        agentId: text(challenger.agentId),
        agentName: text(challenger.agentName),
        at: text(challenger.at),
        challenges: parseArray(challenge.challenges).flatMap((item) => {
          if (!isRecord(item)) return [];
          return [
            {
              optionId: text(item.optionId),
              verdict:
                item.verdict === "KEEP" || item.verdict === "REJECT"
                  ? item.verdict
                  : "REVISE",
              severity:
                item.severity === "HIGH" || item.severity === "LOW"
                  ? item.severity
                  : "MEDIUM",
              weakPoints: parseArray(item.weakPoints).filter(
                (point): point is string => typeof point === "string",
              ),
              riskIfShipped: text(item.riskIfShipped),
            },
          ];
        }),
        overallConcern: text(challenge.overallConcern),
      },
      synthesizer: {
        agentId: text(synthesizer.agentId),
        agentName: text(synthesizer.agentName),
        at: text(synthesizer.at),
        chosenOptionId: text(decision.chosenOptionId),
        finalTitle: text(decision.finalTitle),
        finalSummary: text(decision.finalSummary),
        rationale: text(decision.rationale),
        challengeResolution: text(decision.challengeResolution),
        confidence: Math.min(1, Math.max(0, numeric(decision.confidence, 0.5))),
        deliverables: normalizeDeliverables(decision.deliverables),
        remainingRisks: parseArray(decision.remainingRisks).filter(
          (risk): risk is string => typeof risk === "string",
        ),
      },
    };
  }

  if (raw.kind === "LINEAR") {
    const steps = parseArray(raw.steps).flatMap((item) => {
      if (!isRecord(item)) return [];
      return [
        {
          agentId: text(item.agentId),
          agentName: text(item.agentName),
          role: text(item.role),
          at: text(item.at),
          headline: text(item.headline),
          body: text(item.body),
          deliverables: normalizeDeliverables(item.deliverables),
        },
      ];
    });

    return steps.length > 0 ? { kind: "LINEAR", steps } : null;
  }

  return null;
}

export function normalizeSprintRoom(raw: unknown): SprintRoom | null {
  if (!isRecord(raw) || typeof raw.teamId !== "string") return null;

  return {
    teamId: raw.teamId,
    name: text(raw.name, raw.teamId),
    wing: normalizeWing(raw.wing),
    kind: normalizeKind(raw.kind),
    status: normalizeRoomStatus(raw.status),
    phase: normalizePhase(raw.phase),
    approval:
      raw.approval === "APPROVED" || raw.approval === "PENDING"
        ? raw.approval
        : null,
    activeAgentId: optionalText(raw.activeAgentId),
    mode: raw.mode === "LLM" || raw.mode === "FALLBACK" ? raw.mode : null,
    llm: optionalText(raw.llm),
    fallbackReason: optionalText(raw.fallbackReason),
    transcript: normalizeTranscript(raw.transcript),
    deliverables: normalizeDeliverables(raw.deliverables),
    confidence:
      typeof raw.confidence === "number" ? raw.confidence : null,
    startedAt: optionalText(raw.startedAt),
    finishedAt: optionalText(raw.finishedAt),
    error: optionalText(raw.error),
  };
}

export function normalizeSprintReport(raw: unknown): SprintReport | null {
  if (!isRecord(raw) || typeof raw.executiveSummary !== "string") {
    return null;
  }

  const risk = isRecord(raw.riskAssessment) ? raw.riskAssessment : {};

  return {
    scope: normalizeScope(raw.scope),
    executiveSummary: raw.executiveSummary,
    keyDebateHighlights: parseArray(raw.keyDebateHighlights).flatMap(
      (item) => {
        if (!isRecord(item) || typeof item.teamName !== "string") return [];
        return [
          {
            teamId: text(item.teamId),
            teamName: item.teamName,
            contestedIdea: text(item.contestedIdea),
            challenge: text(item.challenge),
            resolution: text(item.resolution),
          },
        ];
      },
    ),
    deliverables: parseArray(raw.deliverables).flatMap((item) => {
      if (!isRecord(item) || typeof item.title !== "string") return [];
      return [
        {
          teamId: text(item.teamId),
          teamName: text(item.teamName),
          type: text(item.type),
          title: item.title,
          summary: text(item.summary),
        },
      ];
    }),
    riskAssessment: {
      level:
        risk.level === "LOW" || risk.level === "HIGH" ? risk.level : "MEDIUM",
      notes: parseArray(risk.notes).filter(
        (note): note is string => typeof note === "string",
      ),
    },
    readinessScore: Math.min(10, Math.max(0, numeric(raw.readinessScore))),
    recommendedNextStep: text(raw.recommendedNextStep),
    compiledBy: text(raw.compiledBy, "ops_manager"),
    mode: raw.mode === "LLM" ? "LLM" : "FALLBACK",
    plannedRooms: parseArray(raw.plannedRooms).filter(
      (room): room is string => typeof room === "string",
    ),
  };
}

export function normalizeSprintSummary(raw: unknown): SprintSummary | null {
  if (!isRecord(raw) || typeof raw.id !== "string") return null;

  return {
    id: raw.id,
    clientId: text(raw.clientId),
    sprintScope: normalizeScope(raw.sprintScope),
    status: normalizeStatus(raw.status),
    ceoDirective: text(raw.ceoDirective),
    activeRoom: optionalText(raw.activeRoom),
    ceoFeedback: optionalText(raw.ceoFeedback),
    linkedCampaignId: optionalText(raw.linkedCampaignId),
    managerReport: normalizeSprintReport(raw.managerReport),
    createdAt: text(raw.createdAt),
    updatedAt: text(raw.updatedAt),
  };
}

export function normalizeSprintDetail(raw: unknown): SprintDetail | null {
  const summary = normalizeSprintSummary(raw);
  if (!summary || !isRecord(raw)) return null;

  const states = isRecord(raw.departmentStates) ? raw.departmentStates : {};
  const departmentStates: Record<string, SprintRoom> = {};

  for (const [key, value] of Object.entries(states)) {
    const room = normalizeSprintRoom(value);
    if (room) departmentStates[room.teamId || key] = room;
  }

  const createdBy = isRecord(raw.createdBy)
    ? {
        id: text(raw.createdBy.id),
        name: text(raw.createdBy.name),
      }
    : null;

  return { ...summary, departmentStates, createdBy };
}
