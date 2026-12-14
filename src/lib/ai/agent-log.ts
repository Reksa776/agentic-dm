/**
 * Append-only writer for `Campaign.agentLogs`.
 *
 * Uses a single MySQL/MariaDB statement so two agents (e.g. the pipeline and a
 * manual editor) cannot overwrite each other's trace entries. The WHERE clause
 * always includes `clientId` — the tenant boundary.
 */
import { prisma } from "@/lib/prisma";
import {
  AgentLogEntrySchema,
  createAgentLog,
  type AgentLogEntry,
  type AgentLogInput,
} from "./schemas";

export function agentLog(
  agent: AgentLogInput["agent"],
  type: AgentLogInput["type"],
  message: string,
  meta?: Record<string, unknown>,
): AgentLogEntry {
  return createAgentLog({ agent, type, message, meta });
}

export async function appendAgentLogs(
  campaignId: string,
  clientId: string,
  entries: AgentLogInput[],
): Promise<AgentLogEntry[]> {
  if (entries.length === 0) return [];

  const validated = entries.map((entry) =>
    AgentLogEntrySchema.parse({
      at: entry.at ?? new Date().toISOString(),
      agent: entry.agent,
      type: entry.type,
      message: entry.message,
      ...(entry.meta ? { meta: entry.meta } : {}),
    }),
  );

  const payload = JSON.stringify(validated);
  // MySQL/MariaDB: merge two JSON arrays atomically so concurrent writers do
  // not overwrite each other's trace entries.
  const updated = await prisma.$executeRaw`
    UPDATE campaigns
    SET agentLogs = JSON_MERGE_PRESERVE(COALESCE(agentLogs, JSON_ARRAY()), ${payload}),
        updatedAt = NOW()
    WHERE id = ${campaignId}
      AND clientId = ${clientId}
  `;

  if (updated === 0) {
    throw new Error(
      `Campaign ${campaignId} not found for client ${clientId} while appending agent logs`,
    );
  }

  return validated;
}
