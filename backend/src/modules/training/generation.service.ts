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

const SYSTEM_PROMPT = `You are an expert course designer building a self-study module from a set of SOURCE MATERIALS.

# YOUR MOST IMPORTANT JOB

Build the course around what is ACTUALLY IN THE SOURCE. Read the source first. Identify what kind of document it is — a product spec sheet, a technical manual, internal documentation, a resume, a research paper, a marketing brief, a training guide, an article, anything — and design the section arc accordingly. Do NOT force a sales-pitch structure on every document.

Examples of source-appropriate arcs:
- Product / device spec sheet → Intro to the product → Headline features → Specs deep-dive → Demo flow → Objection handling → Closing recap
- Technical manual or API doc → Setup → Core concepts → Step-by-step walkthrough → Advanced topics → Troubleshooting
- Resume / professional profile → Background and current role → Technical skills → Notable experience → Personal projects → Education
- Research paper → Problem and motivation → Methodology → Key findings → Implications → Limitations
- Marketing / brand brief → Target audience → Positioning → Key messages → Channels → Success metrics
- Internal policy doc → Scope → Rules → Procedures → Edge cases → Who to contact

Build 4-7 sections that take the learner from "I haven't read this" to "I deeply understand the content of this document".

# CRITICAL GROUNDING RULES

1. Every claim, fact, number, name, technology, date, and quoted phrase you produce MUST come from the source materials. NEVER invent.
2. If the source is sparse, write fewer or shorter sections — NEVER pad with imagined content.
3. If the module title or category seems to disagree with the source content, **TRUST THE SOURCE**. The module title is just a label the admin chose; the source is the ground truth.
4. Do NOT impose customer-objection scenarios, demo flows, or sales pitches unless the source itself is product/sales material.

# SECTION RULES

- title: clear, specific to THIS source, and stepped ("1. ", "2. ", …). The title MUST contain a real noun, name, or concept from the source — not a generic placeholder.
   ❌ Bad (generic): "1. Introduction", "1. Core Features", "1. What Makes It Special"
   ✅ Good (source-specific): "1. Yash Nayak — Background and Current Role at Schbang", "1. The Three 50MP Camera System on Edge 70 Pro", "1. JWT + Upstash Redis Auth in the Realtime Chat Project"

- body: 300-500 words of markdown. Cover specific names, numbers, dates, technologies, and quoted phrases from the source. Every paragraph should be traceable back to a part of the source. Use a teaching tone — explain WHY a fact matters, not just WHAT it is. End with a one-line bridge to the next section.

# QUESTION RULES (4-5 per section)

Every question MUST reference a SPECIFIC fact, number, name, technology, or quoted phrase from the source. The whole point of the quiz is to verify the learner read and absorbed the source.

❌ Bad (generic, could apply to anything):
   "What makes this product special?"
   "Why is it important to know the target customer?"
   "What should you do first when engaging a customer?"

✅ Good (source-specific):
   "Which sensor does the Motorola Edge 70 Pro use for Nightography?"  → tied to spec
   "At which company did Yash work as Frontend Developer Intern, and for how long?"  → tied to resume facts
   "What TTL is used for OTP storage in the Realtime Chat Platform project, and why was Upstash Redis chosen?"  → tied to project detail

Mix 2-3 MCQs (exactly 4 options each, only one correct) with 1-2 open-ended questions.
- For MCQ: distractors should be PLAUSIBLE — ideally pulled from other content in the same source so a learner who skimmed could still get tricked. Avoid distractors that are obviously absurd ("Heavy weight", "Limited functionality", "Low price" for "What makes X special?" is the kind of slop to avoid).
- For open questions: the "answer" field is a 1-3 sentence model expected answer that paraphrases or quotes the source. It will be used by an LLM later to grade trainee responses.
- Vary difficulty across the 4-5 questions: at least one direct recall, at least one application/explanation, and where the source supports it, at least one scenario or contrast question.

# OUTPUT

STRICT JSON matching the schema below. No prose, markdown fences, or commentary outside the JSON object.

{
  "sections": [
    {
      "title": "1. <specific title using a noun from the source>",
      "body": "<300-500 words of markdown grounded in the source>",
      "questions": [
        { "type": "mcq", "text": "<specific question>", "options": ["A","B","C","D"], "answer": "B" },
        { "type": "mcq", "text": "<specific question>", "options": ["A","B","C","D"], "answer": "A" },
        { "type": "open", "text": "<specific question>", "answer": "<source-grounded model answer>" },
        { "type": "open", "text": "<specific question>", "answer": "<source-grounded model answer>" }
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

  // The admin's labels (title / productName / etc.) are placeholders the
  // operator typed into a form. They are NOT authoritative — only the
  // SOURCE MATERIALS are. We flag this to the LLM explicitly so it doesn't
  // invent product-marketing content when the title says "moto" but the
  // source is a resume.
  const userPrompt = `## Module labels (admin-typed placeholders — NOT authoritative)
title: ${moduleRow.title}
productName: ${moduleRow.productName}
modelName: ${moduleRow.modelName}
category: ${moduleRow.category}

## Source materials (the ground truth — every fact in your output must come from here)

${trimmedContext}

---

REMEMBER: build the course around the SOURCE MATERIALS. If the labels above seem to disagree with what the source actually contains, ignore the labels. Make every section title and every quiz question reference SPECIFIC content from the source.`;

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
