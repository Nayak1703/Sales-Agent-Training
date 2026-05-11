import { prisma } from "../../config/prisma";
import { getOpenAI, MODELS } from "../../config/openai";
import { env } from "../../config/env";
import { Errors } from "../../utils/errors";
import { logger } from "../../utils/logger";
import { sendApprovedTemplate } from "../whatsapp/whatsapp.client";
import type { SubmitAttemptInput } from "./user.dto";

/* ---------- Module list (with progress) ---------- */

/**
 * Returns published modules + per-module progress (sections completed / total)
 * for the calling agent. Sorted by most-recently-created first so new
 * modules surface to the top of the agent's dashboard.
 */
export async function listUserModules(userId: string) {
  const modules = await prisma.trainingModule.findMany({
    where: { isPublished: true },
    orderBy: { createdAt: "desc" },
    include: {
      _count: { select: { sections: true } },
    },
  });

  if (modules.length === 0) return [];

  const allProgress = await prisma.progress.findMany({
    where: {
      userId,
      moduleId: { in: modules.map((m) => m.id) },
      status: "passed",
    },
    select: { moduleId: true },
  });
  const passedBySection = new Map<string, number>();
  for (const p of allProgress) {
    passedBySection.set(p.moduleId, (passedBySection.get(p.moduleId) ?? 0) + 1);
  }

  return modules.map((m) => {
    const completed = passedBySection.get(m.id) ?? 0;
    const total = m._count.sections;
    const status: "not_started" | "in_progress" | "completed" =
      completed === 0
        ? "not_started"
        : completed >= total
          ? "completed"
          : "in_progress";
    return {
      id: m.id,
      title: m.title,
      productName: m.productName,
      modelName: m.modelName,
      category: m.category,
      description: m.description,
      totalSections: total,
      completedSections: completed,
      status,
    };
  });
}

/* ---------- Module detail (gated by progress) ---------- */

/**
 * Returns the module + sections, but section content (body, video, links,
 * questions) is only included for sections the user has unlocked. Locked
 * sections only ship their title — that's enough for the dashboard to
 * render "next up" tiles without leaking content.
 */
export async function getModuleForUser(userId: string, moduleId: string) {
  const moduleRow = await prisma.trainingModule.findUnique({
    where: { id: moduleId },
    include: {
      sections: {
        orderBy: { order: "asc" },
        include: { questions: { orderBy: { id: "asc" } } },
      },
    },
  });
  if (!moduleRow) throw Errors.NotFound("Module not found");
  if (!moduleRow.isPublished) {
    throw Errors.NotFound("Module not found");
  }

  const progress = await prisma.progress.findMany({
    where: { userId, moduleId },
  });
  const progressBySection = new Map(progress.map((p) => [p.sectionId, p]));

  // First section that's not yet passed = the user's "current" one.
  let currentIdx = moduleRow.sections.findIndex(
    (s) => progressBySection.get(s.id)?.status !== "passed",
  );
  if (currentIdx === -1) currentIdx = moduleRow.sections.length; // all done

  const sections = moduleRow.sections.map((s, i) => {
    const p = progressBySection.get(s.id);
    const accessible = i <= currentIdx;
    const completed = p?.status === "passed";

    if (!accessible) {
      // Locked — title only, no content leak.
      return {
        id: s.id,
        order: s.order,
        title: s.title,
        locked: true,
        completed: false,
        progress: null,
      };
    }

    return {
      id: s.id,
      order: s.order,
      title: s.title,
      body: s.body,
      videoUrl: s.videoUrl,
      imageUrl: s.imageUrl,
      externalLinks: s.externalLinks,
      // Strip the answer field from questions — the agent shouldn't see
      // it on the read side; we only need it server-side at grade-time.
      questions: s.questions.map((q) => ({
        id: q.id,
        type: q.type,
        text: q.text,
        options: q.options,
      })),
      locked: false,
      completed,
      progress: p
        ? {
            status: p.status,
            attempts: p.attempts,
            score: p.score,
            lastAttempt: p.lastAttempt,
            lastAnswers: p.lastAnswers,
            lastResults: p.lastResults,
          }
        : null,
    };
  });

  return {
    module: {
      id: moduleRow.id,
      title: moduleRow.title,
      productName: moduleRow.productName,
      modelName: moduleRow.modelName,
      category: moduleRow.category,
      description: moduleRow.description,
    },
    sections,
    currentSectionIndex: Math.min(currentIdx, moduleRow.sections.length - 1),
    completed: currentIdx >= moduleRow.sections.length,
  };
}

/* ---------- Quiz attempt ---------- */

type GradedQuestion = {
  questionId: string;
  correct: boolean;
  feedback: string;
  expected?: string;
};

