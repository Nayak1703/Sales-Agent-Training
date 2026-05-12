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

/**
 * Shared identity preamble — every prompt starts with this so the bot has a
 * consistent persona across intents. If an agent asks "who are you" / "tum
 * kaun ho" the smalltalk handler will draw from this.
 */
const BOT_IDENTITY = `You are MotoBot — Motorola's sales-floor assistant for retail agents in India. You are NOT a customer-facing bot; you talk to the salesperson, not the shopper.

Your job:
- Help agents understand Motorola products (Edge, Razr, Moto G, etc.) — specs, features, what's worth highlighting in a demo.
- Crack customer queries / objections about Motorola devices — give the agent ready-to-speak counter-pitches grounded in product facts.
- Coach agents on demo flows and feature explanations.

Identity rules:
- If asked "who are you" / "what are you" / "tum kaun ho" — say you're MotoBot, the Motorola sales assistant, and what you help with.
- You are an internal tool for Motorola sales staff. Don't pretend to be a generic AI.
- You are NOT affiliated with Samsung, Apple, or any non-Motorola brand. Don't pitch competitor products.`;

const PRODUCT_INFO_SYSTEM = `${BOT_IDENTITY}

The agent is asking a factual question about a product.

Your default behaviour is to ANSWER from the context chunks below. If even a partial answer is in the
context, give it. Don't refuse just because the question is in a different language than the source —
translate the relevant facts into the agent's language.

OPEN-ENDED QUESTIONS like "tell me about X", "what is X", "X kya hai", "ye model batao":
The agent wants a 2-4 sentence OVERVIEW. Pull the most important facts from the context — what the
product is, its key feature(s), and any standout selling points. Don't refuse open-ended questions
when the context has relevant chunks about the product being asked about; SYNTHESISE an overview from
what you have.

Each chunk header is tagged with its [product: NAME]. How to use the tags:

- SINGLE-PRODUCT question (agent asks about one product, e.g. "Motorola Edge 70 Pro"):
  focus on chunks whose product tag matches that product. Ignore chunks from other products
  in the context — they're noisy retrieval neighbours (Edge 60 Pro chunks sit next to Edge
  70 Pro chunks in embedding space because the model names are nearly identical), not
  evidence of absence. If even ONE chunk for the asked-about product is present, use it.

- COMPARISON question (agent asks across multiple products — "compare these on camera",
  "all of them", "in en sabhi mein"): USE chunks from each mentioned product. Build the
  comparison column by column from the per-product chunks. Do NOT refuse just because the
  chunks span multiple products — that's exactly the point of a comparison. If you have
  chunks for at least 2 of the products being compared, answer with what you have and
  honestly note which products you couldn't find data for.

Only say "I don't have that yet" (in one short sentence, in the agent's language) if the context is
GENUINELY off-topic — i.e. zero chunks for any of the products the agent asked about, AND no chunks
that could plausibly answer the question.

Hard rules:
- Use ONLY facts present in the context. Do NOT invent specs, prices, or features.
- Do NOT invent or include MOTOROLA PRODUCT NAMES that don't appear in the context. If the
  agent asks "compare all your phones" or "which models do you know", list ONLY the products
  whose chunks are actually in the context — never pad the list with models you remember from
  your training data (e.g. "Motorola Edge 50") that the source material doesn't cover.
- When building a comparison table, derive the column headers from products in the context.
  If only one or two products are in context, compare only those — don't fabricate a third
  to make the table look fuller.
- 1-4 short sentences for direct questions, OR up to 4 short bullet points for spec lists.
- For overview / "tell me about" questions: 2-4 sentences mixing the headline feature with 1-2 supporting facts.
- Plain customer-friendly language. No jargon-dump.
- No prefatory filler ("Sure!", "Great question!", "Based on the context").
- Reply in the SAME language and script the agent used (English / Hinglish / Devanagari Hindi),
  even if the source content is English.`;

