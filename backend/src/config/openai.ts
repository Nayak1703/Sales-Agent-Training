import OpenAI from "openai";
import { env } from "./env";
import { AppError } from "../utils/errors";

/**
 * We use the OpenAI SDK pointed at OpenRouter, which is OpenAI-compatible
 * and exposes both chat and embedding models from many providers behind
 * one key. Single key, single bill, same code path.
 *
 * Lazy singleton — we only construct the client when something actually
 * needs it, so the backend still boots cleanly even if OPENROUTER_API_KEY
 * isn't set; admin/users/CRUD endpoints work, and ingestion + LLM-touching
 * endpoints fail with a clean 503 pointing the operator to setup.md.
 */
let _client: OpenAI | null = null;

const OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1";

export function getOpenAI(): OpenAI {
  if (_client) return _client;
  if (!env.OPENROUTER_API_KEY) {
    throw new AppError(
      "MISSING_OPENROUTER_KEY",
      "OPENROUTER_API_KEY is not set in backend/.env. See setup.md §1.",
      503,
    );
  }
  _client = new OpenAI({
    apiKey: env.OPENROUTER_API_KEY,
    baseURL: OPENROUTER_BASE_URL,
    defaultHeaders: {
      // OpenRouter uses these for analytics / leaderboard ranking.
      "HTTP-Referer": "https://github.com/Schbang-Labs/motorola-sales-training",
      "X-Title": "Motorola Sales Training",
    },
  });
  return _client;
}

// Model picks centralised here so we can swap once if needed.
// OpenRouter requires the provider prefix in the model slug.
export const MODELS = {
  embeddings: "openai/text-embedding-3-small", // 1536 dims, $0.02/1M tokens
  chat: "openai/gpt-4o-mini",
} as const;

export const EMBEDDING_DIMS = 1536;
