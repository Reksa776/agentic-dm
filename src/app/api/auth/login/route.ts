import { prisma } from "@/lib/prisma";
import {
  handleRouteError,
  jsonError,
  readJsonBody,
} from "@/lib/api/http";
import { LoginInputSchema } from "@/lib/ai/schemas";
import { verifyPassword } from "@/lib/auth/password";
import { setSession } from "@/lib/auth/session";
import {
  consumeRateLimit,
  loginRule,
  rateLimitResponse,
  requestIp,
} from "@/lib/rate-limit";

export async function POST(request: Request): Promise<Response> {
  try {
    // Brute-force guard for the whole endpoint, before any password hashing.
    const limit = await consumeRateLimit({
      scope: "login-ip",
      identifier: requestIp(request),
      rule: loginRule(),
    });
    if (!limit.allowed) {
      return rateLimitResponse(
        limit,
        "Terlalu banyak percobaan login dari IP ini. Coba lagi beberapa saat lagi.",
      );
    }

    const body = await readJsonBody(request, LoginInputSchema);
    if (!body.ok) return body.response;

    const email = body.data.email.toLowerCase();

    const user = await prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        email: true,
        name: true,
        passwordHash: true,
      },
    });

    const valid = user
      ? await verifyPassword(body.data.password, user.passwordHash)
      : false;

    if (!user || !valid) {
      return jsonError("Email atau password salah", 401);
    }

    await setSession(user);

    const memberships = await prisma.clientMember.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "asc" },
      select: {
        role: true,
        client: { select: { id: true, slug: true, name: true } },
      },
    });

    return Response.json({
      user: { id: user.id, email: user.email, name: user.name },
      clients: memberships.map((membership) => ({
        ...membership.client,
        role: membership.role,
      })),
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
