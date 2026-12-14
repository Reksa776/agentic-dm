/**
 * Queue dispatcher with an explicit in-process fallback for local development.
 *
 * Returning `mode` lets the API tell the caller whether the job went to Redis or
 * is running inside the Next.js process. Both paths write the mode to
 * `Campaign.agentLogs`.
 */
import { agentLog, appendAgentLogs } from "@/lib/ai/agent-log";
import {
  runCampaignPipeline,
  runSlideRevisionJob,
  type DispatchInfo,
  type SlideRevisionJobResult,
} from "@/lib/ai/pipeline";
import { runPublishJob } from "@/lib/publisher/runner";
import {
  CAMPAIGN_QUEUE,
  PUBLISH_QUEUE,
  SLIDE_REVISION_QUEUE,
  hasRedisUrl,
  type CampaignGenerationJob,
  type PublishJob,
  type SlideRevisionJob,
} from "./config";
import {
  getCampaignQueue,
  getPublishQueue,
  getSlideRevisionQueue,
} from "./queues";

export type DispatchResult = DispatchInfo & {
  jobId?: string;
};

function fallbackReason(): string {
  return hasRedisUrl()
    ? "REDIS_URL tidak valid atau Redis tidak dapat dijangkau"
    : "REDIS_URL belum dikonfigurasi";
}

function logInBackground(label: string, promise: Promise<unknown>): void {
  void promise.catch((error: unknown) => {
    console.error(
      `[${label}] ${error instanceof Error ? error.message : String(error)}`,
    );
  });
}

/** Do not let a half-open Redis connection stall an API request. */
function withTimeout<T>(promise: Promise<T>, ms = 3_000): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => {
      setTimeout(
        () => reject(new Error(`Redis tidak merespons dalam ${ms}ms`)),
        ms,
      );
    }),
  ]);
}

