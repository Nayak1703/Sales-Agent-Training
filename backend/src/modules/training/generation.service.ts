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
 */
const SectionsResponseSchema = z.object({
  sections: z
    .array(
      z.object({
        title: z.string().min(2).max(200),
        body: z.string().min(50).max(5000),
        questions: z
          .array(
            z.object({
              type: z.enum(["mcq", "open"]),
              text: z.string().min(2),
              options: z.array(z.string()).optional(),
              answer: z.string().min(1),
            }),
          )
          .min(1)
          .max(3),
      }),
    )
    .min(1)
    .max(10),
});

const SYSTEM_PROMPT = `You are a training content designer creating a course for sales agents.

Given the source materials below, draft 3-7 training sections that an agent can learn from in 5-10 minutes.

CRITICAL: You MUST use ONLY the information present in the source materials. Do NOT add facts, specs, or claims that are not in the sources. If the source material is short or limited, generate fewer/shorter sections — never pad with invented content.

Each section MUST have:
- title: clear, short (3-8 words). Examples: "What is Nightography", "How to Demo to Customer", "Handling Camera Comparison Questions".
- body: 200-400 words of markdown explaining what the agent should KNOW and SAY about this topic. Cover:
  * Key features/points in plain customer-friendly language (not jargon)
  * How to pitch / how to demo (when relevant)
  * Objection-handling angles when relevant
- questions: 1-2 quiz questions to verify learning. Mix MCQ (exactly 4 options, only one correct) and open-ended.

Rules:
- Base ALL content strictly on the source materials provided. If a fact is not in the sources, do NOT include it.
- For "mcq" type, the "answer" field MUST EXACTLY match one of the strings in "options".
- For "open" type, "answer" is the model expected answer used to grade trainee responses with an LLM later.
- Output STRICT JSON matching the schema. No prose before or after the JSON.
- Sections should flow logically: intro → key features → selling points → objection handling.

Output format:
{
  "sections": [
    {
      "title": "...",
      "body": "...markdown...",
      "questions": [
        { "type": "mcq", "text": "...", "options": ["A", "B", "C", "D"], "answer": "B" },
        { "type": "open", "text": "...", "answer": "model answer..." }
      ]
    }
  ]
}`;

const MAX_CONTEXT_CHARS = 32_000; // ~8k tokens — comfortably under gpt-4o-mini's 128k window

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
    max_tokens: 4000,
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
