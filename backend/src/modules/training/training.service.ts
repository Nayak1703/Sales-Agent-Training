import { Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { Errors } from "../../utils/errors";
import type {
  CreateModuleInput,
  UpdateModuleInput,
  ListModulesInput,
  CreateSectionInput,
  UpdateSectionInput,
  CreateQuestionInput,
} from "./training.dto";

/* ---------- Modules ---------- */

export async function listModules(opts: ListModulesInput) {
  const where: Prisma.TrainingModuleWhereInput = {};

  if (opts.q) {
    where.OR = [
      { title: { contains: opts.q, mode: "insensitive" } },
      { productName: { contains: opts.q, mode: "insensitive" } },
      { modelName: { contains: opts.q, mode: "insensitive" } },
      { category: { contains: opts.q, mode: "insensitive" } },
    ];
  }
  if (opts.status === "published") where.isPublished = true;
  else if (opts.status === "draft") where.isPublished = false;

  const [items, total] = await Promise.all([
    prisma.trainingModule.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (opts.page - 1) * opts.pageSize,
      take: opts.pageSize,
      include: {
        _count: { select: { sections: true, sources: true } },
      },
    }),
    prisma.trainingModule.count({ where }),
  ]);

  return {
    items,
    total,
    page: opts.page,
    pageSize: opts.pageSize,
    totalPages: Math.max(1, Math.ceil(total / opts.pageSize)),
  };
}

export async function createModule(input: CreateModuleInput) {
  return prisma.trainingModule.create({ data: input });
}

export async function getModule(id: string) {
  const module = await prisma.trainingModule.findUnique({
    where: { id },
    include: {
      sections: {
        orderBy: { order: "asc" },
        include: { questions: { orderBy: { id: "asc" } } },
      },
      sources: { orderBy: { createdAt: "desc" } },
    },
  });
  if (!module) throw Errors.NotFound("Module not found");
  return module;
}

export async function updateModule(id: string, input: UpdateModuleInput) {
  await ensureModule(id);
  return prisma.trainingModule.update({ where: { id }, data: input });
}

export async function deleteModule(id: string) {
  await ensureModule(id);
  await prisma.trainingModule.delete({ where: { id } });
  return { ok: true };
}

export async function setPublished(id: string, isPublished: boolean) {
  await ensureModule(id);
  return prisma.trainingModule.update({
    where: { id },
    data: { isPublished },
  });
}

/* ---------- Sections ---------- */

export async function addSection(moduleId: string, input: CreateSectionInput) {
  await ensureModule(moduleId);
  // Auto-assign next order if caller didn't specify.
  let { order } = input;
  if (order === undefined) {
    const max = await prisma.section.aggregate({
      where: { moduleId },
      _max: { order: true },
    });
    order = (max._max.order ?? -1) + 1;
  }
  return prisma.section.create({
    data: {
      moduleId,
      title: input.title,
      body: input.body ?? "",
      order,
      videoUrl: input.videoUrl ?? null,
      imageUrl: input.imageUrl ?? null,
      externalLinks: input.externalLinks ?? [],
    },
  });
}

export async function updateSection(id: string, input: UpdateSectionInput) {
  await ensureSection(id);
  // Build a Prisma-compatible patch by including only provided fields.
  const data: Prisma.SectionUpdateInput = {};
  if (input.title !== undefined) data.title = input.title;
  if (input.body !== undefined) data.body = input.body;
  if (input.order !== undefined) data.order = input.order;
  if (input.videoUrl !== undefined) data.videoUrl = input.videoUrl;
  if (input.imageUrl !== undefined) data.imageUrl = input.imageUrl;
  if (input.externalLinks !== undefined) data.externalLinks = input.externalLinks;
  return prisma.section.update({ where: { id }, data });
}

export async function deleteSection(id: string) {
  await ensureSection(id);
  await prisma.section.delete({ where: { id } });
  return { ok: true };
}

/* ---------- Questions ---------- */

export async function addQuestion(sectionId: string, input: CreateQuestionInput) {
  await ensureSection(sectionId);
  return prisma.question.create({
    data: {
      sectionId,
      text: input.text,
      type: input.type,
      options: input.type === "mcq" ? (input.options ?? []) : Prisma.JsonNull,
      answer: input.answer,
    },
  });
}

export async function updateQuestion(id: string, input: CreateQuestionInput) {
  const q = await prisma.question.findUnique({ where: { id } });
  if (!q) throw Errors.NotFound("Question not found");
  return prisma.question.update({
    where: { id },
    data: {
      text: input.text,
      type: input.type,
      options: input.type === "mcq" ? (input.options ?? []) : Prisma.JsonNull,
      answer: input.answer,
    },
  });
}

export async function deleteQuestion(id: string) {
  const q = await prisma.question.findUnique({ where: { id } });
  if (!q) throw Errors.NotFound("Question not found");
  await prisma.question.delete({ where: { id } });
  return { ok: true };
}

/* ---------- helpers ---------- */

async function ensureModule(id: string) {
  const m = await prisma.trainingModule.findUnique({ where: { id } });
  if (!m) throw Errors.NotFound("Module not found");
  return m;
}

async function ensureSection(id: string) {
  const s = await prisma.section.findUnique({ where: { id } });
  if (!s) throw Errors.NotFound("Section not found");
  return s;
}
