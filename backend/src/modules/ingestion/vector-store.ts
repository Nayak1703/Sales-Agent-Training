import { v4 as uuidv4 } from "uuid";
import { qdrant, QDRANT_COLLECTION } from "../../config/qdrant";

/**
 * Payload schema for every Qdrant point we write.
 * Kept flat so all useful filters (per-product, per-module, per-source)
 * are available without joining external systems at query time.
 */
export interface ChunkPayload {
  moduleId: string;
  productName: string;
  modelName: string;
  category: string;
  sourceId: string;
  sourceTitle: string;
  chunkIndex: number;
  text: string;
}

export interface UpsertInput {
  moduleId: string;
  productName: string;
  modelName: string;
  category: string;
  sourceId: string;
  sourceTitle: string;
  chunks: { text: string; vector: number[] }[];
}

/**
 * Upsert chunks for a single Source into `motorola_kb`.
 * Returns the Qdrant point UUIDs so the caller can persist them on the
 * Source row — that's how DELETE later finds points to remove (also
 * possible via filter, but ID-based delete is faster).
 */
export async function upsertChunks(input: UpsertInput): Promise<string[]> {
  if (input.chunks.length === 0) return [];

  const points = input.chunks.map((c, idx) => ({
    id: uuidv4(),
    vector: c.vector,
    payload: {
      moduleId: input.moduleId,
      productName: input.productName,
      modelName: input.modelName,
      category: input.category,
      sourceId: input.sourceId,
      sourceTitle: input.sourceTitle,
      chunkIndex: idx,
      text: c.text,
    } satisfies ChunkPayload,
  }));

  await qdrant.upsert(QDRANT_COLLECTION, { points, wait: true });
  return points.map((p) => p.id);
}

/** Remove every point belonging to a Source. Used when admin deletes a source. */
export async function deleteSourceVectors(sourceId: string): Promise<void> {
  await qdrant.delete(QDRANT_COLLECTION, {
    filter: { must: [{ key: "sourceId", match: { value: sourceId } }] },
    wait: true,
  });
}

export interface SearchOptions {
  limit?: number;
  scoreThreshold?: number;
  moduleId?: string;
  productName?: string;
  modelName?: string;
}

export interface SearchHit {
  score: number;
  payload: ChunkPayload;
}

export async function searchSimilar(
  vector: number[],
  opts: SearchOptions = {},
): Promise<SearchHit[]> {
  const must: { key: string; match: { value: string } }[] = [];
  if (opts.moduleId) must.push({ key: "moduleId", match: { value: opts.moduleId } });
  if (opts.productName)
    must.push({ key: "productName", match: { value: opts.productName } });
  if (opts.modelName) must.push({ key: "modelName", match: { value: opts.modelName } });

  const result = await qdrant.search(QDRANT_COLLECTION, {
    vector,
    limit: opts.limit ?? 8,
    with_payload: true,
    score_threshold: opts.scoreThreshold,
    filter: must.length ? { must } : undefined,
  });

  return result.map((r) => ({
    score: r.score,
    payload: r.payload as unknown as ChunkPayload,
  }));
}