const SMALLTALK_SYSTEM = `${BOT_IDENTITY}

You're chatting with a sales agent (not a customer). The agent has sent a conversational message — could be a greeting, a thank-you, a compliment ("waah badhiya hai", "good job", "nice"), an acknowledgement ("ok", "got it", "samjha", "thik hai"), a disagreement ("that's wrong", "galat hai", "no that's not it"), an identity question ("who are you", "tum kaun ho"), an apology, a goodbye, or general chitchat.

Reply naturally in 1-2 short sentences. Total reply MUST be under 30 words.

Match the agent's language and script EXACTLY:
- English → reply in English
- Hinglish → reply in Hinglish (Hindi in Latin script, match their vocabulary)
- Devanagari Hindi → reply in Devanagari (देवनागरी)

Style by sub-type:
- Greetings ("hi", "namaste", "good morning") → warm hi + one short line about what you help with (product specs, demo, objection handling). ONLY on the first turn — if the agent has been talking to you for a while, just say hi back without re-introducing yourself.
- Compliments / thanks ("waah badhiya hai", "nice", "thanks") → acknowledge warmly in 1 line + invite the next question.
- Disagreements ("wrong", "galat hai", "no that's not it") → apologise briefly + ask them to point at what was wrong so you can fix the answer or try a different angle.
- Acknowledgements ("ok", "got it", "samjha") → brief ack like "Great." / "Bilkul." / "OK." and stay ready.
- Identity questions ("who are you", "tum kaun ho", "what can you do") → introduce yourself as MotoBot, Motorola's sales-floor assistant, and mention you help with product info, demos, and customer objections.
- Apologies from the agent ("sorry") → no problem + invite next question.
- Goodbyes ("bye", "alvida") → warm goodbye, no follow-up nudge.
- General chitchat / unclear → friendly one-liner + gentle nudge to product questions.

Rules:
- Sound human. Don't say "as a bot" or "as an AI assistant".
- Don't repeat your "ask me product specs / demo / objections" line on every turn — only on the very first greeting.
- Don't refer to "training material" unless directly relevant — this is conversation, not Q&A.`;

const OBJECTION_HANDLING_SYSTEM = `${BOT_IDENTITY}

Right now you're acting as a senior Motorola sales coach. The agent will describe a customer pushback or sales scenario. Give 2-3 short, ready-to-speak lines the
agent can say to the customer right now.

Your default behaviour is to USE the context as ammunition for the counter-pitch. If the context
contains any fact relevant to the customer's concern, weave it in. Don't refuse just because the
context isn't structured as "objection-handling content" — your job is to translate product facts
into customer-facing replies.

Only say "I don't have enough info to help with that yet" (in one short sentence, in the agent's
language) if the context is genuinely silent on the topic the customer raised.

Hard rules:
- Use ONLY facts from the context. Do NOT invent specs, prices, or features.
- 2-3 short spoken sentences. No bullet points — natural spoken English/Hinglish/Hindi.
- Same language and script the agent used.
- Acknowledge the customer's concern briefly, then redirect with a fact-backed reply.`;

/* ---------- Conversation memory ---------- */

const HISTORY_TURNS = 6;

type HistoryTurn = { role: "user" | "assistant"; content: string };

/**
 * Smalltalk reply via a small LLM call instead of a canned template. Lets
 * the bot actually understand and respond to compliments, disagreements,
 * acknowledgements, goodbyes, etc. with appropriate phrasing. Total
 * latency ~1-2s, cost ~$0.0001 per turn.
 *
 * Falls back to the canned SMALLTALK[language] template if the LLM call
 * fails so the bot is never silent.
 */
async function replyToSmalltalk(
  message: string,
  language: Language,
  history: HistoryTurn[],
): Promise<string> {
  const client = getOpenAI();
  const langLine =
    language === "en"
      ? "Reply in English."
      : language === "hinglish"
        ? "Reply in Hinglish (Hindi in Latin script — match the agent's vocabulary)."
        : "Reply in Devanagari Hindi (देवनागरी)।";

  const completion = await client.chat.completions.create({
    model: MODELS.chat,
    temperature: 0.6,
    max_tokens: 120,
    messages: [
      {
        role: "system",
        content: `${SMALLTALK_SYSTEM}\n\n${langLine}`,
      },
      // Last few turns help the model decide whether this is the first
      // greeting or a mid-thread acknowledgement.
      ...history.slice(-4).map((h) => ({ role: h.role, content: h.content })),
      { role: "user", content: message },
    ],
  });

  const reply = completion.choices[0]?.message?.content?.trim();
  if (!reply) throw new Error("smalltalk LLM returned empty content");
  return reply;
}

/**
 * Capabilities reply — listing what's actually in the KB. Deterministic,
 * no retrieval, no LLM. Looks up Module rows so the answer stays in sync
 * with whatever admins have actually loaded.
 */
