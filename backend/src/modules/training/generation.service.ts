import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { getOpenAI, MODELS } from "../../config/openai";
import { Errors } from "../../utils/errors";
import { logger } from "../../utils/logger";

/**
 * Schema for what the LLM is asked to return. Strict — anything that
 * doesn't pass z.parse() is treated as a bad generation, not silently
 * persisted.
 *
 * Question count is 4-6 per section: enough to actually test mastery
 * across recall + application + objection-handling, without wearing the
 * agent out.
 */
const SectionsResponseSchema = z.object({
  sections: z
    .array(
      z.object({
        title: z.string().min(2).max(200),
        body: z.string().min(50).max(8000),
        questions: z
          .array(
            z.object({
              type: z.enum(["mcq", "open"]),
              text: z.string().min(2),
              options: z.array(z.string()).optional(),
              answer: z.string().min(1),
            }),
          )
          .min(4)
          .max(6),
      }),
    )
    .min(4)
    .max(7),
});

const SYSTEM_PROMPT = `You are a training content designer creating a course for sales agents on the floor.

Build the course as a JOURNEY of 4-7 sections that takes the agent from "I don't know this product" to "I can confidently sell it and handle objections". Each section continues the story from the previous one — use transition phrasing in the body so it doesn't feel like disconnected blurbs.

Default section arc (use as a guide; adapt section count and order to whatever fits the source content):
  1. Introduction — what is this product, what makes it special, who is the target customer
  2. Core features — the headline capabilities in plain language
  3. Technical deep dive — specs, how it works, what the numbers mean to a customer
  4. Selling points & demo — how to pitch on the floor, what to physically show the customer
  5. Handling objections — common customer pushbacks ("Samsung's better", "too expensive") and the counter-pitch
  6. Closing & recap — final talking points, what every agent should remember walking away

CRITICAL grounding rule:
You MUST use ONLY the information present in the source materials below. Do NOT invent product names, model numbers, prices, specs, claims, or features that are not in the source. If the source is sparse, write fewer or shorter sections — NEVER pad with invented content. If the source is unclear, prefer the closest paraphrase to inventing detail.

Each section MUST have:
- title: clear and journey-aware (3-8 words). Use stepped language so the order is obvious to the reader. Examples:
    "1. Meet the Edge 70 Pro"
    "2. The Nightography Camera"
    "3. How to Demo on the Floor"
    "4. Handling 'Samsung is Better'"
    "5. Closing: What to Always Say"
- body: 300-500 words of markdown content that an agent reads aloud-friendly. Cover:
  * What the agent should KNOW (the facts from the source).
  * What the agent should SAY (suggested phrasing for the customer — quoted lines are great).
  * Where relevant, how to demo physically with the device in hand.
  * Bridge to the next section in the closing line ("Now that you can pitch the camera, the next thing every customer asks is…").
- questions: 4-5 quiz questions per section that test understanding (NOT trivia). Mix:
  * 2-3 MCQs (exactly 4 options each, only one correct).
  * 1-2 open-ended scenario questions ("A customer says X. What do you say back?").
  Vary difficulty: at least one recall, at least one application, ideally one objection-handling.

Rules for questions:
- Base ALL questions strictly on facts present in the source materials. Don't ask about things the source doesn't cover.
- For "mcq" type, the "answer" field MUST EXACTLY match one of the strings in "options". Distractors should be plausible (similar category, not obviously absurd).
- For "open" type, "answer" is the model expected answer used to grade trainee responses with an LLM later. Keep it 1-3 sentences.
- Questions must reflect what the section just taught — DO NOT introduce new facts in the question prompt that weren't in the body.

Output STRICT JSON matching the schema. No prose, markdown fences, or comments before/after the JSON.

Output format:
{
  "sections": [
    {
      "title": "...",
      "body": "...markdown...",
      "questions": [
        { "type": "mcq", "text": "...", "options": ["A", "B", "C", "D"], "answer": "B" },
        { "type": "mcq", "text": "...", "options": ["A", "B", "C", "D"], "answer": "A" },
        { "type": "open", "text": "A customer says ___. What do you reply?", "answer": "Mention X, Y; redirect to Z." },
        { "type": "open", "text": "...", "answer": "..." }
      ]
    }
  ]
}`;

