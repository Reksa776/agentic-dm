/**
 * Researcher agent.
 *
 * Search tools are intentionally behind a small interface so Tavily/Serper can
 * be swapped without touching the pipeline. When keys are missing, the
 * deterministic fallback still produces usable, clearly-labelled research.
 */
import { generateObject } from "ai";
import { z } from "zod";
import type { ClientContext } from "./context";
import { pickProduct } from "./brand-rules";
import { describeLlm, llmAbortSignal, resolveLlm } from "./llm";
import {
  ResearchOutputSchema,
  type ResearchOutput,
} from "./schemas";

export type SearchResult = {
  title: string;
  url: string;
  snippet: string;
  provider: "tavily" | "serper";
};

export interface ResearchSearchTool {
  name: "tavily" | "serper";
  search(query: string): Promise<SearchResult[]>;
}

const TavilyResponseSchema = z.object({
  results: z
    .array(
      z.object({
        title: z.string().default(""),
        url: z.string().url(),
        content: z.string().default(""),
      }),
    )
    .default([]),
});

const SerperResponseSchema = z.object({
  organic: z
    .array(
      z.object({
        title: z.string().default(""),
        link: z.string().url(),
        snippet: z.string().default(""),
      }),
    )
    .default([]),
});

async function postJson(
  url: string,
  body: unknown,
  headers: Record<string, string>,
): Promise<unknown> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });

  if (!response.ok) {
    throw new Error(`${new URL(url).hostname} responded with ${response.status}`);
  }

  return response.json() as Promise<unknown>;
}

export function getSearchTool(): ResearchSearchTool | null {
  const tavilyKey = process.env.TAVILY_API_KEY?.trim();
  if (tavilyKey) {
    return {
      name: "tavily",
      async search(query) {
        const raw = await postJson(
          "https://api.tavily.com/search",
          {
            api_key: tavilyKey,
            query,
            search_depth: "basic",
            max_results: 5,
            include_answer: false,
          },
          { Authorization: `Bearer ${tavilyKey}` },
        );
        const parsed = TavilyResponseSchema.parse(raw);
        return parsed.results.map((result) => ({
          title: result.title,
          url: result.url,
          snippet: result.content.slice(0, 500),
          provider: "tavily" as const,
        }));
      },
    };
  }

  const serperKey = process.env.SERPER_API_KEY?.trim();
  if (serperKey) {
    return {
      name: "serper",
      async search(query) {
        const raw = await postJson(
          "https://google.serper.dev/search",
          { q: query, num: 5, gl: "id", hl: "id" },
          { "X-API-KEY": serperKey },
        );
        const parsed = SerperResponseSchema.parse(raw);
        return parsed.organic.map((result) => ({
          title: result.title,
          url: result.link,
          snippet: result.snippet.slice(0, 500),
          provider: "serper" as const,
        }));
      },
    };
  }

  return null;
}

const ResearchDraftSchema = ResearchOutputSchema.omit({
  sources: true,
  mode: true,
  fallbackReason: true,
});

export type ResearcherResult = ResearchOutput & {
  searchProvider: "tavily" | "serper" | "none";
  llm: string | null;
};

function titleCase(value: string): string {
  return value
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join("");
}

function toHashtag(value: string): string {
  const cleaned = value
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 3)
    .map(titleCase)
    .join("");

  return cleaned ? `#${cleaned}` : "";
}

function fallbackHashtags(ctx: ClientContext): string[] {
  const heroProducts = ctx.client.products
    .filter((product) => product.isHero)
    .slice(0, 2)
    .map((product) => product.name.split(/\s+/).slice(0, 2).join(" "));

  const candidates = [
    toHashtag(ctx.client.name),
    toHashtag(ctx.client.industry),
    ...heroProducts.map(toHashtag),
    "#BrandStory",
    "#DiBalikLayar",
    "#RitualHarian",
  ];

  return Array.from(new Set(candidates.filter(Boolean))).slice(0, 8);
}

function shortAudience(ctx: ClientContext): string {
  const firstSentence = ctx.client.targetAudience.split(/[.!?]/)[0]?.trim();
  return firstSentence && firstSentence.length > 8
    ? firstSentence.slice(0, 120)
    : "audiens utama brand ini";
}

