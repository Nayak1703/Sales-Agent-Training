import { z } from "zod";

export const AddTextSourceDto = z.object({
  rawText: z.string().trim().min(20).max(50_000),
});

export const AddLinkSourceDto = z.object({
  url: z.string().url(),
});
