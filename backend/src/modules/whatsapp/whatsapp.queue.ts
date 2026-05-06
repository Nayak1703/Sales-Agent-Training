import { Queue, Worker, type Job } from "bullmq";
import IORedis from "ioredis";
import { env } from "../../config/env";
import { logger } from "../../utils/logger";

const QUEUE_NAME = "whatsapp-chat";

// Two dedicated Redis connections — same pattern as the ingestion queue.
// BullMQ requires the worker connection to permit blocking commands
// (maxRetriesPerRequest=null), so it can't share with the queue producer.
const queueConnection = new IORedis(env.REDIS_URL, {
  maxRetriesPerRequest: null,
});
const workerConnection = new IORedis(env.REDIS_URL, {
  maxRetriesPerRequest: null,
});

export interface WhatsAppChatJob {
  /** wamid for log correlation; idempotency is enforced before enqueue. */
  messageId: string;
  /** E.164, e.g. +919876543210 */
  phone: string;
  /** Resolved User.id for the agent (always present — webhook 403's
   *  unregistered phones before enqueueing). */
  userId: string;
  /** The raw incoming text from the agent. */
  text: string;
}

export const whatsappChatQueue = new Queue<WhatsAppChatJob>(QUEUE_NAME, {
  connection: queueConnection,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: "exponential", delay: 2000 },
    removeOnComplete: { age: 60 * 60, count: 100 },
    removeOnFail: { age: 24 * 60 * 60 },
  },
});

let worker: Worker<WhatsAppChatJob> | null = null;

export function startWhatsAppChatWorker(
  processor: (job: Job<WhatsAppChatJob>) => Promise<void>,
): Worker<WhatsAppChatJob> {
  if (worker) return worker;

  worker = new Worker<WhatsAppChatJob>(QUEUE_NAME, processor, {
    connection: workerConnection,
    concurrency: 4,
  });

  worker.on("completed", (job) => {
    logger.info(
      { jobId: job.id, messageId: job.data.messageId },
      "WhatsApp chat job completed",
    );
  });
  worker.on("failed", (job, err) => {
    logger.error(
      {
        jobId: job?.id,
        messageId: job?.data.messageId,
        err: err?.message,
      },
      "WhatsApp chat job failed",
    );
  });
  worker.on("error", (err) => {
    logger.error({ err: err.message }, "WhatsApp worker error");
  });

  logger.info({ queue: QUEUE_NAME, concurrency: 4 }, "WhatsApp worker started");
  return worker;
}

export async function stopWhatsAppChatWorker(): Promise<void> {
  await worker?.close();
  worker = null;
  await Promise.allSettled([queueConnection.quit(), workerConnection.quit()]);
}
