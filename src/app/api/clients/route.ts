import { connection } from "next/server";
import { prisma } from "@/lib/prisma";
import { handleRouteError } from "@/lib/api/http";
import { requireSessionUser } from "@/lib/auth/session";

export async function GET(): Promise<Response> {
  // Session-derived output must never be prerendered/cached.
  await connection();

  try {
    const user = await requireSessionUser();

    const clients = await prisma.client.findMany({
      // Only tenants the caller is a member of; never the global list.
      where: { members: { some: { userId: user.id } } },
      orderBy: { name: "asc" },
      select: {
        id: true,
        slug: true,
        name: true,
        industry: true,
        logoUrl: true,
        primaryColor: true,
        secondaryColor: true,
        fontFamily: true,
        timezone: true,
        createdAt: true,
        updatedAt: true,
        _count: {
          select: {
            campaigns: true,
            socialAccounts: true,
            winningPatterns: true,
          },
        },
      },
    });

    return Response.json({ clients });
  } catch (error) {
    return handleRouteError(error);
  }
}
