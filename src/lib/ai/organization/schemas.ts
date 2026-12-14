/**
 * Zod contracts for the Virtual Office organization engine.
 *
 * Everything the 24-agent org produces is validated here before it is written
 * to `AgencySprint.departmentStates` / `managerReport`. The same schemas feed
 * `generateObject`, so LLM and deterministic fallback output share one shape.
 */
import { z } from "zod";

// ---------------------------------------------------------------------------
// Enums shared with prisma/schema.prisma
// ---------------------------------------------------------------------------

export const SprintScopeSchema = z.enum([
  "SOCIAL_SPRINT",
  "ECOMMERCE_SPRINT",
  "FULL_AGENCY_SPRINT",
]);

export type SprintScopeValue = z.infer<typeof SprintScopeSchema>;

export const SprintStatusValues = [
  "QUEUED",
  "RUNNING",
  "AWAITING_CEO_APPROVAL",
  "APPROVED_EXECUTING",
  "COMPLETED",
  "REVISION_REQUESTED",
  "FAILED",
] as const;

export const SprintStatusSchema = z.enum(SprintStatusValues);

export const WingSchema = z.enum(["SOCIAL", "ECOMMERCE"]);
export type WingValue = z.infer<typeof WingSchema>;

export const TeamKindSchema = z.enum(["TRIAD", "SOLO", "PAIR"]);
export type TeamKindValue = z.infer<typeof TeamKindSchema>;

export const RoomPhaseSchema = z.enum([
  "IDLE",
  "IDEATION",
  "CHALLENGE",
  "SYNTHESIS",
  "DRAFT",
  "REVIEW",
  "DONE",
]);

export type RoomPhaseValue = z.infer<typeof RoomPhaseSchema>;

export const RoomStatusSchema = z.enum([
  "PENDING",
  "WORKING",
  "COMPLETED",
  "FAILED",
]);

export type RoomStatusValue = z.infer<typeof RoomStatusSchema>;

/** Set by the execution bridge once the CEO's ACC approves the deliverable. */
export const RoomApprovalSchema = z.enum(["PENDING", "APPROVED"]);

export type RoomApprovalValue = z.infer<typeof RoomApprovalSchema>;

// ---------------------------------------------------------------------------
// Deliverables
// ---------------------------------------------------------------------------

export const DeliverableTypeSchema = z.enum([
  "CONTENT_CONCEPT",
  "SCRIPT",
  "CAPTION",
  "PROMO_PLAN",
  "AD_STRUCTURE",
  "STORE_AUDIT",
  "UPLOAD_PLAN",
  "ANALYSIS",
]);

export type DeliverableTypeValue = z.infer<typeof DeliverableTypeSchema>;

export const DeliverableSchema = z.object({
  type: DeliverableTypeSchema,
  title: z.string().trim().min(1).max(200),
  summary: z.string().trim().min(1).max(2_000),
  body: z.string().trim().min(1).max(4_000),
  metric: z.string().trim().max(200).optional(),
});

export type Deliverable = z.infer<typeof DeliverableSchema>;

// ---------------------------------------------------------------------------
// Debate triad
// ---------------------------------------------------------------------------

export const DebateOptionSchema = z.object({
  id: z.string().trim().min(1).max(24),
  title: z.string().trim().min(1).max(200),
  summary: z.string().trim().min(1).max(1_200),
  rationale: z.string().trim().min(1).max(1_200),
  expectedImpact: z.string().trim().min(1).max(600),
  risk: z.string().trim().min(1).max(600),
});

export type DebateOption = z.infer<typeof DebateOptionSchema>;

export const ProposerOutputSchema = z.object({
  options: z.array(DebateOptionSchema).min(3).max(4),
  recommendation: z.string().trim().min(1).max(1_200),
  reasoning: z.string().trim().min(1).max(2_000),
});

export type ProposerOutput = z.infer<typeof ProposerOutputSchema>;

export const ChallengeVerdictSchema = z.enum(["KEEP", "REVISE", "REJECT"]);
export const SeveritySchema = z.enum(["LOW", "MEDIUM", "HIGH"]);

export const ChallengeSchema = z.object({
  optionId: z.string().trim().min(1).max(24),
  verdict: ChallengeVerdictSchema,
  severity: SeveritySchema,
  weakPoints: z.array(z.string().trim().min(1).max(600)).min(1).max(5),
  riskIfShipped: z.string().trim().min(1).max(800),
});

export type Challenge = z.infer<typeof ChallengeSchema>;

export const ChallengerOutputSchema = z.object({
  challenges: z.array(ChallengeSchema).min(3).max(4),
  overallConcern: z.string().trim().min(1).max(1_500),
});

export type ChallengerOutput = z.infer<typeof ChallengerOutputSchema>;

export const TriadDecisionSchema = z.object({
  chosenOptionId: z.string().trim().min(1).max(24),
  finalTitle: z.string().trim().min(1).max(200),
  finalSummary: z.string().trim().min(1).max(2_000),
  rationale: z.string().trim().min(1).max(2_000),
  challengeResolution: z.string().trim().min(1).max(2_000),
  confidence: z.number().min(0).max(1),
  deliverables: z.array(DeliverableSchema).min(1).max(5),
  remainingRisks: z.array(z.string().trim().min(1).max(600)).max(6).default([]),
});

