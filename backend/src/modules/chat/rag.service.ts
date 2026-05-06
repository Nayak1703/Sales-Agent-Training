import { prisma } from "../../config/prisma";
import { env } from "../../config/env";
import { getOpenAI, MODELS } from "../../config/openai";
import { logger } from "../../utils/logger";
import { embed } from "../ingestion/embedder";
import { searchSimilar, type SearchHit } from "../ingestion/vector-store";
import { classify } from "./classifier";
import { REFUSALS, SMALLTALK, type Language } from "./refusals";

export type ChatChannel = "web" | "whatsapp";

export interface ChatInput {
  message: string;
  userId?: string | null;
  channel: ChatChannel;
  /** Optional override — admin debug page can pin retrieval to a specific product. */
  productHintOverride?: string;
}

export interface ChatResult {
  reply: string;
  intent: string;
  language: Language;
  refused: boolean;
  retrievalMax: number | null;
  latencyMs: number;
  contextSources: string[];
}

/* ---------- Prompts (per intent) ---------- */

const PRODUCT_INFO_SYSTEM = `You are an assistant for Motorola sales-floor agents. The agent is asking a factual question about a product.

Use ONLY the context chunks provided. Do NOT add facts not in the context.
If the context doesn't actually answer the question, output the refusal template EXACTLY (your caller will provide it).

Style:
- 1-3 short sentences, OR up to 4 short bullet points if listing specs / features.
- Plain customer-friendly language. No jargon-only answers.
- No prefatory filler ("Sure!", "Great question!", "Based on the context"). Get to the answer.

Reply in the SAME language and script the agent used (English / Hinglish / Devanagari Hindi).`;

const OBJECTION_HANDLING_SYSTEM = `You are a senior Motorola sales coach helping an agent on the floor.
The agent will describe a customer pushback or sales scenario. Give 2-3 short, ready-to-speak lines the
agent can say to the customer right now.

Use ONLY facts from the context as your ammunition. Do NOT invent specs, prices, or features.
If the context doesn't cover the situation, output the refusal template EXACTLY.

Style:
- 2-3 short spoken sentences (no bullet points).
- Same language and script the agent used.
- The agent will read these out loud to the customer — make them sound natural.
- Acknowledge the customer's concern briefly, then redirect with a fact-backed reply.`;

/* ---------- Conversation memory ---------- */

const HISTORY_TURNS = 6;

async function loadHistory(userId: string) {
  const rows = await prisma.chatMessage.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: HISTORY_TURNS * 2, // user + assistant per "turn"
  });
  // Restore chronological order for the prompt.
  rows.reverse();
  return rows.map((r) => ({
    role: r.role as "user" | "assistant",
    content: r.text,
  }));
}

/* ---------- Main pipeline ---------- */

/**
 * The full Section 4.5 pipeline:
 *
 *   1) load history (if userId)
 *   2) detect language + intent + standalone query (one LLM call)
 *   3) smalltalk -> short canned reply, no retrieval, no LLM
 *      unknown   -> canned refusal, no retrieval, no LLM
 *   4) embed standalone query, search Qdrant
 *   5) confidence gate -> refuse if scores too low (skips LLM, saves $)
 *   6) call intent-specific LLM prompt with the retrieved context
 *   7) persist user + assistant turns in ChatMessage with all the
 *      observability fields populated (intent, lang, retrievalMax, refused,
 *      latencyMs, tokensIn/Out)
 *
 * Errors at any step fall back to a refusal so the caller is never stuck
 * with a 5xx — the bot's job is to always say SOMETHING.
 */