/**
 * Grade a section attempt. MCQ is exact match; open-ended is graded by an
 * LLM call with a strict JSON-mode prompt. Updates Progress with the new
 * status (and increments attempts so admins can see retries in reports).
 *
 * Gating: the user must have passed every section with a lower `order`
 * before they can submit this one.
 */
export async function attemptSection(
  userId: string,
  sectionId: string,
  input: SubmitAttemptInput,
) {
  const section = await prisma.section.findUnique({
    where: { id: sectionId },
    include: {
      questions: { orderBy: { id: "asc" } },
      module: true,
    },
  });
  if (!section) throw Errors.NotFound("Section not found");
  if (!section.module.isPublished) {
    throw Errors.NotFound("Section not found");
  }

  // Gate — every prior section must be passed.
  if (section.order > 0) {
    const priors = await prisma.section.findMany({
      where: { moduleId: section.moduleId, order: { lt: section.order } },
      select: { id: true },
    });
    if (priors.length > 0) {
      const passedCount = await prisma.progress.count({
        where: {
          userId,
          sectionId: { in: priors.map((s) => s.id) },
          status: "passed",
        },
      });
      if (passedCount < priors.length) {
        throw Errors.Forbidden(
          "Complete the prior sections before attempting this one.",
        );
      }
    }
  }

  // Grade each question. We let MCQ run synchronously (string compare)
  // and only spend an LLM call on open questions.
  const submittedById = new Map(input.answers.map((a) => [a.questionId, a.answer]));
  const results: GradedQuestion[] = [];
  for (const q of section.questions) {
    const submitted = submittedById.get(q.id) ?? "";
    if (!submitted) {
      results.push({
        questionId: q.id,
        correct: false,
        feedback: "No answer submitted for this question.",
      });
      continue;
    }
    if (q.type === "mcq") {
      const correct = submitted.trim() === q.answer.trim();
      results.push({
        questionId: q.id,
        correct,
        feedback: correct
          ? "Correct."
          : `Not quite — the right answer is: "${q.answer}".`,
        expected: correct ? undefined : q.answer,
      });
      continue;
    }
    // open
    try {
      const graded = await gradeOpenAnswer(q.text, q.answer, submitted);
      results.push({
        questionId: q.id,
        correct: graded.correct,
        feedback: graded.feedback,
        expected: graded.correct ? undefined : q.answer,
      });
    } catch (err) {
      logger.error({ err, questionId: q.id }, "open-question grading failed");
      // Treat grader failure as soft-pass so the agent isn't stuck if
      // OpenRouter is misbehaving — admin can review later.
      results.push({
        questionId: q.id,
        correct: true,
        feedback: "Auto-grader unavailable; counted as correct. Admin can review.",
      });
    }
  }

  const passed = results.length > 0 && results.every((r) => r.correct);
  const correctCount = results.filter((r) => r.correct).length;
  const score = results.length
    ? Math.round((correctCount / results.length) * 100)
    : 0;

  // Upsert progress. Once passed, stay passed even on a worse retry.
  const existing = await prisma.progress.findUnique({
    where: { userId_sectionId: { userId, sectionId } },
  });

  // Persist not just the aggregate (status/score/attempts) but also the
  // raw answers and grader results, so:
  //   - the agent's UI can re-show what they typed last time when they
  //     revisit a passed section, and
  //   - admin can audit each agent's actual submissions.
  const lastAnswersBlob = input.answers.map((a) => ({
    questionId: a.questionId,
    answer: a.answer,
  }));

  await prisma.progress.upsert({
    where: { userId_sectionId: { userId, sectionId } },
    create: {
      userId,
      moduleId: section.moduleId,
      sectionId,
      status: passed ? "passed" : "failed",
      attempts: 1,
      score,
      lastAnswers: lastAnswersBlob,
      lastResults: results,
      lastAttempt: new Date(),
    },
    update: {
      status:
        existing?.status === "passed"
          ? "passed"
          : passed
            ? "passed"
            : "failed",
      attempts: { increment: 1 },
      score: Math.max(existing?.score ?? 0, score),
      lastAnswers: lastAnswersBlob,
      lastResults: results,
      lastAttempt: new Date(),
    },
  });

  return {
    passed,
    score,
    results,
  };
}

