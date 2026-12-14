/**
 * Render storage abstraction.
 *
 * Today the local driver writes under `public/renders/<clientId>/<campaignId>/`.
 * Swapping in S3/R2 later only requires another `RenderStorage` implementation:
 * callers use `renderStorage.save(...)` and persist the returned public URL.
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

export type RenderStorageInput = {
  clientId: string;
  campaignId: string;
  slideNumber: number;
  png: Buffer;
};

export type RenderStorageResult = {
  url: string;
  absolutePath: string;
  bytes: number;
};

export interface RenderStorage {
  save(input: RenderStorageInput): Promise<RenderStorageResult>;
}

/** Keep tenant identifiers from escaping the renders directory. */
function safeSegment(value: string): string {
  const cleaned = value.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 120);
  return cleaned.length > 0 ? cleaned : "unknown";
}

class LocalRenderStorage implements RenderStorage {
  async save(input: RenderStorageInput): Promise<RenderStorageResult> {
    const relativeDirectory = path.posix.join(
      "renders",
      safeSegment(input.clientId),
      safeSegment(input.campaignId),
    );
    const fileName = `slide-${input.slideNumber}.png`;
    const absoluteDirectory = path.join(
      process.cwd(),
      "public",
      ...relativeDirectory.split("/"),
    );

    await mkdir(absoluteDirectory, { recursive: true });
    const absolutePath = path.join(absoluteDirectory, fileName);
    await writeFile(absolutePath, input.png);

    // The file name is stable across re-renders, so bust the browser cache.
    const version = Date.now();
    return {
      url: `/${relativeDirectory}/${fileName}?v=${version}`,
      absolutePath,
      bytes: input.png.byteLength,
    };
  }
}

export const renderStorage: RenderStorage = new LocalRenderStorage();
