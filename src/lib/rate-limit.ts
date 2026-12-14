/**
 * Rate limiting for paid AI actions and login brute-force protection.
 *
 * Backend: Redis (ioredis) when `REDIS_URL` is reachable, otherwise an
 * in-memory map for local development. A Redis outage never blocks the app:
 * the limiter degrades to memory for 30 seconds before trying Redis again.
 *
 * Keys are scoped per tenant (`clientId`) or per client IP, and every response
 * that rejects a request carries `Retry-After` so clients can back off.
 */
import Redis from "ioredis";

export type RateLimitRule = {
  limit: number;
  windowSeconds: number;
};

export type RateLimitScope =
  | "client-ai-actions"
  | "login-ip";

export type RateLimitResult = {
  allowed: boolean;
  scope: RateLimitScope;
  identifier: string;
  limit: number;
  remaining: number;
  /** Whole seconds until the current window resets (>= 1). */
  retryAfterSeconds: number;
  resetAt: number;
  backend: "redis" | "memory";
};

const REDIS_RETRY_BACKOFF_MS = 30_000;
const REDIS_OPERATION_TIMEOUT_MS = 800;
const MAX_MEMORY_BUCKETS = 5_000;

/** Atomic INCR + first-hit expiry, so a window can never be extended by racing writes. */
const CONSUME_SCRIPT = `
local count = redis.call("INCR", KEYS[1])
if count == 1 then
  redis.call("PEXPIRE", KEYS[1], ARGV[1])
end
local ttl = redis.call("PTTL", KEYS[1])
return {count, ttl}
`;

function intEnv(name: string, fallback: number, min: number, max: number): number {
  const raw = Number.parseInt(process.env[name] ?? "", 10);
  if (!Number.isFinite(raw)) return fallback;
  return Math.min(max, Math.max(min, raw));
}

/** 20 paid AI actions per client per hour (tunable via env). */
export function clientAiActionRule(): RateLimitRule {
  return {
    limit: intEnv("RATE_LIMIT_CLIENT_ACTIONS", 20, 1, 10_000),
    windowSeconds: intEnv("RATE_LIMIT_CLIENT_WINDOW_MINUTES", 60, 1, 1_440) * 60,
  };
}

/** 10 login attempts per IP per 15 minutes (tunable via env). */
export function loginRule(): RateLimitRule {
  return {
    limit: intEnv("RATE_LIMIT_LOGIN_ATTEMPTS", 10, 1, 10_000),
    windowSeconds: intEnv("RATE_LIMIT_LOGIN_WINDOW_MINUTES", 15, 1, 1_440) * 60,
  };
}

/** First hop of `X-Forwarded-For`, then `X-Real-IP`, then a shared bucket. */
export function requestIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const real = request.headers.get("x-real-ip")?.trim();
  return forwarded || real || "unknown";
}

// ---------------------------------------------------------------------------
// Redis client (lazy, fail-fast, no reconnect storm)
// ---------------------------------------------------------------------------

type RedisState = {
  client: Redis | null;
  unavailableUntil: number;
  lastError: string | null;
};

const globalForRateLimit = globalThis as unknown as {
  __amlRateLimitRedis?: RedisState;
};

function redisState(): RedisState {
  if (!globalForRateLimit.__amlRateLimitRedis) {
    globalForRateLimit.__amlRateLimitRedis = {
      client: null,
      unavailableUntil: 0,
      lastError: null,
    };
  }
  return globalForRateLimit.__amlRateLimitRedis;
}

function redisUrl(): string | null {
  const url = process.env.REDIS_URL?.trim();
  return url ? url : null;
}

function getRedisClient(): Redis | null {
  const url = redisUrl();
  if (!url) return null;

  const state = redisState();
  if (state.client) return state.client;

  const client = new Redis(url, {
    lazyConnect: true,
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
    connectTimeout: 1_500,
    // No background reconnect loop: the limiter retries on the next request.
    retryStrategy: () => null,
  });

  client.on("error", (error: Error) => {
    redisState().lastError = error.message;
  });

  state.client = client;
  return client;
}

async function ensureConnected(client: Redis): Promise<void> {
  if (client.status === "ready") return;
  if (client.status === "wait" || client.status === "end" || client.status === "close") {
    await client.connect();
    return;
  }
  // connecting/reconnecting: wait for a ping to decide instead of reconnecting.
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => {
      setTimeout(() => reject(new Error(`operasi Redis timeout ${ms}ms`)), ms);
    }),
  ]);
}

// ---------------------------------------------------------------------------
// In-memory fallback
// ---------------------------------------------------------------------------

type Bucket = { count: number; resetAt: number };

const globalForMemory = globalThis as unknown as {
  __amlRateLimitBuckets?: Map<string, Bucket>;
};

function buckets(): Map<string, Bucket> {
  if (!globalForMemory.__amlRateLimitBuckets) {
    globalForMemory.__amlRateLimitBuckets = new Map();
  }
  return globalForMemory.__amlRateLimitBuckets;
}

