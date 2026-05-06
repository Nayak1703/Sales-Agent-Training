import { z } from "zod";

export const ChatRequestDto = z.object({
  message: z.string().trim().min(1).max(2000),
  channel: z.enum(["web", "whatsapp"]).default("web"),
  productHintOverride: z.string().trim().max(120).optional(),
});

export type ChatRequestInput = z.infer<typeof ChatRequestDto>;
