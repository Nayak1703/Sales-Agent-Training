import { promises as fs } from "node:fs";
import { basename } from "node:path";
import { prisma } from "../../config/prisma";
import { logger } from "../../utils/logger";
import { extract, type SourceKind } from "./extractor";
import { chunk } from "./chunker";
import { embed } from "./embedder";
import { upsertChunks, deleteSourceVectors } from "./vector-store";
import { ingestionQueue } from "./ingestion.queue";

export async function enqueueIngestion(sourceId: string): Promise<void> {
  await ingestionQueue.add("process-source", { sourceId });
}

/**
 * Worker entry point. Pipeline:
 *   load Source -> mark processing
 *   extract text (cached on Source.rawText for the LLM-gen step)
 *   chunk -> embed -> upsert to Qdrant
 *   mark processed, store Qdrant point IDs for later cleanup
 *
 * On any error we mark the Source `failed` and re-throw so BullMQ can
 * apply its retry policy. After the retry budget, the job lands in the
 * failed list (kept 24h) for manual inspection.
 */
export async function processSource(sourceId: string): Promise<void> {
  const source = await prisma.source.findUnique({
    where: { id: sourceId },
    include: { module: true },
  });
  if (!source) throw new Error(`Source ${sourceId} not found`);

  logger.info(
    { sourceId, kind: source.kind, moduleId: source.moduleId },
    "ingestion start",
  );
  await prisma.source.update({
    where: { id: sourceId },
    data: { status: "processing" },
  });

  try {
    const text = await extractFromSource(source);
    if (!text || text.trim().length < 10) {
      throw new Error("extractor returned empty / too-short text");
    }

    // Cache extracted text on the Source row so the LLM-gen step doesn't
    // need to re-read or re-OCR the file.
    await prisma.source.update({
      where: { id: sourceId },
      data: { rawText: text },
    });

    const chunks = chunk(text);
    if (chunks.length === 0) throw new Error("chunker produced 0 chunks");
    logger.info({ sourceId, chunks: chunks.length }, "chunked");

    const vectors = await embed(chunks);

    const ids = await upsertChunks({
      moduleId: source.moduleId,
      productName: source.module.productName,
      modelName: source.module.modelName,
      category: source.module.category,
      sourceId: source.id,
      sourceTitle: deriveTitle(source),
      chunks: chunks.map((t, i) => ({ text: t, vector: vectors[i] })),
    });

    await prisma.source.update({
      where: { id: sourceId },
      data: { status: "processed", qdrantIds: ids },
    });

    logger.info({ sourceId, points: ids.length }, "ingestion done");
  } catch (err) {
    logger.error({ sourceId, err: (err as Error).message }, "ingestion failed");
    await prisma.source.update({
      where: { id: sourceId },
      data: { status: "failed" },
    });
    throw err; // let BullMQ retry
  }
}

/**
 * Read + extract by Source kind. File-kinds are read from the local
 * upload path (dev). Prod will swap this for an S3 download — same
 * `extract()` callee, different fetch step.
 */
async function extractFromSource(source: {
  kind: string;
  url: string | null;
  rawText: string | null;
}): Promise<string> {
  if (source.kind === "text") return source.rawText ?? "";
  if (source.kind === "link") {
    if (!source.url) throw new Error("link source missing url");
    return extract({ kind: "link", url: source.url });
  }
  if (!source.url) throw new Error(`${source.kind} source missing url`);
  if (source.url.startsWith("http")) {
    throw new Error("remote URLs not supported in MVP — Phase 2");
  }

  // At this point kind is one of the file kinds (text/link were handled above).
  const fileKind = source.kind as Exclude<SourceKind, "text" | "link">;
  const buffer = await fs.readFile(source.url);
  return extract({ kind: fileKind, buffer });
}

function deriveTitle(source: { kind: string; url: string | null }): string {
  if (source.url) return basename(source.url);
  return source.kind;
}

/** Used by the DELETE source endpoint. */
export async function deleteSourceAndVectors(sourceId: string): Promise<void> {
  await deleteSourceVectors(sourceId);
  await prisma.source.delete({ where: { id: sourceId } });
}