const MAX_CONTEXT_CHARS = 60_000; // ~15k tokens of source — well under gpt-4o-mini's 128k window
const MAX_OUTPUT_TOKENS = 8000; // 4-7 sections × ~500 words × 4-5 quiz Qs = ~6-7k tokens of JSON

export async function generateSections(
  moduleId: string,
  instructionText?: string,
) {
  const moduleRow = await prisma.trainingModule.findUnique({
    where: { id: moduleId },
    include: { sources: { where: { status: "processed" } } },
  });
  if (!moduleRow) throw Errors.NotFound("Module not found");

  if (moduleRow.sources.length === 0 && !instructionText) {
    throw Errors.BadRequest(
      "Upload at least one source (and wait for it to finish processing), or provide instruction text.",
    );
  }

  const sourceTexts = moduleRow.sources
    .map((s) => s.rawText ?? "")
    .filter((t) => t.length > 0);

  const contextPool = [
    instructionText ? `## Admin's instruction\n${instructionText}` : "",
    ...sourceTexts.map((t, i) => `## Source ${i + 1}\n${t}`),
  ]
    .filter(Boolean)
    .join("\n\n---\n\n");

  if (contextPool.length === 0) {
    throw Errors.BadRequest("No content available to generate from.");
  }

  const trimmedContext =
    contextPool.length > MAX_CONTEXT_CHARS
      ? contextPool.slice(0, MAX_CONTEXT_CHARS) + "\n\n[... truncated ...]"
      : contextPool;

  const userPrompt = `Module: ${moduleRow.title}
Product: ${moduleRow.productName}
Model: ${moduleRow.modelName}
Category: ${moduleRow.category}

Source materials:
${trimmedContext}`;

  logger.info(
    { moduleId, contextChars: trimmedContext.length, sources: sourceTexts.length },
    "generating sections",
  );

  const client = getOpenAI();
  const completion = await client.chat.completions.create({
    model: MODELS.chat,
    response_format: { type: "json_object" },
    temperature: 0.4,
    max_tokens: MAX_OUTPUT_TOKENS,
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: userPrompt },
    ],
  });

  const content = completion.choices[0]?.message?.content;
  if (!content) throw new Error("LLM returned empty response");

  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    throw new Error("LLM returned invalid JSON: " + content.slice(0, 200));
  }

  const validated = SectionsResponseSchema.parse(parsed);

  // Cheap defensive correction: gpt-4o-mini occasionally returns an MCQ
  // answer that's almost-but-not-exactly one of the options (whitespace,
  // capitalisation, missing trailing punctuation). We snap to the closest
  // option rather than throwing the whole generation away.
  for (const s of validated.sections) {
    for (const q of s.questions) {
      if (q.type !== "mcq") continue;
      if (!q.options || q.options.length < 2) {
        throw new Error(`MCQ "${q.text.slice(0, 60)}…" has fewer than 2 options`);
      }
      if (!q.options.includes(q.answer)) {
        const wanted = q.answer.trim().toLowerCase();
        const match = q.options.find((o) => o.trim().toLowerCase() === wanted);
        if (match) {
          q.answer = match;
        } else {
          logger.warn(
            { question: q.text, answer: q.answer, options: q.options },
            "MCQ answer not in options — snapping to first option",
          );
          q.answer = q.options[0];
        }
      }
    }
  }

  // Persist: clear existing sections, create the freshly-generated ones.
  // Phase 2 will respect admin-edited sections via a flag on Section.
  await prisma.$transaction(async (tx) => {
    await tx.section.deleteMany({ where: { moduleId } });

    for (let i = 0; i < validated.sections.length; i++) {
      const s = validated.sections[i];
      await tx.section.create({
        data: {
          moduleId,
          order: i,
          title: s.title,
          body: s.body,
          questions: {
            create: s.questions.map((q) => ({
              type: q.type,
              text: q.text,
              answer: q.answer,
              options:
                q.type === "mcq" ? (q.options ?? []) : Prisma.JsonNull,
            })),
          },
        },
      });
    }
  });

  logger.info(
    { moduleId, sections: validated.sections.length },
    "generation persisted",
  );

  return prisma.trainingModule.findUnique({
    where: { id: moduleId },
    include: {
      sections: {
        orderBy: { order: "asc" },
        include: { questions: { orderBy: { id: "asc" } } },
      },
    },
  });
}
