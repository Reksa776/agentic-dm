import type { ConnectionOptions } from "bullmq";

export const CAMPAIGN_QUEUE = "campaign-generation";
export const SLIDE_REVISION_QUEUE = "slide-revision";
export const PUBLISH_QUEUE = "campaign-publish";

export type CampaignGenerationJob = {
  campaignId: string;
  clientId: string;
};

export type SlideRevisionJob = {
  campaignId: string;
  clientId: string;
  slideNumber: number;
  instruction: string;
};

export type PublishJob = {
  campaignId: string;
  clientId: string;
};

function parseRedisUrl(url: string): ConnectionOptions | null {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "redis:" && parsed.protocol !== "rediss:") {
      return null;
    }

    const dbSegment = parsed.pathname.replace(/^\//, "");
    const db = dbSegment ? Number(dbSegment) : 0;

    return {
      host: parsed.hostname,
      port: Number(parsed.port || 6379),
      username: parsed.username ? decodeURIComponent(parsed.username) : undefined,
      password: parsed.password ? decodeURIComponent(parsed.password) : undefined,
      db: Number.isInteger(db) ? db : 0,
      ...(parsed.protocol === "rediss:" ? { tls: {} } : {}),
    };
  } catch {
    return null;
  }
}

/** Producer connection: fail fast so the API can fall back in-process. */
export function getProducerConnectionOptions(): ConnectionOptions | null {
  const url = process.env.REDIS_URL?.trim();
  if (!url) return null;

  const parsed = parseRedisUrl(url);
  if (!parsed) return null;

  return {
    ...parsed,
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
    connectTimeout: 2_000,
    retryStrategy: (times: number) => (times > 3 ? null : Math.min(times * 250, 1_000)),
  };
}

/** Worker connection: keep reconnecting for the lifetime of the process. */
export function getWorkerConnectionOptions(): ConnectionOptions | null {
  const url = process.env.REDIS_URL?.trim();
  if (!url) return null;

  const parsed = parseRedisUrl(url);
  if (!parsed) return null;

  return {
    ...parsed,
    maxRetriesPerRequest: null,
    retryStrategy: (times: number) => Math.min(times * 500, 5_000),
  };
}

export function hasRedisUrl(): boolean {
  return Boolean(process.env.REDIS_URL?.trim());
}
