import { connection } from "next/server";
import { prisma } from "@/lib/prisma";
import { handleRouteError } from "@/lib/api/http";
import { requireSessionUser } from "@/lib/auth/session";

export async function GET(): Promise<Response> {
  await connection();

  try {
    const user = await requireSessionUser();

    const memberships = await prisma.clientMember.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "asc" },
      select: {
        role: true,
        client: { select: { id: true, slug: true, name: true } },
      },
    });

    return Response.json({
      user,
      clients: memberships.map((membership) => ({
        ...membership.client,
        role: membership.role,
      })),
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
