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

For standaloneQuery: rewrite the question so the retriever can find it without prior context. e.g. if the
agent said "and battery?" after asking about Edge 70 Pro, rewrite as "What is the battery of Motorola
Edge 70 Pro?".

For productHint: extract the product name if mentioned ("Edge 70 Pro", "Razr", etc.). null if generic.`;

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
