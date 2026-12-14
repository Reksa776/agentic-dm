/**
 * Serves rendered PNGs written under `public/renders/` at runtime.
 *
 * A production `next start` process only exposes files that existed when it
 * booted, so files created by the renderer need a handler. The URL shape is
 * unchanged (`/renders/<clientId>/<campaignId>/slide-N.png`), which keeps the
 * storage abstraction swap-friendly.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";

type RouteParams = { params: Promise<{ path: string[] }> };

const SAFE_SEGMENT = /^[a-zA-Z0-9_.-]+$/;

export async function GET(
  _request: Request,
  { params }: RouteParams,
): Promise<Response> {
  const { path: segments } = await params;

  if (
    !Array.isArray(segments) ||
    segments.length === 0 ||
    segments.some((segment) => !SAFE_SEGMENT.test(segment) || segment === "..")
  ) {
    return new Response("Not found", { status: 404 });
  }

  const root = path.join(process.cwd(), "public", "renders");
  const filePath = path.join(root, ...segments);

  if (!filePath.startsWith(`${root}${path.sep}`)) {
    return new Response("Not found", { status: 404 });
  }

  try {
    const png = await readFile(filePath);
    return new Response(new Uint8Array(png), {
      headers: {
        "Content-Type": "image/png",
        // Stored URLs include a `?v=` cache-buster per render.
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
