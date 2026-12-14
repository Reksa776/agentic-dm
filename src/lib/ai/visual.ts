/**
 * Background generator adapter. Fal.ai/Flux is used when FAL_KEY is present;
 * otherwise every slide gets a local placeholder so Tahap 2 remains testable.
 * `finalRenderedUrl` is deliberately left null for Tahap 4 (Satori/Puppeteer).
 */
import { z } from "zod";

export const LOCAL_VISUAL_PLACEHOLDER = "/placeholders/visual-fallback.svg";

const FalResponseSchema = z.object({
  images: z
    .array(
      z.object({
        url: z.string().url(),
      }),
    )
    .min(1),
});

export type VisualResult = {
  url: string;
  mode: "FAL" | "PLACEHOLDER";
  fallbackReason?: string;
};

export async function generateBackground(
  prompt: string,
  slideNumber: number,
): Promise<VisualResult> {
  const falKey = process.env.FAL_KEY?.trim();

  if (!falKey) {
    return {
      url: `${LOCAL_VISUAL_PLACEHOLDER}#slide-${slideNumber}`,
      mode: "PLACEHOLDER",
      fallbackReason: "FAL_KEY kosong",
    };
  }

  const model = process.env.FAL_MODEL?.trim() || "fal-ai/flux/schnell";

  try {
    const response = await fetch(`https://fal.run/${model}`, {
      method: "POST",
      headers: {
        Authorization: `Key ${falKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        prompt,
        image_size: "portrait_4_3",
        num_images: 1,
        enable_safety_checker: true,
      }),
      signal: AbortSignal.timeout(60_000),
    });

    if (!response.ok) {
      throw new Error(`Fal.ai responded with ${response.status}`);
    }

    const parsed = FalResponseSchema.parse(
      (await response.json()) as unknown,
    );

    return { url: parsed.images[0].url, mode: "FAL" };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Panggilan Fal.ai gagal";
    return {
      url: `${LOCAL_VISUAL_PLACEHOLDER}#slide-${slideNumber}`,
      mode: "PLACEHOLDER",
      fallbackReason: message,
    };
  }
}
