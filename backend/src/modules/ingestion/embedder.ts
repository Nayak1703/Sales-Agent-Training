import { createHash } from "node:crypto";
import { getOpenAI, MODELS } from "../../config/openai";
import { redis } from "../../config/redis";
import { logger } from "../../utils/logger";

const CACHE_PREFIX = "emb:";
const CACHE_TTL_SECONDS = 24 * 60 * 60; // 24h
const BATCH_SIZE = 96; // OpenAI's per-call batch ceiling

function cacheKey(text: string): string {
  return CACHE_PREFIX + createHash("sha256").update(text).digest("hex");
}

/**
 * Embed an array of texts. Returns vectors aligned to input order.
 *
 * - Reads cache first via MGET; identical chunks across re-uploads are free.
 * - Cache misses are batched + sent to OpenAI in groups of 96.
 * - Cached results carry a 24h TTL so identical text keeps short-circuiting.
 * - Retries on 429/5xx/timeouts with exponential backoff (300ms → 900ms → 2.7s).
 */
export async function embed(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];

  const keys = texts.map(cacheKey);
  const cached = await redis.mget(keys);
  const result: (number[] | null)[] = cached.map((v) =>
    v ? (JSON.parse(v) as number[]) : null,
  );

  const missing: { index: number; text: string }[] = [];
  for (let i = 0; i < texts.length; i++) {
    if (result[i] === null) missing.push({ index: i, text: texts[i] });
  }

  if (missing.length === 0) {
    logger.debug({ count: texts.length, cacheHits: texts.length }, "embed: full cache hit");
    return result as number[][];
  }

  logger.info(
    { total: texts.length, hits: texts.length - missing.length, misses: missing.length },
    "embed: cache stats",
  );

  const client = getOpenAI();
  for (let i = 0; i < missing.length; i += BATCH_SIZE) {
    const batch = missing.slice(i, i + BATCH_SIZE);
    const vectors = await callWithRetry(client, batch.map((m) => m.text));

    const pipeline = redis.pipeline();
    for (let j = 0; j < batch.length; j++) {
      const m = batch[j];
      const vec = vectors[j];
      result[m.index] = vec;
      pipeline.set(cacheKey(m.text), JSON.stringify(vec), "EX", CACHE_TTL_SECONDS);
    }
    await pipeline.exec();
  }

  return result as number[][];
}

async function callWithRetry(
  client: ReturnType<typeof getOpenAI>,
  inputs: string[],
  attempt = 1,
): Promise<number[][]> {
  try {
    const res = await client.embeddings.create({
      model: MODELS.embeddings,
      input: inputs,
    });
    return res.data.map((d) => d.embedding);
  } catch (err) {
    const e = err as { status?: number; code?: string };
    const retryable =
      e.status === 429 ||
      (typeof e.status === "number" && e.status >= 500) ||
      e.code === "ETIMEDOUT" ||
      e.code === "ECONNRESET";
    if (!retryable || attempt >= 3) throw err;

    const delay = Math.pow(3, attempt - 1) * 300; // 300, 900, 2700
    logger.warn({ attempt, delay, status: e.status, code: e.code }, "embed retry");
    await new Promise((r) => setTimeout(r, delay));
    return callWithRetry(client, inputs, attempt + 1);
  }
}
