/** Small fetch wrapper that preserves the API's structured error payload. */

export type ApiErrorDetail = { path: string; message: string };

export class ApiClientError extends Error {
  readonly status: number;
  readonly details: ApiErrorDetail[];

  constructor(message: string, status: number, details: ApiErrorDetail[] = []) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.details = details;
  }
}

type ApiErrorBody = {
  error?: {
    message?: unknown;
    details?: unknown;
  };
};

function parseErrorBody(body: unknown): {
  message?: string;
  details: ApiErrorDetail[];
} {
  if (!body || typeof body !== "object") return { details: [] };
  const error = (body as ApiErrorBody).error;
  if (!error || typeof error !== "object") return { details: [] };

  return {
    message:
      typeof error.message === "string" ? error.message : "Permintaan gagal",
    details: Array.isArray(error.details)
      ? error.details.flatMap((detail) => {
          if (!detail || typeof detail !== "object") return [];
          const record = detail as Record<string, unknown>;
          if (typeof record.message !== "string") return [];
          return [
            {
              path: typeof record.path === "string" ? record.path : "",
              message: record.message,
            },
          ];
        })
      : [],
  };
}

export async function fetchJson<T>(
  url: string,
  init?: RequestInit,
): Promise<T> {
  const headers = new Headers(init?.headers);
  if (init?.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(url, {
    ...init,
    headers,
    cache: "no-store",
  });

  const body: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const parsed = parseErrorBody(body);
    throw new ApiClientError(
      parsed.message ?? `Permintaan gagal (${response.status})`,
      response.status,
      parsed.details,
    );
  }

  return body as T;
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiClientError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return "Terjadi kesalahan tak terduga";
}
