/**
 * Next.js 16 proxy (formerly middleware): optimistic page guard only.
 *
 * It verifies the session cookie and redirects on the page boundary. API
 * authorization is enforced in every route handler against `ClientMember`.
 */
import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/auth/token";

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const session = token ? await verifySessionToken(token) : null;

  if (pathname === "/login") {
    if (session) {
      return NextResponse.redirect(new URL("/office", request.url));
    }
    return NextResponse.next();
  }

  if (!session) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", `${pathname}${search}`);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/",
    "/login",
    "/office/:path*",
    "/studio/:path*",
    "/brand-dna/:path*",
    "/winning-vault/:path*",
    "/editorial-calendar/:path*",
    "/integrations/:path*",
  ],
};
