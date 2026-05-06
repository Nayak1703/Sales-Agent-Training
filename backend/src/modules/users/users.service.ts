import { Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { Errors } from "../../utils/errors";
import type { CreateUserInput, ListUsersInput } from "./users.dto";

export async function listUsers(opts: ListUsersInput) {
  const where: Prisma.UserWhereInput = {};

  if (opts.q) {
    where.OR = [
      { name: { contains: opts.q, mode: "insensitive" } },
      { phone: { contains: opts.q } },
      { email: { contains: opts.q, mode: "insensitive" } },
      { city: { contains: opts.q, mode: "insensitive" } },
      { storeId: { contains: opts.q, mode: "insensitive" } },
    ];
  }
  if (opts.status !== "all") where.status = opts.status;

  const [items, total] = await Promise.all([
    prisma.user.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (opts.page - 1) * opts.pageSize,
      take: opts.pageSize,
    }),
    prisma.user.count({ where }),
  ]);

  return {
    items,
    total,
    page: opts.page,
    pageSize: opts.pageSize,
    totalPages: Math.max(1, Math.ceil(total / opts.pageSize)),
  };
}

export async function createUser(input: CreateUserInput) {
  // Pre-check uniqueness so we can return a clean 409 instead of a Prisma P2002.
  const [byPhone, byEmail] = await Promise.all([
    prisma.user.findUnique({ where: { phone: input.phone } }),
    prisma.user.findUnique({ where: { email: input.email } }),
  ]);
  if (byPhone) throw Errors.Conflict(`Phone ${input.phone} is already registered`);
  if (byEmail) throw Errors.Conflict(`Email ${input.email} is already registered`);

  return prisma.user.create({ data: input });
}

export async function getUser(id: string) {
  const user = await prisma.user.findUnique({ where: { id } });
  if (!user) throw Errors.NotFound("User not found");
  return user;
}

export async function closeUser(id: string) {
  const user = await getUser(id);
  if (user.status === "CLOSED") return user;
  return prisma.user.update({ where: { id }, data: { status: "CLOSED" } });
}

export async function reopenUser(id: string) {
  const user = await getUser(id);
  if (user.status === "ACTIVE") return user;
  return prisma.user.update({ where: { id }, data: { status: "ACTIVE" } });
}

/**
 * Returns this user's training progress across every published module:
 * each module → list of sections → status, score, attempts, the answers
 * they submitted, and the per-question grading verdict.
 *
 * Admin uses this on /admin/users/[id]/progress to audit individual
 * trainees and spot which sections / questions are tripping them up.
 */
export async function getUserTrainingProgress(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw Errors.NotFound("User not found");

  const modules = await prisma.trainingModule.findMany({
    where: { isPublished: true },
    orderBy: { createdAt: "desc" },
    include: {
      sections: {
        orderBy: { order: "asc" },
        include: { questions: { orderBy: { id: "asc" } } },
      },
    },
  });

  const progress = await prisma.progress.findMany({
    where: { userId, moduleId: { in: modules.map((m) => m.id) } },
  });
  const progressBySection = new Map(progress.map((p) => [p.sectionId, p]));

  return {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      city: user.city,
      state: user.state,
      storeId: user.storeId,
      status: user.status,
    },
    modules: modules.map((m) => {
      const sectionsWithProgress = m.sections.map((s) => {
        const p = progressBySection.get(s.id);
        return {
          id: s.id,
          order: s.order,
          title: s.title,
          questions: s.questions.map((q) => ({
            id: q.id,
            type: q.type,
            text: q.text,
            options: q.options,
            answer: q.answer, // admin sees the correct answer for context
          })),
          progress: p
            ? {
                status: p.status,
                score: p.score,
                attempts: p.attempts,
                lastAttempt: p.lastAttempt,
                lastAnswers: p.lastAnswers,
                lastResults: p.lastResults,
              }
            : null,
        };
      });
      const passed = sectionsWithProgress.filter(
        (s) => s.progress?.status === "passed",
      ).length;
      return {
        id: m.id,
        title: m.title,
        productName: m.productName,
        modelName: m.modelName,
        category: m.category,
        sections: sectionsWithProgress,
        completedSections: passed,
        totalSections: sectionsWithProgress.length,
        completed: passed >= sectionsWithProgress.length && sectionsWithProgress.length > 0,
      };
    }),
  };
}