async function recordDispatch(
  campaignId: string,
  clientId: string,
  entry: ReturnType<typeof agentLog>,
): Promise<void> {
  try {
    await appendAgentLogs(campaignId, clientId, [entry]);
  } catch (error) {
    console.error(
      `[queue:log] ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

export async function dispatchCampaignGeneration(
  data: CampaignGenerationJob,
): Promise<DispatchResult> {
  const queue = getCampaignQueue();

  if (queue) {
    try {
      const job = await withTimeout(
        queue.add(CAMPAIGN_QUEUE, data, {
          // BullMQ custom ids must not contain ":".
          jobId: `${data.campaignId}-generate`,
        }),
      );

      await recordDispatch(
        data.campaignId,
        data.clientId,
        agentLog(
          "QUEUE",
          "INFO",
          `Campaign dijadwalkan ke BullMQ (job ${job.id}). Menunggu worker.`,
          { queue: CAMPAIGN_QUEUE, jobId: job.id },
        ),
      );

      return { mode: "bullmq", jobId: String(job.id) };
    } catch (error) {
      const reason = `BullMQ gagal (${error instanceof Error ? error.message : "unknown"}). ${fallbackReason()}.`;
      console.warn(`[queue:campaign] fallback in-process: ${reason}`);
      await recordDispatch(
        data.campaignId,
        data.clientId,
        agentLog("QUEUE", "WARN", `Fallback in-process: ${reason}`),
      );
      logInBackground("pipeline:campaign", runCampaignPipeline({ ...data, dispatch: { mode: "in-process", reason } }));
      return { mode: "in-process", reason };
    }
  }

  const reason = fallbackReason();
  console.warn(`[queue:campaign] fallback in-process: ${reason}`);
  await recordDispatch(
    data.campaignId,
    data.clientId,
    agentLog(
      "QUEUE",
      "WARN",
      `Mode fallback: Redis tidak aktif. Campaign dijalankan in-process (${reason}).`,
    ),
  );
  logInBackground(
    "pipeline:campaign",
    runCampaignPipeline({ ...data, dispatch: { mode: "in-process", reason } }),
  );

  return { mode: "in-process", reason };
}

export async function dispatchSlideRevision(
  data: SlideRevisionJob,
): Promise<DispatchResult> {
  const queue = getSlideRevisionQueue();

  if (queue) {
    try {
      // No fixed jobId here: the same slide must be revisable more than once.
      const job = await withTimeout(queue.add(SLIDE_REVISION_QUEUE, data));

      await recordDispatch(
        data.campaignId,
        data.clientId,
        agentLog(
          "QUEUE",
          "INFO",
          `Revisi slide ${data.slideNumber} dijadwalkan ke BullMQ (job ${job.id}).`,
          { queue: SLIDE_REVISION_QUEUE, jobId: job.id },
        ),
      );

      return { mode: "bullmq", jobId: String(job.id) };
    } catch (error) {
      const reason = `BullMQ gagal (${error instanceof Error ? error.message : "unknown"}). ${fallbackReason()}.`;
      console.warn(`[queue:slide-revision] fallback in-process: ${reason}`);
      await recordDispatch(
        data.campaignId,
        data.clientId,
        agentLog("QUEUE", "WARN", `Fallback in-process: ${reason}`),
      );
      logInBackground(
        "pipeline:slide-revision",
        runSlideRevisionJob({ ...data, dispatch: { mode: "in-process", reason } }),
      );
      return { mode: "in-process", reason };
    }
  }

  const reason = fallbackReason();
  console.warn(`[queue:slide-revision] fallback in-process: ${reason}`);
  await recordDispatch(
    data.campaignId,
    data.clientId,
    agentLog(
      "QUEUE",
      "WARN",
      `Mode fallback: Redis tidak aktif. Revisi slide ${data.slideNumber} dijalankan in-process (${reason}).`,
    ),
  );
  logInBackground(
    "pipeline:slide-revision",
    runSlideRevisionJob({ ...data, dispatch: { mode: "in-process", reason } }),
  );

  return { mode: "in-process", reason };
}

// ---------------------------------------------------------------------------
// Publish dispatch (delayed BullMQ job, or in-process due-date runner)
// ---------------------------------------------------------------------------

const MAX_TIMER_DELAY = 2_147_000_000;

type LocalPublishTimers = Map<string, ReturnType<typeof setTimeout>>;

const globalForPublishTimers = globalThis as unknown as {
  __amlPublishTimers?: LocalPublishTimers;
};

function localPublishTimers(): LocalPublishTimers {
  if (!globalForPublishTimers.__amlPublishTimers) {
    globalForPublishTimers.__amlPublishTimers = new Map();
  }
  return globalForPublishTimers.__amlPublishTimers;
}

/**
 * Without Redis there is no durable delayed queue, so the fallback keeps a
 * timer per campaign. `runDuePublishSweep` (called by the worker) is the
 * durable safety net when a process restarts.
 */
function scheduleLocalPublish(
  campaignId: string,
  clientId: string,
  dueAt: number,
): void {
  const key = `${clientId}:${campaignId}`;
  const timers = localPublishTimers();

  const existing = timers.get(key);
  if (existing) clearTimeout(existing);

  const arm = () => {
    const remaining = dueAt - Date.now();
    if (remaining > MAX_TIMER_DELAY) {
      timers.set(key, setTimeout(arm, MAX_TIMER_DELAY));
      return;
    }

    timers.set(
      key,
      setTimeout(() => {
        timers.delete(key);
        logInBackground("publish:scheduled", runPublishJob({ campaignId, clientId }));
      }, Math.max(0, remaining) + 250),
    );
  };

  arm();
}

export async function dispatchPublish(input: {
  campaignId: string;
  clientId: string;
  delayMs?: number;
}): Promise<DispatchResult> {
  const { campaignId, clientId } = input;
  const delayMs = Math.max(0, input.delayMs ?? 0);
  const dueAt = Date.now() + delayMs;
  const queue = getPublishQueue();

  if (queue) {
    try {
      const job = await withTimeout(
        queue.add(
          PUBLISH_QUEUE,
          { campaignId, clientId } satisfies PublishJob,
          {
            delay: delayMs,
            jobId: `${campaignId}-publish-${Math.floor(dueAt / 1_000)}`,
          },
        ),
      );

      await recordDispatch(
        campaignId,
        clientId,
        agentLog(
          "QUEUE",
          "INFO",
          delayMs > 0
            ? `Publish dijadwalkan ke BullMQ (job ${job.id}) untuk ${new Date(dueAt).toISOString()}.`
            : `Publish diantrekan ke BullMQ (job ${job.id}).`,
          { queue: PUBLISH_QUEUE, jobId: job.id, delayMs },
        ),
      );

      return { mode: "bullmq", jobId: String(job.id) };
    } catch (error) {
      const reason = `BullMQ gagal (${error instanceof Error ? error.message : "unknown"}). ${fallbackReason()}.`;
      console.warn(`[queue:publish] fallback in-process: ${reason}`);

      if (delayMs > 0) {
        scheduleLocalPublish(campaignId, clientId, dueAt);
      } else {
        logInBackground(
          "publish:immediate",
          runPublishJob({ campaignId, clientId }),
        );
      }

      await recordDispatch(
        campaignId,
        clientId,
        agentLog("QUEUE", "WARN", `Fallback publish in-process: ${reason}`),
      );

      return { mode: "in-process", reason };
    }
  }

  const reason = fallbackReason();
  console.warn(`[queue:publish] fallback in-process: ${reason}`);

  if (delayMs > 0) {
    scheduleLocalPublish(campaignId, clientId, dueAt);
    await recordDispatch(
      campaignId,
      clientId,
      agentLog(
        "QUEUE",
        "WARN",
        `Publish dijadwalkan in-process untuk ${new Date(dueAt).toISOString()} (${reason}). Runner jatuh tempo aktif.`,
        { mode: "in-process", delayMs },
      ),
    );
    return { mode: "in-process", reason };
  }

  await recordDispatch(
    campaignId,
    clientId,
    agentLog("QUEUE", "INFO", `Publish dijalankan in-process (${reason}).`),
  );
  logInBackground("publish:immediate", runPublishJob({ campaignId, clientId }));

  return { mode: "in-process", reason };
}

/** Kept for tests/tools that want the worker result type. */
export type { SlideRevisionJobResult };
