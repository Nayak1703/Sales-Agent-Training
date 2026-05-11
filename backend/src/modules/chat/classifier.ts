import { z } from "zod";
import { getOpenAI, MODELS } from "../../config/openai";
import { logger } from "../../utils/logger";
import type { Language } from "./refusals";

const ClassifySchema = z.object({
  language: z.enum(["en", "hinglish", "deva-hindi"]),
  intent: z.enum([
    "product_info",
    "objection_handling",
    "smalltalk",
    "unknown",
  ]),
  /** Self-contained version of the question with pronouns resolved against history. */
  standaloneQuery: z.string().min(1),
  /** Product mentioned (or implied via prior turns). null if none. */
  productHint: z.string().nullable().optional(),
});

export type ClassifyResult = z.infer<typeof ClassifySchema>;

const SYSTEM = `You analyse incoming sales-training chat messages from Motorola sales agents.

Reply with STRICT JSON:
{
  "language": "en" | "hinglish" | "deva-hindi",
  "intent": "product_info" | "objection_handling" | "smalltalk" | "unknown",
  "standaloneQuery": "Self-contained version of the agent's question, with pronouns resolved against any prior turns",
  "productHint": "Product name mentioned or implied, or null"
}

Intent rules:
- product_info  : questions about product features, specs, comparisons, how-to-demo, pricing.
                  Examples: "battery kitni hai?", "tell me about the camera", "ye model ke baare mein batao", "specs"
- objection_handling : the agent describes customer pushback / a sales scenario and wants help replying.
                  Examples: "client bol raha hai usse pasand nahi aaya", "customer says it's expensive",
                  "wo Samsung dikha raha hai", "customer wants a discount"
- smalltalk     : greetings, thanks, goodbyes, "are you there?", etc.
                  Examples: "hi", "good morning", "thanks", "bye", "ok"
- unknown       : off-topic, vague, or unrelated to product training (e.g. "what is the price of iPhone?",
                  "tell me a joke", "weather kaisa hai")

Language detection:
- "en"        : pure English
- "hinglish"  : Hindi written in Latin script ("kitna hai", "kya hai", "batao", "client bol raha hai")
- "deva-hindi": Hindi written in Devanagari script ("क्या है", "बताइए")

If unsure between hinglish and en, lean hinglish ONLY if there are clear Hindi words in Latin script.

For standaloneQuery: rewrite the question into a self-contained search query the embedding retriever can
find without prior context. Apply ALL of these enrichments:

  1. Resolve pronouns from prior turns. e.g. after the user asked about "Edge 70 Pro", "and battery?"
     becomes "What is the battery of Motorola Edge 70 Pro?".

  2. Expand product nicknames / abbreviations to the official product name as Motorola markets it. The
     KB content uses full marketing names, so retrieval is much better with the expanded form. Examples:
       "moto edge 70"        → "Motorola Edge 70 Pro"
       "moto razr 50"        → "Motorola Razr 50 Ultra"
       "edge 70"             → "Motorola Edge 70 Pro"
       "razr"                → "Motorola Razr"
       "the moto phone"      → resolve from history if possible; else "Motorola"
     Use common-sense product knowledge for the expansion; if you're unsure, prefer adding "Motorola"
     as a prefix rather than inventing a model suffix.

  3. Add helpful question words if the agent's input is just a noun phrase ("nightography" →
     "What is Nightography on Motorola Edge 70 Pro?").

  4. Keep the original language style (don't translate Hinglish to English), just expand abbreviations.

For productHint: extract the product name if mentioned, in its EXPANDED official form ("Motorola Edge
70 Pro", not "moto edge 70"). null if generic.`;

type HistoryTurn = { role: "user" | "assistant"; content: string };

export async function classify(
  message: string,
  history: HistoryTurn[] = [],
): Promise<ClassifyResult> {
  const client = getOpenAI();
  const resp = await client.chat.completions.create({
    model: MODELS.chat,
    response_format: { type: "json_object" },
    temperature: 0.1,
    max_tokens: 250,
    messages: [
      { role: "system", content: SYSTEM },
      ...history.map((h) => ({ role: h.role, content: h.content })),
      { role: "user", content: message },
    ],
  });

  const content = resp.choices[0]?.message?.content;
  if (!content) {
    throw new Error("Classifier returned empty response");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    logger.warn({ content }, "classifier returned non-JSON");
    throw new Error("Classifier returned invalid JSON");
  }

  const result = ClassifySchema.safeParse(parsed);
  if (!result.success) {
    logger.warn(
      { errors: result.error.flatten().fieldErrors, parsed },
      "classifier output failed schema",
    );
    // Fall back to safe defaults rather than crash the whole chat.
    return {
      language: detectLanguageFallback(message),
      intent: "unknown",
      standaloneQuery: message,
      productHint: null,
    };
  }
  return result.data;
}

/** Cheap regex-based language fallback if the LLM returns something we can't parse. */
function detectLanguageFallback(text: string): Language {
  // Devanagari Unicode block U+0900..U+097F
  if (/[ऀ-ॿ]/.test(text)) return "deva-hindi";
  // Common Hinglish word markers
  if (
    /\b(hai|kya|kyun|kaisa|kitna|nahi|nahin|bata|batao|client|bhai)\b/i.test(text)
  ) {
    return "hinglish";
  }
  return "en";
}
