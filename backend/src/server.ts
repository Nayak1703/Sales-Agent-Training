import { createApp } from "./app";
import { env } from "./config/env";
import { logger } from "./utils/logger";
import { disconnectPrisma } from "./config/prisma";
import { disconnectRedis } from "./config/redis";

const app = createApp();

const server = app.listen(env.PORT, () => {
  logger.info(
    { port: env.PORT, env: env.NODE_ENV },
    `backend listening on http://localhost:${env.PORT}`,
  );
});

const shutdown = async (signal: string) => {
  logger.info({ signal }, "shutting down");
  // Stop accepting new connections, drain existing ones.
  server.close(async () => {
    await Promise.allSettled([disconnectPrisma(), disconnectRedis()]);
    process.exit(0);
  });
  // Hard exit if graceful shutdown stalls.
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
