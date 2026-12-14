import { Queue } from "bullmq";
import {
  CAMPAIGN_QUEUE,
  PUBLISH_QUEUE,
  SLIDE_REVISION_QUEUE,
  getProducerConnectionOptions,
  type CampaignGenerationJob,
  type PublishJob,
  type SlideRevisionJob,
} from "./config";

type QueueRegistry = Map<string, Queue>;

const globalForQueues = globalThis as unknown as {
  __amlQueues?: QueueRegistry;
};

function registry(): QueueRegistry {
  if (!globalForQueues.__amlQueues) {
    globalForQueues.__amlQueues = new Map();
  }
  return globalForQueues.__amlQueues;
}

function getQueue<T>(name: string): Queue<T> | null {
  const existing = registry().get(name);
  if (existing) return existing as Queue<T>;

  const connection = getProducerConnectionOptions();
  if (!connection) return null;

  const queue = new Queue<T>(name, {
    connection,
    defaultJobOptions: {
      attempts: 1,
      removeOnComplete: { age: 86_400, count: 500 },
      removeOnFail: { age: 604_800, count: 1_000 },
    },
  });

  queue.on("error", (error) => {
    console.error(`[queue:${name}] ${error.message}`);
  });

  registry().set(name, queue as Queue);
  return queue;
}

export function getCampaignQueue(): Queue<CampaignGenerationJob> | null {
  return getQueue<CampaignGenerationJob>(CAMPAIGN_QUEUE);
}

export function getSlideRevisionQueue(): Queue<SlideRevisionJob> | null {
  return getQueue<SlideRevisionJob>(SLIDE_REVISION_QUEUE);
}

export function getPublishQueue(): Queue<PublishJob> | null {
  return getQueue<PublishJob>(PUBLISH_QUEUE);
}

export async function closeQueues(): Promise<void> {
  const queues = Array.from(registry().values());
  registry().clear();
  await Promise.allSettled(queues.map((queue) => queue.close()));
}
