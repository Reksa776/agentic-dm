/**
 * Server-only session + tenant authorization helpers.
 *
 * The HTTP-only cookie holds an HS256 JWT. Identity lives in the token, but
 * every tenant check is resolved from `ClientMember` in the database — the API
 * never trusts a clientId supplied by the caller.
 */
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { NotFoundError, UnauthorizedError } from "./errors";
import {
  SESSION_COOKIE,
  SESSION_TTL_SECONDS,
  createSessionToken,
  verifySessionToken,
} from "./token";

export type SessionUser = {
  id: string;
  email: string;
  name: string;
};

export type ClientRoleValue = "OWNER" | "MEMBER";

export type ClientMembership = {
  clientId: string;
  role: ClientRoleValue;
};

function cookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    // Enable behind HTTPS in production (`AUTH_COOKIE_SECURE=true`).
    secure: process.env.AUTH_COOKIE_SECURE === "true",
    maxAge: SESSION_TTL_SECONDS,
  };
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const claims = await verifySessionToken(token);
  if (!claims) return null;

  return prisma.user.findUnique({
    where: { id: claims.userId },
    select: { id: true, email: true, name: true },
  });
}

/** Throws UnauthorizedError (401) when there is no valid session. */
export async function requireSessionUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) throw new UnauthorizedError();
  return user;
}

/**
 * Throws NotFoundError (404) when the user is not a member of `clientId`, so
 * other tenants stay invisible rather than returning 403.
 */
export async function assertClientAccess(
  userId: string,
  clientId: string,
): Promise<ClientMembership> {
  const membership = await prisma.clientMember.findUnique({
    where: { userId_clientId: { userId, clientId } },
    select: { clientId: true, role: true },
  });

  if (!membership) throw new NotFoundError("Client tidak ditemukan");

  return { clientId: membership.clientId, role: membership.role };
}

export async function setSession(user: {
  id: string;
  email: string;
}): Promise<void> {
  const token = await createSessionToken({
    userId: user.id,
    email: user.email,
  });
  (await cookies()).set(SESSION_COOKIE, token, cookieOptions());
}

export async function clearSession(): Promise<void> {
  (await cookies()).set(SESSION_COOKIE, "", {
    ...cookieOptions(),
    maxAge: 0,
  });
}
