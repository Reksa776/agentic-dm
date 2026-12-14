import { z } from "zod";
import {
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
} from "@/lib/auth/errors";

export function jsonError(
  message: string,
  status: number,
  details?: unknown,
): Response {
  return Response.json(
    { error: { message, ...(details === undefined ? {} : { details }) } },
    { status },
  );
}

export function handleRouteError(error: unknown): Response {
  if (error instanceof UnauthorizedError) {
    return jsonError(error.message, 401);
  }

  if (error instanceof NotFoundError) {
    return jsonError(error.message, 404);
  }

  if (error instanceof ForbiddenError) {
    return jsonError(error.message, 403);
  }

  if (error instanceof z.ZodError) {
    return jsonError(
      "Validasi gagal",
      400,
      error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      })),
    );
  }

  console.error("[api]", error);
  return jsonError("Terjadi kesalahan internal", 500);
}

export async function readJsonBody<T>(
  request: Request,
  schema: z.ZodType<T>,
): Promise<
  { ok: true; data: T } | { ok: false; response: Response }
> {
  let raw: unknown;

  try {
    raw = await request.json();
  } catch {
    return {
      ok: false,
      response: jsonError("Body request harus JSON yang valid", 400),
    };
  }

  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      response: jsonError(
        "Validasi gagal",
        400,
        parsed.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      ),
    };
  }

  return { ok: true, data: parsed.data };
}

export function requireClientId(request: Request): string | Response {
  const clientId = new URL(request.url).searchParams.get("clientId")?.trim();
  if (!clientId) {
    return jsonError("Query parameter clientId wajib diisi", 400);
  }
  return clientId;
}

export function parseSlideNumber(value: string): number | null {
  if (!/^\d+$/.test(value)) return null;
  const parsed = Number.parseInt(value, 10);
  return Number.isSafeInteger(parsed) && parsed >= 1 ? parsed : null;
}
