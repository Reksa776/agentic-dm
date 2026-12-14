import { Prisma } from "@prisma/client";
import { connection } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  handleRouteError,
  jsonError,
  readJsonBody,
} from "@/lib/api/http";
import { UpdateClientInputSchema } from "@/lib/ai/schemas";
import { assertClientAccess, requireSessionUser } from "@/lib/auth/session";

const clientDetailSelect = {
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
  createdAt: true,
  updatedAt: true,
  socialAccounts: {
    orderBy: { platform: "asc" },
    select: {
      id: true,
      platform: true,
      accountName: true,
      platformAccountId: true,
      isActive: true,
      tokenExpiresAt: true,
      lastSyncedAt: true,
      createdAt: true,
      updatedAt: true,
      // encryptedAccessToken is intentionally never selected.
    },
  },
  winningPatterns: {
    orderBy: { createdAt: "desc" },
    take: 10,
    select: {
      id: true,
      patternSummary: true,
      metricHighlight: true,
      sourceCampaignId: true,
      createdAt: true,
    },
  },
  _count: {
    select: {
      campaigns: true,
      socialAccounts: true,
      winningPatterns: true,
    },
  },
} satisfies Prisma.ClientSelect;

type RouteParams = { params: Promise<{ clientId: string }> };

export async function GET(
  _request: Request,
  { params }: RouteParams,
): Promise<Response> {
  const { clientId } = await params;
  await connection();

  try {
    const user = await requireSessionUser();
    await assertClientAccess(user.id, clientId);

    const client = await prisma.client.findUnique({
      where: { id: clientId },
      select: clientDetailSelect,
    });

    if (!client) {
      return jsonError("Client tidak ditemukan", 404);
    }

    return Response.json({ client });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function PATCH(
  request: Request,
  { params }: RouteParams,
): Promise<Response> {
  try {
    const { clientId } = await params;
    const user = await requireSessionUser();
    await assertClientAccess(user.id, clientId);

    const body = await readJsonBody(request, UpdateClientInputSchema);
    if (!body.ok) return body.response;

    const existing = await prisma.client.findUnique({
      where: { id: clientId },
      select: { id: true },
    });
    if (!existing) {
      return jsonError("Client tidak ditemukan", 404);
    }

    const { bannedWords, products, ...scalarFields } = body.data;

    const client = await prisma.client.update({
      where: { id: clientId },
      data: {
        ...scalarFields,
        ...(bannedWords === undefined
          ? {}
          : { bannedWords: bannedWords as Prisma.InputJsonValue }),
        ...(products === undefined
          ? {}
          : { products: products as unknown as Prisma.InputJsonValue }),
      },
      select: clientDetailSelect,
    });

    return Response.json({ client });
  } catch (error) {
    return handleRouteError(error);
  }
}