export type TriadDecision = z.infer<typeof TriadDecisionSchema>;

export const AgentIdSchema = z.string().trim().min(1).max(64);

export const TriadTranscriptSchema = z.object({
  kind: z.literal("TRIAD"),
  ideator: z.object({
    agentId: AgentIdSchema,
    agentName: z.string().min(1),
    at: z.string().min(1),
    output: ProposerOutputSchema,
  }),
  challenger: z.object({
    agentId: AgentIdSchema,
    agentName: z.string().min(1),
    at: z.string().min(1),
    output: ChallengerOutputSchema,
  }),
  synthesizer: z.object({
    agentId: AgentIdSchema,
    agentName: z.string().min(1),
    at: z.string().min(1),
    output: TriadDecisionSchema,
  }),
});

export type TriadTranscript = z.infer<typeof TriadTranscriptSchema>;

// ---------------------------------------------------------------------------
// Solo / pair teams
// ---------------------------------------------------------------------------

export const LinearAgentOutputSchema = z.object({
  headline: z.string().trim().min(1).max(200),
  body: z.string().trim().min(1).max(4_000),
  deliverables: z.array(DeliverableSchema).min(1).max(4),
});

export type LinearAgentOutput = z.infer<typeof LinearAgentOutputSchema>;

export const LinearStepSchema = z.object({
  agentId: AgentIdSchema,
  agentName: z.string().min(1),
  role: z.string().min(1),
  at: z.string().min(1),
  headline: z.string().min(1),
  body: z.string().min(1),
  deliverables: z.array(DeliverableSchema).min(1).max(4),
});

export type LinearStep = z.infer<typeof LinearStepSchema>;

export const LinearTranscriptSchema = z.object({
  kind: z.literal("LINEAR"),
  steps: z.array(LinearStepSchema).min(1).max(3),
});

export type LinearTranscript = z.infer<typeof LinearTranscriptSchema>;

// ---------------------------------------------------------------------------
// Room + report state
// ---------------------------------------------------------------------------

export const RoomStateSchema = z.object({
  teamId: z.string().min(1),
  name: z.string().min(1),
  wing: WingSchema,
  kind: TeamKindSchema,
  status: RoomStatusSchema,
  phase: RoomPhaseSchema,
  approval: RoomApprovalSchema.nullable().default(null),
  activeAgentId: z.string().nullable(),
  mode: z.enum(["LLM", "FALLBACK"]).nullable(),
  llm: z.string().nullable(),
  fallbackReason: z.string().nullable(),
  transcript: z.union([TriadTranscriptSchema, LinearTranscriptSchema]).nullable(),
  deliverables: z.array(DeliverableSchema),
  confidence: z.number().min(0).max(1).nullable(),
  startedAt: z.string().nullable(),
  finishedAt: z.string().nullable(),
  error: z.string().nullable(),
});

export type RoomState = z.infer<typeof RoomStateSchema>;

export const DepartmentStatesSchema = z.record(
  z.string(),
  RoomStateSchema,
);

export type DepartmentStates = z.infer<typeof DepartmentStatesSchema>;

export const ManagerReportSchema = z.object({
  scope: SprintScopeSchema,
  executiveSummary: z.string().trim().min(1).max(3_000),
  keyDebateHighlights: z
    .array(
      z.object({
        teamId: z.string().min(1),
        teamName: z.string().min(1),
        contestedIdea: z.string().min(1).max(1_200),
        challenge: z.string().min(1).max(1_200),
        resolution: z.string().min(1).max(1_200),
      }),
    )
    .max(12),
  deliverables: z
    .array(
      z.object({
        teamId: z.string().min(1),
        teamName: z.string().min(1),
        type: DeliverableTypeSchema,
        title: z.string().min(1).max(200),
        summary: z.string().min(1).max(2_000),
      }),
    )
    .max(30),
  riskAssessment: z.object({
    level: SeveritySchema,
    notes: z.array(z.string().min(1).max(600)).max(10),
  }),
  readinessScore: z.number().min(0).max(10),
  recommendedNextStep: z.string().trim().min(1).max(1_200),
  compiledBy: z.string().min(1),
  mode: z.enum(["LLM", "FALLBACK"]),
  plannedRooms: z.array(z.string().min(1)),
});

export type ManagerReport = z.infer<typeof ManagerReportSchema>;

// ---------------------------------------------------------------------------
// API request contracts
// ---------------------------------------------------------------------------

export const CreateAgencySprintInputSchema = z.object({
  clientId: z.string().trim().min(1),
  ceoDirective: z
    .string()
    .trim()
    .min(10, "Arahan CEO minimal 10 karakter")
    .max(4_000),
  /** Optional: let the AI Operations Manager decide the divisions instead. */
  sprintScope: SprintScopeSchema.optional(),
});

export type CreateAgencySprintInput = z.infer<
  typeof CreateAgencySprintInputSchema
>;

export const SprintDecisionInputSchema = z
  .object({
    decision: z.enum(["APPROVE", "REVISE"]),
    feedback: z.string().trim().max(2_000).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.decision === "REVISE" && (value.feedback ?? "").length < 10) {
      ctx.addIssue({
        code: "custom",
        path: ["feedback"],
        message: "Catatan revisi minimal 10 karakter",
      });
    }
  });

export type SprintDecisionInput = z.infer<typeof SprintDecisionInputSchema>;
