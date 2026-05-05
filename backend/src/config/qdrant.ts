import { QdrantClient } from "@qdrant/js-client-rest";
import { env } from "./env";
import { logger } from "../utils/logger";
import { EMBEDDING_DIMS } from "./openai";

export const qdrant = new QdrantClient({
  url: env.QDRANT_URL,
  ...(env.QDRANT_API_KEY ? { apiKey: env.QDRANT_API_KEY } : {}),
  checkCompatibility: false,
});

export const QDRANT_COLLECTION = env.QDRANT_COLLECTION;

/**
 * Idempotent — call once on boot. Creates the `motorola_kb` collection
 * if it doesn't exist. Safe to call repeatedly; succeeds either way.
 */
export async function ensureCollection(): Promise<void> {
  try {
    const info = await qdrant.getCollection(QDRANT_COLLECTION);
    const count =
      typeof info.points_count === "number" ? info.points_count : 0;
    logger.info(
      { collection: QDRANT_COLLECTION, points: count },
      "qdrant collection ready",
    );
    return;
  } catch {
    // Falls through to create.
  }

  await qdrant.createCollection(QDRANT_COLLECTION, {
    vectors: { size: EMBEDDING_DIMS, distance: "Cosine" },
  });
  logger.info(
    { collection: QDRANT_COLLECTION, vectorSize: EMBEDDING_DIMS },
    "qdrant collection created",
  );
}
