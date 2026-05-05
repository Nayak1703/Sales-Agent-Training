import { z } from "zod";

/* ----- Modules ----- */

export const CreateModuleDto = z.object({
  title: z.string().trim().min(2).max(120),
  productName: z.string().trim().min(2).max(120),
  modelName: z.string().trim().min(2).max(120),
  category: z.string().trim().min(2).max(60),
  description: z.string().trim().max(2000).default(""),
});

export const UpdateModuleDto = CreateModuleDto.partial();

export const PublishModuleDto = z.object({
  isPublished: z.boolean(),
});

export const ListModulesQuery = z.object({
  q: z.string().trim().optional(),
  status: z.enum(["all", "published", "draft"]).default("all"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

/* ----- Sections ----- */

const externalLinkSchema = z.object({
  label: z.string().trim().min(1).max(120),
  url: z.string().url(),
});

export const CreateSectionDto = z.object({
  title: z.string().trim().min(2).max(200),
  body: z.string().trim().max(20_000).default(""),
  order: z.coerce.number().int().min(0).optional(),
  videoUrl: z.string().url().nullable().optional(),
  imageUrl: z.string().url().nullable().optional(),
  externalLinks: z.array(externalLinkSchema).default([]),
});

export const UpdateSectionDto = CreateSectionDto.partial();

/* ----- Questions ----- */

// MCQ requires options array; "open" is a free-form expected answer.
// We validate via superRefine so the error messages stay clean.
export const CreateQuestionDto = z
  .object({
    type: z.enum(["mcq", "open"]),
    text: z.string().trim().min(2).max(1000),
    answer: z.string().trim().min(1).max(2000),
    options: z.array(z.string().trim().min(1).max(200)).optional(),
  })
  .superRefine((val, ctx) => {
    if (val.type !== "mcq") return;
    if (!val.options || val.options.length < 2) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["options"],
        message: "MCQ requires at least 2 options",
      });
      return;
    }
    if (val.options.length > 8) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["options"],
        message: "MCQ supports at most 8 options",
      });
    }
    if (!val.options.includes(val.answer)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["answer"],
        message: "Answer must exactly match one of the options",
      });
    }
  });

/* ----- inferred types ----- */

export type CreateModuleInput = z.infer<typeof CreateModuleDto>;
export type UpdateModuleInput = z.infer<typeof UpdateModuleDto>;
export type ListModulesInput = z.infer<typeof ListModulesQuery>;
export type CreateSectionInput = z.infer<typeof CreateSectionDto>;
export type UpdateSectionInput = z.infer<typeof UpdateSectionDto>;
export type CreateQuestionInput = z.infer<typeof CreateQuestionDto>;