export async function chat(input: ChatInput): Promise<ChatResult> {
  const t0 = Date.now();
  const userId = input.userId ?? null;

  // 1. History
  const history = userId ? await loadHistory(userId) : [];

  // 2. Classify
  let cls;
  try {
    cls = await classify(input.message, history);
  } catch (err) {
    logger.error({ err: (err as Error).message }, "classify failed — soft refuse");
    return finalize({
      input,
      userId,
      t0,
      reply: REFUSALS.en,
      intent: "unknown",
      language: "en",
      refused: true,
      retrievalMax: null,
      contextSources: [],
    });
  }

  // 3. Cheap branches
  if (cls.intent === "smalltalk") {
    const reply = SMALLTALK[cls.language];
    return finalize({
      input,
      userId,
      t0,
      reply,
      intent: "smalltalk",
      language: cls.language,
      refused: false,
      retrievalMax: null,
      contextSources: [],
    });
  }
  if (cls.intent === "unknown") {
    const reply = REFUSALS[cls.language];
    return finalize({
      input,
      userId,
      t0,
      reply,
      intent: "unknown",
      language: cls.language,
      refused: true,
      retrievalMax: null,
      contextSources: [],
    });
  }

  // 4. Retrieve
  let hits: SearchHit[] = [];
  let retrievalMax: number | null = null;
  try {
    const [vec] = await embed([cls.standaloneQuery]);
    hits = await searchSimilar(vec, {
      limit: 8,
      productName:
        input.productHintOverride ?? cls.productHint ?? undefined,
    });
    retrievalMax = hits[0]?.score ?? 0;
  } catch (err) {
    logger.error({ err: (err as Error).message }, "retrieval failed — soft refuse");
    return finalize({
      input,
      userId,
      t0,
      reply: REFUSALS[cls.language],
      intent: cls.intent,
      language: cls.language,
      refused: true,
      retrievalMax: null,
      contextSources: [],
    });
  }

  // 5. Confidence gate
  const aboveThreshold = hits.filter(
    (h) => h.score >= env.RETRIEVAL_CHUNK_THRESHOLD,
  ).length;
  const passes =
    (retrievalMax ?? 0) >= env.RETRIEVAL_MIN_TOP_SCORE &&
    aboveThreshold >= env.RETRIEVAL_MIN_CHUNKS;

  if (!passes) {
    logger.info(
      {
        intent: cls.intent,
        topScore: retrievalMax,
        aboveThreshold,
        minTopScore: env.RETRIEVAL_MIN_TOP_SCORE,
        minChunks: env.RETRIEVAL_MIN_CHUNKS,
      },
      "confidence gate failed — refusing",
    );
    return finalize({
      input,
      userId,
      t0,
      reply: REFUSALS[cls.language],
      intent: cls.intent,
      language: cls.language,
      refused: true,
      retrievalMax,
      contextSources: hits.map((h) => h.payload.sourceTitle),
    });
  }

  // 6. Build context + call LLM
  const contextBlock = hits
    .map(
      (h, i) =>
        `[chunk-${i + 1} | source: ${h.payload.sourceTitle}]\n${h.payload.text}`,
    )
    .join("\n\n---\n\n");

  const systemPrompt =
    cls.intent === "objection_handling"
      ? OBJECTION_HANDLING_SYSTEM
      : PRODUCT_INFO_SYSTEM;

  const langInstruction =
    cls.language === "en"
      ? "Reply in English."
      : cls.language === "hinglish"
        ? "Reply in Hinglish (Hindi in Latin script — match the agent's vocabulary)."
        : "Reply in Devanagari Hindi (देवनागरी)।";

  const fullSystem = `${systemPrompt}

${langInstruction}

REFUSAL TEMPLATE (use VERBATIM if the context can't actually answer the question):
"${REFUSALS[cls.language]}"

Context from the knowledge base:
${contextBlock}`;

  let reply: string;
  let tokensIn: number | null = null;
  let tokensOut: number | null = null;
  try {
    const client = getOpenAI();
    const completion = await client.chat.completions.create({
      model: MODELS.chat,
      temperature: 0.3,
      max_tokens: 400,
      messages: [
        { role: "system", content: fullSystem },
        ...history.slice(-4).map((h) => ({
          role: h.role,
          content: h.content,
        })),
        { role: "user", content: input.message },
      ],
    });
    reply =
      completion.choices[0]?.message?.content?.trim() ?? REFUSALS[cls.language];
    tokensIn = completion.usage?.prompt_tokens ?? null;
    tokensOut = completion.usage?.completion_tokens ?? null;
  } catch (err) {
    logger.error({ err: (err as Error).message }, "LLM reply failed — soft refuse");
    reply = REFUSALS[cls.language];
    return finalize({
      input,
      userId,
      t0,
      reply,
      intent: cls.intent,
      language: cls.language,
      refused: true,
      retrievalMax,
      contextSources: hits.map((h) => h.payload.sourceTitle),
    });
  }

  const refused = reply.trim() === REFUSALS[cls.language].trim();

  return finalize({
    input,
    userId,
    t0,
    reply,
    intent: cls.intent,
    language: cls.language,
    refused,
    retrievalMax,
    contextSources: hits.map((h) => h.payload.sourceTitle),
    tokensIn,
    tokensOut,
  });
}

/* ---------- Helpers ---------- */

interface FinalizeOpts {
  input: ChatInput;
  userId: string | null;
  t0: number;
  reply: string;
  intent: string;
  language: Language;
  refused: boolean;
  retrievalMax: number | null;
  contextSources: string[];
  tokensIn?: number | null;
  tokensOut?: number | null;
}

async function finalize(o: FinalizeOpts): Promise<ChatResult> {
  const latencyMs = Date.now() - o.t0;

  // Persist user + assistant turns. Best-effort — a DB hiccup shouldn't
  // poison the reply we already computed.
  try {
    await prisma.chatMessage.create({
      data: {
        userId: o.userId,
        channel: o.input.channel,
        role: "user",
        text: o.input.message,
        intent: o.intent,
        language: o.language,
      },
    });
    await prisma.chatMessage.create({
      data: {
        userId: o.userId,
        channel: o.input.channel,
        role: "assistant",
        text: o.reply,
        intent: o.intent,
        language: o.language,
        retrievalMax: o.retrievalMax ?? null,
        refused: o.refused,
        latencyMs,
        tokensIn: o.tokensIn ?? null,
        tokensOut: o.tokensOut ?? null,
      },
    });
  } catch (err) {
    logger.warn({ err: (err as Error).message }, "ChatMessage persist failed");
  }

  logger.info(
    {
      intent: o.intent,
      language: o.language,
      refused: o.refused,
      retrievalMax: o.retrievalMax,
      latencyMs,
      channel: o.input.channel,
    },
    "chat reply",
  );

  return {
    reply: o.reply,
    intent: o.intent,
    language: o.language,
    refused: o.refused,
    retrievalMax: o.retrievalMax,
    latencyMs,
    contextSources: o.contextSources,
  };
}
