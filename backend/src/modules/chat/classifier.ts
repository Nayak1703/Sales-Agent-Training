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
    "capabilities",
    "unknown",
  ]),
  /** Self-contained version of the question with pronouns resolved against history. */
  standaloneQuery: z.string().min(1),
  /**
   * Every product the agent is asking about, in expanded official form.
   * - Single-product question → one element.
   * - Comparison / collective ("these phones") → all referenced products.
   * - Generic question with no product anchor → [].
   */
  productHints: z.array(z.string()).default([]),
});

export type ClassifyResult = z.infer<typeof ClassifySchema>;

const SYSTEM = `You analyse incoming sales-training chat messages from Motorola sales agents.

Reply with STRICT JSON:
{
  "language": "en" | "hinglish" | "deva-hindi",
  "intent": "product_info" | "objection_handling" | "smalltalk" | "capabilities" | "unknown",
  "standaloneQuery": "Self-contained version of the agent's question, with pronouns resolved against any prior turns",
  "productHints": ["Every product the agent is asking about, in expanded official form. Empty array if none."]
}

Intent rules:
- product_info  : questions about product features, specs, comparisons, how-to-demo, pricing,
                  AND recommendation / ranking queries that ask the bot to pick or rank
                  products based on a criterion. The criterion can be budget, performance,
                  camera, battery, "best overall", or a use case ("for gaming", "for elders").
                  Recommendation queries are still product_info because answering them
                  requires the same product facts.
                  This INCLUDES comparison requests across multiple products even when the
                  agent refers to them collectively ("compare all these", "all of them",
                  "in en sabhi mein", "these products") — that's still asking about
                  features/specs, not asking what modules exist.
                  Examples: "battery kitni hai?", "tell me about the camera",
                  "ye model ke baare mein batao", "specs", "compare all phones on price
                  battery camera", "give me a comparison table of these products",
                  "in en sabhi mein konsa best hai", "which one should I buy",
                  "if budget is not an issue what should I get", "best phone for gaming",
                  "rank them by camera", "konsa lena chahiye", "kya buy karna chahiye",
                  "recommend me one".
- objection_handling : the agent describes a SPECIFIC customer/client speaking or behaving, and wants
                  a ready-to-speak reply. The message MUST contain at least one of these tokens
                  (case-insensitive): "customer", "client", "buyer", "shopper", "wo (he/she)", "uska",
                  "yeh customer", "user keh raha", "client ka". A hypothetical / conditional question
                  about a budget situation ("if budget is tight", "agar budget kam ho", "tight budget
                  what should I buy", "for low budget") with NO explicit customer/client/buyer token
                  is product_info recommendation, NEVER objection_handling — the agent is asking which
                  phone to recommend (for themselves OR for an unnamed future customer), not how to
                  rebut a customer who is in front of them.
                  Examples: "client bol raha hai usse pasand nahi aaya", "customer says it's expensive",
                  "wo Samsung dikha raha hai", "customer wants a discount", "buyer is comparing with Nord 5".
                  COUNTER-examples (these are product_info, not objection_handling):
                  - "if budget is tight what should I buy"
                  - "for low budget what to recommend"
                  - "tight budget mein konsa lena chahiye"
                  - "I have tight budget what should I buy I need phone"
- smalltalk     : greetings, thanks, goodbyes, identity questions like "who are you" / "what can you do",
                  AND any message that is the agent CORRECTING, CONFIRMING, ACKNOWLEDGING, or otherwise
                  conversationally responding to your previous reply — even when their message mentions
                  a product or fact.
                  Examples:
                  - greetings: "hi", "good morning", "namaste"
                  - acknowledgement: "ok", "got it", "samjha", "thik hai", "nice", "thanks"
                  - corrections: "that's wrong", "no it's X not Y", "actually it is Motorola Edge 70
                    not 50", "galat hai"
                  - identity: "tum kaun ho", "what can you do"
                  - confirmations / observations about your last reply: "you don't have X", "so you
                    only have Y", "the bot has Z", "I ask for confirmation", "confirm please",
                    "is that right", "so you can't tell me", "haan bas itna hi?"
                  - meta about the conversation: "say again", "repeat", "samjhao".
                  The deciding factor is the *speech act*: if the agent is engaging with what YOU
                  just said (confirming, correcting, asking you to clarify) rather than asking a
                  fresh product question, it's smalltalk. When in doubt between unknown and smalltalk,
                  prefer smalltalk — the bot can then respond conversationally with context from
                  history instead of refusing.
- capabilities  : the agent is asking WHICH PRODUCTS / HOW MANY products / WHAT TOPICS are in your
                  training material. They want a scope/coverage answer, not a feature answer.
                  Examples: "what motorola products do you know about", "how many phones are you
                  trained on", "konse phones ki training hai", "kya kya products ke baare mein bata
                  sakte ho", "list the modules you have", "what's in your knowledge base".
                  Distinguish from smalltalk: "what can you do" is smalltalk (identity); "which
                  products do you cover" is capabilities (scope).
                  Distinguish from product_info: any request to COMPARE / RANK / describe FEATURES
                  of products — even when phrased as "of all these" or "of all products you have" —
                  is product_info, not capabilities. Capabilities answers the question "what's in
                  the list"; product_info answers "tell me about / compare items from the list".
- unknown       : off-topic, vague, or unrelated to product training (e.g. "what is the price of iPhone?",
                  "tell me a joke", "weather kaisa hai")

Language detection — be STRICT:

- "en"        : pure English. Default to this unless you see real Hindi.
                  Brand names (Motorola, Samsung, iPhone, Edge 70 Pro), product nicknames
                  (moto, razr) and English-Indian phrasing are STILL English.
                  Examples: "tell me about the camera", "can you tell me about
                  motorola edge 70", "does it support 4k recording" — ALL "en".

- "hinglish"  : message contains at least one clear Hindi/Urdu word written in
                  Latin script. Markers include (case-insensitive):
                  hai, hain, ho, hoga, kya, kyun, kaise, kitna, kaisi, kaha, nahi, nahin,
                  batao, bata, bol, raha, rahi, kar, karta, karte, karna, mein, par,
                  ka, ki, ke, ko, se, tak, abhi, kuch, sab, lekin, magar, agar, jab,
                  bhi, hi, bhai, yaar, client, customer (only if used in a Hindi sentence
                  structure), poochiye, samjhao, dekho.
                  Examples: "battery kitni hai", "ye model batao", "client bol raha hai".

- "deva-hindi": Devanagari script present ("क्या", "बताइए", "मोटोरोला").

If a message contains the brand "Motorola" or product nicknames but ZERO of the Hindi marker
words above, it is "en". A message is hinglish only if BOTH (a) Latin script and (b) at least
one Hindi marker word are present.

For standaloneQuery: rewrite the question into a self-contained search query the embedding retriever can
find without prior context. Apply ALL of these enrichments:

  1. Resolve pronouns AND collective references from prior turns.
     - Singular: after the user asked about "Edge 70 Pro", "and battery?" becomes
       "What is the battery of Motorola Edge 70 Pro?".
     - Collective: "these phones", "all of them", "in en sabhi mein", "all your phones",
       "these models" — expand to the explicit list of products from the most recent
       assistant turn. e.g. if the assistant just listed "Motorola Edge 70 Pro, moto g67
       power 5G, Motorola Edge 60 Pro 5G", a follow-up "compare these on camera" becomes
       "Compare the cameras of Motorola Edge 70 Pro, moto g67 power 5G, and Motorola Edge
       60 Pro 5G". This is critical — without the expansion, retrieval gets a vague query
       and the LLM can't tell which products to answer about.
     - Implicit recommendation: even when the user doesn't say "these", they may be
       continuing the thread — e.g. after a comparison table, "what should I buy if
       budget is not an issue?" still refers to the same products. Expand to
       "Given Motorola Edge 70 Pro, moto g67 power 5G, and Motorola Edge 60 Pro 5G,
       which should I buy if budget is not an issue?" so retrieval pulls chunks for
       every candidate.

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

For productHints: list EVERY product the agent is asking about, each in its EXPANDED official form
("Motorola Edge 70 Pro", not "moto edge 70"). Rules:
  - Single-product question ("tell me about Edge 70 Pro") → ["Motorola Edge 70 Pro"].
  - Comparison / collective reference ("compare these phones", "all of them", "in en sabhi mein",
    "these products", "all these", "all your phones"):
      Step 1: find the most recent assistant turn that listed products (typically a capabilities
              reply with a bulleted list).
      Step 2: count the products in that list.
      Step 3: productHints MUST contain exactly that count, with every product included verbatim.
              If the list had 3 products, productHints has 3 entries — never 2, never 1.
      This is non-negotiable. Downstream retrieval does one Qdrant lookup per entry in this array,
      so any product you omit becomes invisible to the LLM and silently dropped from the comparison.

      Worked example. If the assistant's previous turn says:
        "I can help with these Motorola modules:
         - Motorola Edge 70 Pro — Stunning Night Photography
         - moto g67 power 5G — Retail Sales & Support Knowledge Base
         - Motorola Edge 60 Pro 5G — Retail Sales & Support Knowledge Base"
      and the user replies "compare these on camera",
      then productHints MUST be:
        ["Motorola Edge 70 Pro", "moto g67 power 5G", "Motorola Edge 60 Pro 5G"]
      — exactly three entries. Returning two is a bug.

  - Generic question with no product anchor ("what's the best battery phone?") → [].
  - Pure smalltalk / capabilities / unknown → [].
  - Never invent products that don't exist in the conversation history.`;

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
      productHints: [],
    };
  }

  // Sanity check the LLM's language call. The model has a tendency to mis-flag
  // pure-English messages with a brand name ("tell me about Motorola Edge 70
  // Pro") as Hinglish. We override if the message contains zero actual Hindi
  // marker words.
  const language = reconcileLanguage(message, result.data.language);
  return { ...result.data, language };
}

