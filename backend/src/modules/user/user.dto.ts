import { z } from "zod";

export const SubmitAttemptDto = z.object({
  answers: z
    .array(
      z.object({
        questionId: z.string().uuid(),
        answer: z.string().trim().min(1).max(2000),
      }),
    )
    .min(1)
    .max(10),
});

export type SubmitAttemptInput = z.infer<typeof SubmitAttemptDto>;
