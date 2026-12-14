/**
 * Loads the tenant context every agent run needs: Client + Brand DNA and the
 * most recent WinningPatterns. Always scoped by `clientId`.
 */
import { prisma } from "@/lib/prisma";
import { BrandDnaSchema, type BrandDna } from "./schemas";

export type WinningPatternContext = {
  id: string;
  patternSummary: string;
  metricHighlight: string;
  createdAt: Date;
};

export type ClientContext = {
  client: BrandDna;
  winningPatterns: WinningPatternContext[];
};

export class ClientNotFoundError extends Error {
  constructor(clientId: string) {
    super(`Client ${clientId} not found`);
    this.name = "ClientNotFoundError";
  }
}

export async function loadClientContext(
  clientId: string,
  patternLimit = 3,
): Promise<ClientContext> {
  const row = await prisma.client.findUnique({
    where: { id: clientId },
    select: {
      id: true,
      slug: true,
      name: true,
      industry: true,
      logoUrl: true,
      primaryColor: true,
      secondaryColor: true,
      fontFamily: true,
      toneOfVoice: true,
      targetAudience: true,
      bannedWords: true,
      products: true,
      timezone: true,
      winningPatterns: {
        orderBy: { createdAt: "desc" },
        take: patternLimit,
        select: {
          id: true,
          patternSummary: true,
          metricHighlight: true,
          createdAt: true,
        },
      },
    },
  });

  if (!row) throw new ClientNotFoundError(clientId);

  const { winningPatterns, ...client } = row;

  return {
    client: BrandDnaSchema.parse(client),
    winningPatterns,
  };
}
