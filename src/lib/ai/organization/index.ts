/**
 * Public surface of the AI organization engine (Fase 1).
 *
 * Import from "@/lib/ai/organization" instead of reaching into individual files.
 */
export * from "./schemas";
export {
  TEAMS,
  TEAM_BY_ID,
  SCOPE_ROOMS,
  SCOPE_LABEL,
  OPS_MANAGER,
  totalAgentCount,
  type AgentDefinition,
  type TeamDefinition,
  type TeamId,
} from "./roster";
export {
  runDebateTriad,
  type TriadResult,
  type TriadPhase,
  type TriadProgressHandler,
} from "./triad";
export {
  runLinearTeam,
  type LinearResult,
  type LinearPhase,
} from "./linear";
export {
  planSprint,
  compileExecutiveReport,
  type SprintPlan,
} from "./ops-manager";
export {
  executeSprintDecision,
  extractBridgeContent,
  type BridgeContent,
  type SprintExecutionResult,
} from "./executor";
export {
  runAgencySprint,
  dispatchAgencySprint,
  createPendingRooms,
  type SprintRunResult,
  type SprintDispatchResult,
} from "./sprint";
