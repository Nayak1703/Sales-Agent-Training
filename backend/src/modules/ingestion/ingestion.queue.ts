import { Queue, Worker, type Job } from "bullmq";
import IORedis from "ioredis";
import { env } from "../../config/env";
import { logger } from "../../utils/logger";

const QUEUE_NAME = "ingestion";

// Two separate Redis connections by design:
//   - queueConnection : non-blocking ops (.add, status reads)
//   - workerConnection: BLPOP/BRPOP (Worker requires its own connection
//                       because blocking commands monopolise it)
// Both must have maxRetriesPerRequest=null per BullMQ's contract.
const queueConnection = new IORedis(env.REDIS_URL, {
  maxRetriesPerRequest: null,
});
const workerConnection = new IORedis(env.REDIS_URL, {
  maxRetriesPerRequest: null,
});

export interface IngestionJobData {
  sourceId: string;
}

export const ingestionQueue = new Queue<IngestionJobData>(QUEUE_NAME, {
  connection: queueConnection,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: "exponential", delay: 2000 },
    removeOnComplete: { age: 60 * 60, count: 100 }, // keep last 100 / 1h
    removeOnFail: { age: 24 * 60 * 60 }, // keep failures 24h for debugging
  },
});

let worker: Worker<IngestionJobData> | null = null;

/** Idempotent — call once on boot. Subsequent calls are no-ops. */
export function startIngestionWorker(
  processor: (job: Job<IngestionJobData>) => Promise<void>,
): Worker<IngestionJobData> {
  if (worker) return worker;

  worker = new Worker<IngestionJobData>(QUEUE_NAME, processor, {
    connection: workerConnection,
    concurrency: 2,
  });

  worker.on("completed", (job) => {
    logger.info(
      { jobId: job.id, sourceId: job.data.sourceId },
      "ingestion job completed",
    );
  });
  worker.on("failed", (job, err) => {
    logger.error(
      { jobId: job?.id, sourceId: job?.data.sourceId, err: err?.message },
      "ingestion job failed",
    );
  });
  worker.on("error", (err) => {
    logger.error({ err: err.message }, "ingestion worker error");
  });

  logger.info({ queue: QUEUE_NAME, concurrency: 2 }, "ingestion worker started");
  return worker;
}

export async function stopIngestionWorker(): Promise<void> {
  await worker?.close();
  worker = null;
  await Promise.allSettled([queueConnection.quit(), workerConnection.quit()]);
}
