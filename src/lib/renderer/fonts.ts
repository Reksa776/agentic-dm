/**
 * Local fonts for the Satori renderer.
 *
 * Satori must not depend on a CDN: the TTF files live in `src/assets/fonts`
 * and are read from disk once per process. `next.config.ts` includes this
 * directory in the output file trace so production builds keep them.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";

export const RENDER_FONT_FAMILY = "DejaVu Sans";

type FontSource = {
  file: string;
  weight: 400 | 700;
  style: "normal";
};

const FONT_SOURCES: FontSource[] = [
  { file: "DejaVuSans.ttf", weight: 400, style: "normal" },
  { file: "DejaVuSans-Bold.ttf", weight: 700, style: "normal" },
];

export type RenderFont = {
  name: string;
  data: ArrayBuffer;
  weight: 400 | 700;
  style: "normal";
};

const globalForFonts = globalThis as unknown as {
  __amlRenderFonts?: Promise<RenderFont[]>;
};

async function loadRenderFonts(): Promise<RenderFont[]> {
  const baseDirectory = path.join(process.cwd(), "src", "assets", "fonts");

  return Promise.all(
    FONT_SOURCES.map(async (source) => {
      const buffer = await readFile(path.join(baseDirectory, source.file));
      // Copy into a standalone ArrayBuffer: a Buffer may be a view into a
      // larger pooled allocation that Satori cannot consume reliably.
      const data = buffer.buffer.slice(
        buffer.byteOffset,
        buffer.byteOffset + buffer.byteLength,
      ) as ArrayBuffer;

      return {
        name: RENDER_FONT_FAMILY,
        data,
        weight: source.weight,
        style: source.style,
      };
    }),
  );
}

export function getRenderFonts(): Promise<RenderFont[]> {
  if (!globalForFonts.__amlRenderFonts) {
    globalForFonts.__amlRenderFonts = loadRenderFonts().catch((error: unknown) => {
      // Reset the cache so a transient read error can be retried.
      globalForFonts.__amlRenderFonts = undefined;
      throw error;
    });
  }

  return globalForFonts.__amlRenderFonts;
}
