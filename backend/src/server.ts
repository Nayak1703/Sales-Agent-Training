import { createApp } from "./app";
import { env } from "./config/env";
import { logger } from "./utils/logger";
import { disconnectPrisma } from "./config/prisma";
import { disconnectRedis } from "./config/redis";
import { ensureCollection } from "./config/qdrant";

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
