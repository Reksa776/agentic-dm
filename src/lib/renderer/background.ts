/**
 * Raw background resolution for the renderer.
 *
 * `/placeholders/...` URLs (and any fetch failure) resolve to `null`, which
 * makes the template paint a solid/gradient background from the Brand DNA
 * colors instead of crashing the render.
 */
const MAX_BACKGROUND_BYTES = 8 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 8_000;

export type BackgroundResult = {
  dataUri: string | null;
  mode: "PHOTO" | "GRADIENT";
  reason?: string;
};

export async function loadBackgroundDataUri(
  url: string | null | undefined,
): Promise<BackgroundResult> {
  const trimmed = url?.trim();
  if (!trimmed) {
    return { dataUri: null, mode: "GRADIENT", reason: "rawBackgroundUrl kosong" };
  }

  // Local placeholders are not real imagery; fall back to a branded gradient.
  if (trimmed.startsWith("/")) {
    return {
      dataUri: null,
      mode: "GRADIENT",
      reason: "placeholder lokal / URL relatif",
    };
  }

  if (trimmed.startsWith("data:image/")) {
    return { dataUri: trimmed, mode: "PHOTO" };
  }

  try {
    const response = await fetch(trimmed, {
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: { Accept: "image/*" },
    });

    if (!response.ok) {
      return {
        dataUri: null,
        mode: "GRADIENT",
        reason: `background fetch ${response.status}`,
      };
    }

    const contentType = response.headers.get("content-type") ?? "";
    if (!contentType.startsWith("image/")) {
      return {
        dataUri: null,
        mode: "GRADIENT",
        reason: `content-type bukan gambar (${contentType || "unknown"})`,
      };
    }

    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.byteLength === 0 || buffer.byteLength > MAX_BACKGROUND_BYTES) {
      return {
        dataUri: null,
        mode: "GRADIENT",
        reason: "ukuran background tidak valid",
      };
    }

    return {
      dataUri: `data:${contentType};base64,${buffer.toString("base64")}`,
      mode: "PHOTO",
    };
  } catch (error) {
    return {
      dataUri: null,
      mode: "GRADIENT",
      reason: error instanceof Error ? error.message : "background fetch gagal",
    };
  }
}
