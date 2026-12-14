/**
 * LLM provider selection for Vercel AI SDK.
 *
 * The pipeline never hard-fails when no key is configured: callers receive
 * `runtime: null` plus a human-readable reason and switch to a deterministic
 * fallback that is explicitly marked in `Campaign.agentLogs`.
 */
import type { LanguageModel } from "ai";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";

export type LlmProvider = "openai" | "anthropic" | "google";

export type LlmRuntime = {
  provider: LlmProvider;
  modelId: string;
  model: LanguageModel;
};

export type LlmResolution =
  | { runtime: LlmRuntime; reason?: undefined }
  | { runtime: null; reason: string };

const DEFAULT_MODELS: Record<LlmProvider, string> = {
  openai: "gpt-4.1-mini",
  anthropic: "claude-sonnet-4-5",
  google: "gemini-2.5-flash",
};

function configuredProvider(): { provider: LlmProvider; apiKey: string } | null {
  const forced = process.env.LLM_PROVIDER?.trim().toLowerCase();

  const candidates: Array<{
    provider: LlmProvider;
    apiKey: string | undefined;
  }> = [
    { provider: "openai", apiKey: process.env.OPENAI_API_KEY },
    { provider: "anthropic", apiKey: process.env.ANTHROPIC_API_KEY },
    {
      provider: "google",
      apiKey: process.env.GOOGLE_GENERATIVE_AI_API_KEY,
    },
  ];

  if (forced) {
    const match = candidates.find((candidate) => candidate.provider === forced);
    if (match?.apiKey?.trim()) {
      return { provider: match.provider, apiKey: match.apiKey.trim() };
    }
    return null;
  }

  const first = candidates.find((candidate) => candidate.apiKey?.trim());
  return first?.apiKey?.trim()
    ? { provider: first.provider, apiKey: first.apiKey.trim() }
    : null;
}

export function resolveLlm(): LlmResolution {
  const configured = configuredProvider();

  if (!configured) {
    const forced = process.env.LLM_PROVIDER?.trim();
    return {
      runtime: null,
      reason: forced
        ? `LLM_PROVIDER=${forced} tetapi API key provider tersebut kosong`
        : "OPENAI_API_KEY / ANTHROPIC_API_KEY / GOOGLE_GENERATIVE_AI_API_KEY semuanya kosong",
    };
  }

  const modelId =
    process.env.LLM_MODEL?.trim() || DEFAULT_MODELS[configured.provider];

  switch (configured.provider) {
    case "openai":
      return {
        runtime: {
          provider: "openai",
          modelId,
          model: createOpenAI({ apiKey: configured.apiKey })(modelId),
        },
      };
    case "anthropic":
      return {
        runtime: {
          provider: "anthropic",
          modelId,
          model: createAnthropic({ apiKey: configured.apiKey })(modelId),
        },
      };
    case "google":
      return {
        runtime: {
          provider: "google",
          modelId,
          model: createGoogleGenerativeAI({ apiKey: configured.apiKey })(modelId),
        },
      };
  }
}

/** Shared so every agent gets the same request budget. */
export function llmAbortSignal(): AbortSignal {
  return AbortSignal.timeout(60_000);
}

export function describeLlm(runtime: LlmRuntime): string {
  return `${runtime.provider}:${runtime.modelId}`;
}
