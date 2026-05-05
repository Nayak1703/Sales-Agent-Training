import IORedis from "ioredis";
import { env } from "./env";
import { logger } from "../utils/logger";

/**
 * Single shared Redis client.
 *
 * `maxRetriesPerRequest: null` is BullMQ's required setting; it also lets
 * the rate limiter and idempotency layer survive transient blips without
 * raising. Connection errors are logged but not thrown — callers should
 * decide what to do (e.g. fall back to a refusal for chat).
 */
export const redis = new IORedis(env.REDIS_URL, {
  maxRetriesPerRequest: null,
  enableReadyCheck: true,
  lazyConnect: false,
});

redis.on("error", (err) => {
  logger.error({ err }, "redis error");
});

redis.on("ready", () => {
  logger.info("redis ready");
});

export async function disconnectRedis() {
  try {
    await redis.quit();
  } catch (err) {
    logger.warn({ err }, "redis quit failed");
  }
}