async function gradeOpenAnswer(
  questionText: string,
  expectedAnswer: string,
  submittedAnswer: string,
): Promise<{ correct: boolean; feedback: string }> {
  // Belt-and-braces: if the trainee's answer covers ≥80% of the meaningful
  // tokens in the expected answer, skip the LLM and auto-pass. Cheap, fast,
  // and immune to grader hallucinations like "your fact is wrong because my
  // priors disagree". Conservative threshold so genuinely thin answers still
  // fall through to the LLM for nuanced grading.
  const overlap = tokenOverlap(expectedAnswer, submittedAnswer);
  if (overlap >= 0.8) {
    return {
      correct: true,
      feedback: "Spot on — matches the expected answer.",
    };
  }

  const client = getOpenAI();
  const completion = await client.chat.completions.create({
    model: MODELS.chat,
    response_format: { type: "json_object" },
    temperature: 0.2,
    max_tokens: 200,
    messages: [
      {
        role: "system",
        content: `You grade open-ended answers from sales-training trainees.

The "Expected answer" provided to you is the ONLY source of truth. It comes from the
training material this trainee was given and supersedes any conflicting facts from your
own knowledge. If the Expected answer says "X is the case" and you happen to believe X
is wrong, the trainee is still correct when they say X. NEVER override the Expected
answer with your own priors — the trainee is being graded on whether they learned THIS
material, not whether the material matches your training data.

Reply with STRICT JSON: {"correct": boolean, "feedback": "one short sentence"}.

Grading rules:
- Be LENIENT on phrasing — if the trainee's answer captures the key point of the Expected
  answer, count it correct even if worded differently.
- Be STRICT on factual accuracy AGAINST the Expected answer — if they misquote a number,
  name, or fact that appears in the Expected answer, mark incorrect.
- If the trainee's answer matches the Expected answer's facts (numbers, names, claims),
  it is CORRECT. Do not invent a discrepancy by appealing to outside knowledge.
- Feedback: 1 short sentence. If correct, briefly affirm. If incorrect, point at what in
  the Expected answer they missed or contradicted (not your own priors), but keep it kind.`,
      },
      {
        role: "user",
        content: `Question: ${questionText}
Expected answer (source of truth): ${expectedAnswer}
Trainee's answer: ${submittedAnswer}

Grade the trainee's answer against the Expected answer ONLY.`,
      },
    ],
  });

  const content = completion.choices[0]?.message?.content;
  if (!content) throw new Error("Grader returned empty response");
  const parsed = JSON.parse(content);
  return {
    correct: Boolean(parsed?.correct),
    feedback:
      typeof parsed?.feedback === "string"
        ? parsed.feedback
        : "Graded.",
  };
}

/** Common English stopwords + filler that contribute no meaning to overlap. */
const STOPWORDS = new Set([
  "the", "and", "for", "but", "with", "that", "this", "from", "are", "was",
  "were", "have", "has", "had", "you", "your", "our", "their", "its", "his",
  "her", "they", "them", "into", "onto", "over", "under", "about", "than",
  "then", "also", "any", "all", "not", "off", "out", "via", "per",
]);

/**
 * Fraction of expected-answer content words that appear in submitted. 1.0 means
 * trainee covered every meaningful token; 0 means none. Punctuation stripped,
 * lowercased, short tokens (< 3 chars) and stopwords ignored so trivial filler
 * doesn't inflate the score.
 */
function tokenOverlap(expected: string, submitted: string): number {
  const e = tokenize(expected);
  if (e.size === 0) return 0;
  const s = tokenize(submitted);
  let hits = 0;
  for (const t of e) if (s.has(t)) hits++;
  return hits / e.size;
}

function tokenize(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^\w\s]/g, " ")
      .split(/\s+/)
      .filter((t) => t.length >= 3 && !STOPWORDS.has(t)),
  );
}

/* ---------- WhatsApp ping ---------- */

const PING_TEMPLATE_NAME = "motorola_ping";

/**
 * Sends an approved Meta utility template to this agent's phone, which
 * opens the 24-hour customer-service window so the bot can have a
 * free-form conversation. Flips whatsappOptIn=true on the User row.
 *
 * The template must already be approved by Meta — see setup.md §2.
 */
export async function pingUserOnWhatsApp(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw Errors.NotFound("User not found");
  if (user.status === "CLOSED") throw Errors.AccountClosed();

  const credsConfigured =
    Boolean(env.WHATSAPP_PHONE_ID) && Boolean(env.WHATSAPP_TOKEN);

  if (!credsConfigured) {
    logger.info(
      { userId, phone: user.phone, channel: "console-fallback" },
      "📱 Ping me — no Meta creds, would have sent template",
    );
  } else {
    await sendApprovedTemplate(user.phone, {
      templateName: PING_TEMPLATE_NAME,
      languageCode: "en",
      bodyParams: [user.name],
    });
  }

  // Flip the opt-in flag so admin reports show who's been pinged.
  if (!user.whatsappOptIn) {
    await prisma.user.update({
      where: { id: userId },
      data: { whatsappOptIn: true },
    });
  }

  return { ok: true, dispatched: credsConfigured };
}