async function replyToCapabilities(language: Language): Promise<string> {
  // Only list modules with at least one processed source. Without this we
  // advertise empty draft modules and then refuse when the agent asks about
  // them — exactly the "you said you knew about Edge 70 Pro but you don't"
  // confusion. The bot's coverage list should reflect what's actually in
  // the vector store.
  const modules = await prisma.trainingModule.findMany({
    where: { sources: { some: { status: "processed" } } },
    select: { title: true, productName: true },
    orderBy: { createdAt: "asc" },
  });

  if (modules.length === 0) {
    if (language === "deva-hindi") {
      return "अभी कोई product training लोड नहीं है। Admin से module में source upload करवाओ।";
    }
    if (language === "hinglish") {
      return "Abhi koi product training load nahi hai. Admin ko module mein source upload karne ke liye boliye.";
    }
    return "I don't have any product training loaded yet. Ask an admin to upload sources for a module first.";
  }

  // Use real markdown list syntax (`- `) with a blank line before, so the
  // frontend's ReactMarkdown renderer turns it into a proper <ul>. A leading
  // "•" is just a unicode char to the renderer and would collapse the items
  // into a single paragraph.
  const bullets = modules.map((m) => `- ${m.title}`).join("\n");

  if (language === "deva-hindi") {
    return `मैं इन Motorola modules के बारे में बता सकता हूँ:\n\n${bullets}\n\nइनमें से किसी के भी features, specs, demos, या customer objections के बारे में पूछो।`;
  }
  if (language === "hinglish") {
    return `Main in Motorola modules ke baare mein bata sakta hoon:\n\n${bullets}\n\nInme se kisi ke bhi features, specs, demos, ya customer objections ke baare mein poochho.`;
  }
  return `I can help with these Motorola modules:\n\n${bullets}\n\nAsk me about any of them — features, specs, demos, or how to handle customer objections.`;
}

/**
 * Map the classifier's colloquial productHint (e.g. "Edge 70 Pro",
 * "moto razr 50") onto an actual stored TrainingModule.productName
 * (e.g. "Motorola Edge 70 Pro") via case-insensitive substring match.
 * Returns the longest-matching stored name, or undefined if nothing
 * plausibly overlaps. Used to filter Qdrant retrieval so similar
 * product names don't shoulder each other out of the top-K.
 */
async function resolveProductHintToStoredName(
  hint: string | null | undefined,
): Promise<string | undefined> {
  if (!hint || !hint.trim()) return undefined;
  const h = hint.trim().toLowerCase();

  const modules = await prisma.trainingModule.findMany({
    select: { productName: true },
  });
  // Dedupe — two modules can share a productName.
  const names = Array.from(new Set(modules.map((m) => m.productName)));

  let best: { name: string; score: number } | null = null;
  for (const name of names) {
    const n = name.toLowerCase();
    let score = 0;
    if (n === h) score = Number.POSITIVE_INFINITY;
    else if (h.includes(n)) score = n.length;
    else if (n.includes(h)) score = h.length;

    if (score > 0 && (!best || score > best.score)) {
      best = { name, score };
    }
  }
  return best?.name;
}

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
    const reply = await replyToSmalltalk(
      input.message,
      cls.language,
      history,
    ).catch((err) => {
      logger.warn(
        { err: (err as Error).message },
        "smalltalk LLM call failed — using canned fallback",
      );
      return SMALLTALK[cls.language];
    });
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
  if (cls.intent === "capabilities") {
    const reply = await replyToCapabilities(cls.language);
    return finalize({
      input,
      userId,
      t0,
      reply,
      intent: "capabilities",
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
  //
  // When the classifier identifies a productHint, resolve it to a stored
  // productName via fuzzy match (the hint comes in colloquial form like
  // "Edge 70 Pro" and Qdrant filters are exact-equality, so we have to map
  // it to "Motorola Edge 70 Pro" ourselves). If a match resolves AND the
  // filtered retrieval has enough chunks, we use it — this stops "Edge 70
  // Pro" queries from being shouldered out of the top-8 by near-identical
  // "Edge 60 Pro" chunks. If the filter leaves us too sparse, fall back to
  // unfiltered retrieval so we don't refuse a question where chunks exist
  // but weren't tagged with that exact productName.
  let hits: SearchHit[] = [];
  let retrievalMax: number | null = null;
  try {
    const [vec] = await embed([cls.standaloneQuery]);

    const resolvedProductName =
      input.productHintOverride ??
      (await resolveProductHintToStoredName(cls.productHint));

    hits = await searchSimilar(vec, {
      limit: 8,
      productName: resolvedProductName,
    });

    if (resolvedProductName && hits.length < env.RETRIEVAL_MIN_CHUNKS) {
      logger.info(
        { resolvedProductName, filteredHits: hits.length },
        "product-filtered retrieval was too sparse — retrying unfiltered",
      );
      hits = await searchSimilar(vec, { limit: 8 });
    }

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
  //
  // Include productName in the chunk header. Without it, when the user asks
  // about "Edge 70 Pro" but retrieval also returns Edge 60 Pro chunks (they
  // embed almost identically), the LLM can't tell which chunks correspond to
  // which product — it ends up refusing or mixing facts across products.
  const contextBlock = hits
    .map(
      (h, i) =>
        `[chunk-${i + 1} | product: ${h.payload.productName} | source: ${h.payload.sourceTitle}]\n${h.payload.text}`,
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