function pruneExpired(now: number): void {
  const store = buckets();
  if (store.size < MAX_MEMORY_BUCKETS) return;

  for (const [key, bucket] of store) {
    if (bucket.resetAt <= now) store.delete(key);
  }
}

function consumeMemory(key: string, rule: RateLimitRule): RateLimitResult {
  const now = Date.now();
  const windowMs = rule.windowSeconds * 1_000;
  const store = buckets();

  pruneExpired(now);

  const existing = store.get(key);
  if (!existing || existing.resetAt <= now) {
    store.set(key, { count: 1, resetAt: now + windowMs });
    return {
      allowed: true,
      scope: "client-ai-actions",
      identifier: "",
      limit: rule.limit,
      remaining: rule.limit - 1,
      retryAfterSeconds: rule.windowSeconds,
      resetAt: now + windowMs,
      backend: "memory",
    };
  }

  existing.count += 1;
  const remaining = Math.max(0, rule.limit - existing.count);
  const retryAfterSeconds = Math.max(
    1,
    Math.ceil((existing.resetAt - now) / 1_000),
  );

  return {
    allowed: existing.count <= rule.limit,
    scope: "client-ai-actions",
    identifier: "",
    limit: rule.limit,
    remaining,
    retryAfterSeconds,
    resetAt: existing.resetAt,
    backend: "memory",
  };
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Counts one action against the scope/identifier bucket and reports whether it
 * is allowed. Redis is used when healthy; otherwise the call silently degrades
 * to the in-memory map so development never depends on Redis.
 */
export async function consumeRateLimit(input: {
  scope: RateLimitScope;
  identifier: string;
  rule: RateLimitRule;
}): Promise<RateLimitResult> {
  const { scope, identifier, rule } = input;
  const key = `aml:rl:${scope}:${identifier}`;
  const windowMs = rule.windowSeconds * 1_000;

  const client = getRedisClient();
  if (client && Date.now() >= redisState().unavailableUntil) {
    try {
      await ensureConnected(client);
      const response = (await withTimeout(
        client.eval(CONSUME_SCRIPT, 1, key, String(windowMs)),
        REDIS_OPERATION_TIMEOUT_MS,
      )) as [number, number];

      const count = Number(response?.[0] ?? 1);
      const ttl = Number(response?.[1] ?? windowMs);
      const retryAfterSeconds = Math.max(1, Math.ceil(Math.max(ttl, 0) / 1_000));

      return {
        allowed: count <= rule.limit,
        scope,
        identifier,
        limit: rule.limit,
        remaining: Math.max(0, rule.limit - count),
        retryAfterSeconds,
        resetAt: Date.now() + retryAfterSeconds * 1_000,
        backend: "redis",
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      redisState().unavailableUntil = Date.now() + REDIS_RETRY_BACKOFF_MS;
      redisState().lastError = message;
      console.warn(
        `[rate-limit] Redis tidak tersedia, memakai memori proses: ${message}`,
      );
    }
  }

  const result = consumeMemory(key, rule);
  return { ...result, scope, identifier };
}

/** `429` with `Retry-After`; no infrastructure detail is exposed. */
export function rateLimitResponse(
  result: RateLimitResult,
  message = "Terlalu banyak permintaan. Coba lagi nanti.",
): Response {
  return Response.json(
    {
      error: {
        message,
        limit: result.limit,
        retryAfterSeconds: result.retryAfterSeconds,
        resetAt: new Date(result.resetAt).toISOString(),
      },
    },
    {
      status: 429,
      headers: {
        "Retry-After": String(result.retryAfterSeconds),
        "X-RateLimit-Limit": String(result.limit),
        "X-RateLimit-Remaining": "0",
        "Cache-Control": "no-store",
      },
    },
  );
}

/**
 * Health probe for `GET /api/health`. Never returns the connection string or
 * credentials — only a status and a static reason.
 */
export async function checkRedisStatus(): Promise<{
  status: "connected" | "fallback";
  latencyMs: number;
  reason?: string;
}> {
  const client = getRedisClient();
  if (!client) {
    return {
      status: "fallback",
      latencyMs: 0,
      reason: "REDIS_URL belum dikonfigurasi; rate limit memakai memori proses",
    };
  }

  const started = Date.now();
  try {
    await ensureConnected(client);
    await withTimeout(client.ping(), REDIS_OPERATION_TIMEOUT_MS);
    redisState().unavailableUntil = 0;
    return { status: "connected", latencyMs: Date.now() - started };
  } catch {
    redisState().unavailableUntil = Date.now() + REDIS_RETRY_BACKOFF_MS;
    return {
      status: "fallback",
      latencyMs: Date.now() - started,
      reason: "Redis tidak merespons; rate limit memakai memori proses",
    };
  }
}

/** Test helper: clears the in-memory buckets and Redis backoff timer. */
export function resetRateLimitState(): void {
  buckets().clear();
  const state = redisState();
  state.unavailableUntil = 0;
  state.lastError = null;
}
