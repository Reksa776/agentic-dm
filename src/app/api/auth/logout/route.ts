import { handleRouteError } from "@/lib/api/http";
import { clearSession } from "@/lib/auth/session";

export async function POST(): Promise<Response> {
  try {
    await clearSession();
    return Response.json({ ok: true, message: "Sesi diakhiri." });
  } catch (error) {
    return handleRouteError(error);
  }
}