function deterministicResearch(
  ctx: ClientContext,
  briefPrompt: string,
  sources: SearchResult[],
  fallbackReason: string,
  searchProvider: ResearcherResult["searchProvider"],
  llm: string | null,
): ResearcherResult {
  const product = pickProduct(ctx.client.products, briefPrompt);
  const productName = product.name;
  const productDetail =
    product.description || "nilai utama yang ditawarkan brand";

  const parsed = ResearchOutputSchema.parse({
    trends: [
      {
        topic: `Edukasi seputar ${productName}`,
        momentum: "Sinyal kualitatif — fallback deterministik",
        insight: `Audiens ${ctx.client.industry} merespons konten yang menjelaskan proses dan alasan di balik produk, bukan sekadar klaim jualan.`,
      },
      {
        topic: `Transparansi di industri ${ctx.client.industry}`,
        momentum: "Sinyal kualitatif — fallback deterministik",
        insight:
          "Cerita asal-usul, proses, dan orang di balik brand membantu membangun kepercayaan sebelum audiens siap membeli.",
      },
      {
        topic: `Ritual harian untuk ${shortAudience(ctx)}`,
        momentum: "Sinyal kualitatif — fallback deterministik",
        insight:
          "Konten yang menempatkan produk sebagai bagian dari rutinitas terasa lebih relevan daripada promosi diskon.",
      },
    ],
    contentAngles: [
      {
        title: "Di balik layar",
        rationale: `Tunjukkan proses nyata di balik ${productName}.`,
        hook: `Yang tidak terlihat dari ${productName} ternyata bagian paling penting.`,
      },
      {
        title: "Mitos vs fakta",
        rationale:
          "Koreksi satu anggapan umum di kategori ini dengan nada tenang dan edukatif.",
        hook: "Banyak orang masih salah memahami hal ini.",
      },
      {
        title: "Ritual yang bisa dicoba",
        rationale: `Posisikan ${productName} sebagai bagian dari kebiasaan yang mudah ditiru.`,
        hook: `Cara sederhana menikmati ${productDetail.split(".")[0] ?? productDetail}.`,
      },
    ],
    hashtags: fallbackHashtags(ctx),
    sources: sources.map((source) => ({
      title: source.title || source.url,
      url: source.url,
      provider: source.provider,
    })),
    mode: "FALLBACK",
    fallbackReason: `${fallbackReason} Brief: ${briefPrompt.slice(0, 140)}`,
  });

  return { ...parsed, searchProvider, llm };
}

function buildResearchQuery(ctx: ClientContext, briefPrompt: string): string {
  return `${ctx.client.industry} ${ctx.client.name} tren konten Instagram TikTok Indonesia ${briefPrompt}`.slice(
    0,
    380,
  );
}

export async function runResearcher(
  ctx: ClientContext,
  briefPrompt: string,
): Promise<ResearcherResult> {
  const searchTool = getSearchTool();
  let sources: SearchResult[] = [];
  let searchError: string | undefined;

  if (searchTool) {
    try {
      sources = await searchTool.search(buildResearchQuery(ctx, briefPrompt));
    } catch (error) {
      searchError =
        error instanceof Error ? error.message : "Pencarian gagal tanpa detail";
    }
  }

  const llm = resolveLlm();

  if (llm.runtime) {
    try {
      const { object } = await generateObject({
        model: llm.runtime.model,
        schema: ResearchDraftSchema,
        system: [
          "Kamu adalah Researcher di agensi marketing Indonesia.",
          "Selalu jawab dalam Bahasa Indonesia yang natural.",
          "Gunakan hanya informasi yang masuk akal dari Brand DNA dan hasil pencarian.",
          "Jangan mengarang angka momentum atau statistik. Jika tidak ada data, tulis 'Belum terverifikasi'.",
          "Hashtag harus diawali # dan tanpa spasi.",
        ].join(" "),
        prompt: [
          `Brand: ${ctx.client.name} (${ctx.client.industry})`,
          `Tone: ${ctx.client.toneOfVoice}`,
          `Audiens: ${ctx.client.targetAudience}`,
          `Produk: ${JSON.stringify(ctx.client.products)}`,
          `Winning patterns: ${JSON.stringify(ctx.winningPatterns)}`,
          `Brief kampanye: ${briefPrompt}`,
          `Hasil pencarian: ${JSON.stringify(sources)}`,
          "Hasilkan 3 tren, 3 sudut konten, dan 5–8 hashtag.",
        ].join("\n"),
        abortSignal: llmAbortSignal(),
      });

      return {
        ...ResearchOutputSchema.parse({
          ...object,
          sources: sources.map((source) => ({
            title: source.title || source.url,
            url: source.url,
            provider: source.provider,
          })),
          mode: sources.length > 0 ? "SEARCH" : "LLM",
        }),
        searchProvider: searchTool?.name ?? "none",
        llm: describeLlm(llm.runtime),
      };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Panggilan LLM gagal";
      return deterministicResearch(
        ctx,
        briefPrompt,
        sources,
        `LLM (${describeLlm(llm.runtime)}) gagal: ${message}.`,
        searchTool?.name ?? "none",
        null,
      );
    }
  }

  const reasons = [llm.reason];
  if (searchTool) {
    reasons.push(
      searchError
        ? `Pencarian ${searchTool.name} gagal: ${searchError}`
        : `Pencarian ${searchTool.name} berhasil, tetapi hasil dirangkum deterministik karena LLM tidak tersedia.`,
    );
  } else {
    reasons.push("TAVILY_API_KEY / SERPER_API_KEY kosong");
  }

  return deterministicResearch(
    ctx,
    briefPrompt,
    sources,
    reasons.join(" "),
    searchTool?.name ?? "none",
    null,
  );
}