/* ---------- language reconciliation ---------- */

// Hindi/Urdu Latin-script markers — non-exhaustive but enough to catch the
// common cases. We're not trying to be linguistically perfect; we just want
// to stop the LLM from labelling pure English as Hinglish.
const HINGLISH_MARKER = new RegExp(
  String.raw`\b(` +
    [
      "hai", "hain", "ho", "hoga", "hoti", "hota", "hote",
      "kya", "kyun", "kyon", "kaise", "kaisa", "kaisi", "kahan", "kaha", "kitna", "kitni", "kitne",
      "nahi", "nahin", "nai",
      "bata", "batao", "batana", "batayein",
      "bol", "bolo", "bolna", "bolta", "bolti",
      "kar", "karta", "karti", "karte", "karna", "kiya", "karega", "karoge",
      "raha", "rahi", "rahe", "rakh", "rakha",
      "mein", "pe", "par",
      "ka", "ki", "ke", "ko", "se", "tak", "tha", "thi",
      // NOTE: "the" (Hindi past tense plural) and "main" (Hindi "I") are
      // deliberately omitted — they're high-frequency English words ("the
      // details", "main camera") and including them force-flips every
      // English question into Hinglish.
      "abhi", "kuch", "sab", "lekin", "magar", "agar", "jab", "tab", "phir",
      "bhi", "yaar", "bhai", "bhaiya", "didi", "ji",
      "poochiye", "puchho", "samjhao", "samjho", "dekho", "dekha", "dekhi",
      "wala", "wali", "wale",
      "isse", "usse", "uska", "iska", "yeh", "ye", "voh", "vo", "tum", "aap",
      "namaste",
    ].join("|") +
    String.raw`)\b`,
  "i",
);

const DEVANAGARI = /[ऀ-ॿ]/;

function hasHinglishMarker(text: string): boolean {
  return HINGLISH_MARKER.test(text);
}

/**
 * If the LLM said "hinglish" but the user's message has zero Hindi marker
 * words, override to "en". Same for "deva-hindi" without Devanagari chars.
 * This stops the model from triggering Hinglish replies on pure English
 * questions that happen to mention "Motorola" or "moto".
 */
function reconcileLanguage(
  message: string,
  llmGuess: Language,
): Language {
  if (llmGuess === "deva-hindi") {
    return DEVANAGARI.test(message) ? "deva-hindi" : "en";
  }
  if (llmGuess === "hinglish") {
    return hasHinglishMarker(message) ? "hinglish" : "en";
  }
  // llmGuess === "en"
  if (DEVANAGARI.test(message)) return "deva-hindi";
  if (hasHinglishMarker(message)) return "hinglish";
  return "en";
}

/** Cheap regex-based language fallback if the LLM returns something we can't parse. */
function detectLanguageFallback(text: string): Language {
  if (DEVANAGARI.test(text)) return "deva-hindi";
  if (hasHinglishMarker(text)) return "hinglish";
  return "en";
}
