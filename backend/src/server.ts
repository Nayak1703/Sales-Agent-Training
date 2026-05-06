import { createApp } from "./app";
import { env } from "./config/env";
import { logger } from "./utils/logger";
import { disconnectPrisma } from "./config/prisma";
import { disconnectRedis } from "./config/redis";
import { ensureCollection } from "./config/qdrant";
import {
  startIngestionWorker,
  stopIngestionWorker,
} from "./modules/ingestion/ingestion.queue";
import { processSource } from "./modules/ingestion/ingestion.service";
import {
  startWhatsAppChatWorker,
  stopWhatsAppChatWorker,
} from "./modules/whatsapp/whatsapp.queue";
import { processWhatsAppChatJob } from "./modules/whatsapp/whatsapp.service";

const app = createApp();

// Idempotent boot tasks. We don't block listen() on these — if Qdrant is
// flaky on first try we still want the rest of the API to come up; the
// retry loop logs and the next request will surface the issue cleanly.
async function bootTasks() {
  try {
    await ensureCollection();
  } catch (err) {
    logger.error({ err }, "ensureCollection failed on boot");
  }

  // Start the BullMQ worker that processes Source ingestion jobs.
  startIngestionWorker(async (job) => {
    await processSource(job.data.sourceId);
  });

  // Start the BullMQ worker that handles inbound WhatsApp messages
  // (RAG reply + Meta Graph send).
  startWhatsAppChatWorker(async (job) => {
    await processWhatsAppChatJob(job.data);
  });
}

const server = app.listen(env.PORT, () => {
  logger.info(
    { port: env.PORT, env: env.NODE_ENV },
    `backend listening on http://localhost:${env.PORT}`,
  );
  void bootTasks();
});

const shutdown = async (signal: string) => {
  logger.info({ signal }, "shutting down");
  server.close(async () => {
    // Drain BullMQ workers before disconnecting Redis so in-flight jobs finish.
    await Promise.allSettled([
      stopIngestionWorker(),
      stopWhatsAppChatWorker(),
    ]);
    await Promise.allSettled([disconnectPrisma(), disconnectRedis()]);
    process.exit(0);
  });
  setTimeout(() => {
    logger.warn("shutdown timeout — forcing exit");
    process.exit(1);
  }, 10_000).unref();
};

process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));

process.on("unhandledRejection", (reason) => {
  logger.error({ reason }, "unhandled rejection");
});
process.on("uncaughtException", (err) => {
  logger.fatal({ err }, "uncaught exception");
  process.exit(1);
});
