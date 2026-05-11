import "dotenv/config";
import { z } from "zod";

/**
 * Single source of truth for environment variables.
 *
 * Why Zod here: a typo in DATABASE_URL or a missing JWT_SECRET should fail
 * the process at boot with a readable error, not blow up later inside a
 * route handler. We also coerce numeric values so callers can use them
 * directly (e.g. env.PORT is a number, not a string).
 */
const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),

  FRONTEND_ORIGIN: z.string().url().default("http://localhost:3000"),
  COOKIE_DOMAIN: z.string().optional(),

  DATABASE_URL: z.string().min(1),

  JWT_SECRET: z.string().min(16, "JWT_SECRET must be at least 16 characters"),
  JWT_EXPIRES_IN: z.string().default("24h"),

  // We hit OpenRouter (OpenAI-compatible) for both chat and embeddings,
  // so a single key covers everything. Optional so the rest of the API
  // boots fine without it; ingestion + LLM endpoints fail with a clean
  // 503 if not set.
  OPENROUTER_API_KEY: z.string().optional(),

  QDRANT_URL: z.string().url().default("http://localhost:6333"),
  QDRANT_API_KEY: z.string().optional(),
  QDRANT_COLLECTION: z.string().default("motorola_kb"),

  REDIS_URL: z.string().min(1).default("redis://localhost:6379"),

  SENTRY_DSN: z.string().optional(),
  LOG_LEVEL: z
    .enum(["fatal", "error", "warn", "info", "debug", "trace"])
    .default("info"),

  RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(20),
  // 0.40 is permissive — semi-relevant queries get into the LLM where the
  // strict "use only context" prompt still prevents hallucinations. 0.45
  // was too strict for abbreviated product names like "moto edge 70".
  RETRIEVAL_MIN_TOP_SCORE: z.coerce.number().default(0.4),
  RETRIEVAL_MIN_CHUNKS: z.coerce.number().int().positive().default(2),
  RETRIEVAL_CHUNK_THRESHOLD: z.coerce.number().default(0.3),

  TWILIO_ACCOUNT_SID: z.string().optional(),
  TWILIO_AUTH_TOKEN: z.string().optional(),
  TWILIO_VERIFY_SID: z.string().optional(),

  WHATSAPP_PHONE_ID: z.string().optional(),
  WHATSAPP_TOKEN: z.string().optional(),
  WHATSAPP_VERIFY_TOKEN: z.string().default("change-me"),

  S3_BUCKET: z.string().optional(),
  S3_REGION: z.string().optional(),
  AWS_ACCESS_KEY_ID: z.string().optional(),
  AWS_SECRET_ACCESS_KEY: z.string().optional(),
  UPLOAD_DIR: z.string().default("./uploads"),

  ADMIN_SEED_EMAIL: z.string().email().default("admin@motorola.test"),
  ADMIN_SEED_PASSWORD: z.string().min(8).default("ChangeMe!123"),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  // eslint-disable-next-line no-console
  console.error("❌ Invalid environment variables:");
  // eslint-disable-next-line no-console
  console.error(JSON.stringify(parsed.error.flatten().fieldErrors, null, 2));
  process.exit(1);
}

export const env = parsed.data;
export type Env = typeof env;
