/**
 * BullMQ worker runtime. Started by `npm run worker`; the Next.js app only
 * enqueues jobs, so long LLM/image calls never block a request.
 */
import { Worker } from "bullmq";
import {
  runCampaignPipeline,
  runSlideRevisionJob,
} from "@/lib/ai/pipeline";
import { runDuePublishSweep, runPublishJob } from "@/lib/publisher/runner";
import { runTokenRefreshSweep } from "@/lib/publisher/token-refresh";
import { runAnalyticsSweep } from "./analytics";
import {
  CAMPAIGN_QUEUE,
  PUBLISH_QUEUE,
  SLIDE_REVISION_QUEUE,
  getWorkerConnectionOptions,
  type CampaignGenerationJob,
  type PublishJob,
  type SlideRevisionJob,
} from "./config";

export type WorkerRuntime = {
  close: () => Promise<void>;
};

export function startWorkers(): WorkerRuntime {
  const connection = getWorkerConnectionOptions();

  if (!connection) {
    throw new Error(
      "REDIS_URL belum dikonfigurasi atau tidak valid; worker tidak dapat dimulai.",
    );
  }

  const concurrency = Math.max(
    1,
    Number.parseInt(process.env.WORKER_CONCURRENCY ?? "2", 10) || 2,
  );

  const campaignWorker = new Worker<CampaignGenerationJob>(
    CAMPAIGN_QUEUE,
    async (job) => {
      console.log(
        `[worker:${CAMPAIGN_QUEUE}] start job ${job.id} campaign=${job.data.campaignId}`,
      );
      const result = await runCampaignPipeline({
        ...job.data,
        dispatch: { mode: "bullmq" },
      });
      if (!result.ok) {
        console.warn(
          `[worker:${CAMPAIGN_QUEUE}] campaign ${result.campaignId} selesai dengan status ${result.status}: ${result.error ?? "-"}`,
        );
      }
      return result;
    },
    { connection, concurrency },
  );

  const revisionWorker = new Worker<SlideRevisionJob>(
    SLIDE_REVISION_QUEUE,
    async (job) => {
      console.log(
        `[worker:${SLIDE_REVISION_QUEUE}] start job ${job.id} campaign=${job.data.campaignId} slide=${job.data.slideNumber}`,
      );
      const result = await runSlideRevisionJob({
        ...job.data,
        dispatch: { mode: "bullmq" },
      });
      if (!result.ok) {
        console.warn(
          `[worker:${SLIDE_REVISION_QUEUE}] slide ${result.slideNumber} gagal: ${result.error ?? "-"}`,
        );
      }
      return result;
    },
    { connection, concurrency },
  );

  const publishWorker = new Worker<PublishJob>(
    PUBLISH_QUEUE,
    async (job) => {
      console.log(
        `[worker:${PUBLISH_QUEUE}] start job ${job.id} campaign=${job.data.campaignId}`,
      );
      const result = await runPublishJob(job.data);
      if (!result.ok) {
        console.warn(
          `[worker:${PUBLISH_QUEUE}] campaign ${result.campaignId} gagal publish: ${result.error ?? "-"}`,
        );
      }
      return result;
    },
    { connection, concurrency },
  );

  // Metrics + pattern distilling for PUBLISHED campaigns older than 72 hours.
  // Runs once on boot (catch-up after downtime) and then every 6 hours.
  const sweepAnalytics = () => {
    void runAnalyticsSweep()
      .then((summary) => {
        if (summary.scanned > 0) {
          console.log(
            `[worker:analytics-sweep] scanned=${summary.scanned} extracted=${summary.extracted} duplicates=${summary.duplicates} below=${summary.belowThreshold} failed=${summary.failed} simulated=${summary.simulated}`,
          );
        }
      })
      .catch((error: unknown) => {
        console.error(
          `[worker:analytics-sweep] ${error instanceof Error ? error.message : String(error)}`,
        );
      });
  };

  sweepAnalytics();
  const analyticsInterval = setInterval(sweepAnalytics, 6 * 60 * 60 * 1_000);

  // Social tokens expiring within 7 days are renewed before they lapse. Runs on
  // boot (catch-up) and then every 6 hours, like the analytics sweep.
  const sweepTokens = () => {
    void runTokenRefreshSweep()
      .then((summary) => {
        if (summary.scanned > 0) {
          console.log(
            `[worker:token-refresh] scanned=${summary.scanned} refreshed=${summary.refreshed} skipped=${summary.skipped} failed=${summary.failed}`,
          );
        }
        for (const result of summary.results) {
          if (result.outcome === "ERROR") {
            console.warn(
              `[worker:token-refresh] ${result.platform} @${result.accountName} gagal: ${result.error ?? "-"}`,
            );
          }
        }
      })
      .catch((error: unknown) => {
        console.error(
          `[worker:token-refresh] ${error instanceof Error ? error.message : String(error)}`,
        );
      });
  };

  sweepTokens();
  const tokenInterval = setInterval(sweepTokens, 6 * 60 * 60 * 1_000);

  // Safety net for SCHEDULED campaigns whose delayed job was lost (restart,
  // Redis outage). Runs every 30 seconds in the worker process.
  const sweepInterval = setInterval(() => {
    void runDuePublishSweep().catch((error: unknown) => {
      console.error(
        `[worker:publish-sweep] ${error instanceof Error ? error.message : String(error)}`,
      );
    });
  }, 30_000);

  for (const worker of [campaignWorker, revisionWorker, publishWorker]) {
    worker.on("completed", (job) => {
      console.log(`[worker:${worker.name}] completed job ${job.id}`);
    });
    worker.on("failed", (job, error) => {
      console.error(
        `[worker:${worker.name}] failed job ${job?.id ?? "?"}: ${error.message}`,
      );
    });
    worker.on("error", (error) => {
      console.error(`[worker:${worker.name}] connection error: ${error.message}`);
    });
  }

  return {
    async close() {
      clearInterval(sweepInterval);
      clearInterval(analyticsInterval);
      clearInterval(tokenInterval);
      await Promise.allSettled([
        campaignWorker.close(),
        revisionWorker.close(),
        publishWorker.close(),
      ]);
    },
  };
}
