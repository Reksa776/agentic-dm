import {
  handleRouteError,
  jsonError,
  requireClientId,
} from "@/lib/api/http";
import { AnalyticsSyncInputSchema } from "@/lib/ai/schemas";
import { assertClientAccess, requireSessionUser } from "@/lib/auth/session";
import { runAnalyticsSweep } from "@/lib/queue/analytics";

/**
 * Manual analytics sync for the active tenant.
 *
 * Defaults to the 72-hour age gate; pass `forceAllPublished: true` to sync every
 * PUBLISHED campaign of this client immediately (used by the Winning Vault
 * button and by tests).
 */
export async function POST(request: Request): Promise<Response> {
  try {
    const user = await requireSessionUser();
    const clientId = requireClientId(request);
    if (clientId instanceof Response) return clientId;
    await assertClientAccess(user.id, clientId);

    const rawBody: unknown = await request.json().catch(() => ({}));
    const parsedBody = AnalyticsSyncInputSchema.safeParse(rawBody ?? {});
    if (!parsedBody.success) {
      return jsonError(
        "Validasi gagal",
        400,
        parsedBody.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      );
    }

    const summary = await runAnalyticsSweep({
      clientId,
      forceAllPublished: parsedBody.data.forceAllPublished,
      lookbackHours: parsedBody.data.lookbackHours,
      limit: parsedBody.data.limit,
    });

    return Response.json({
      ...summary,
      message: `Sync selesai: ${summary.scanned} campaign diperiksa, ${summary.extracted} winning pattern baru, ${summary.duplicates} duplikat dilewati, ${summary.belowThreshold} di bawah ambang, ${summary.failed} gagal.`,
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
