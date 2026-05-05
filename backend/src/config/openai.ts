import OpenAI from "openai";
import { env } from "./env";
import { AppError } from "../utils/errors";

/**
 * Lazy singleton — we only construct the client when something actually
 * needs it. That way the backend boots cleanly even if OPENAI_API_KEY
 * isn't set yet (so admin can manage users / build module shells offline,
 * and only the ingestion + generate endpoints fail with a clean 503).
 */
let _client: OpenAI | null = null;

export function getOpenAI(): OpenAI {
  if (_client) return _client;
  if (!env.OPENAI_API_KEY) {
    throw new AppError(
      "MISSING_OPENAI_KEY",
      "OPENAI_API_KEY is not set in backend/.env. See setup.md §1 for the steps to add it.",
      503,
    );
  }
  _client = new OpenAI({ apiKey: env.OPENAI_API_KEY });
  return _client;
}

// Model picks centralised here so we can swap once if needed.
export const MODELS = {
  embeddings: "text-embedding-3-small", // 1536 dims, cheapest good-quality
  chat: "gpt-4o-mini",
} as const;

export const EMBEDDING_DIMS = 1536;
