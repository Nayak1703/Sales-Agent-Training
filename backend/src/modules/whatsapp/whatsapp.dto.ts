import { z } from "zod";

/**
 * Subset of Meta's WhatsApp Cloud API webhook payload that we actually
 * care about. Meta's full schema includes statuses, errors, button replies
 * etc. — those we ignore for MVP (we just want inbound text messages).
 */
const WhatsAppMessage = z.object({
  id: z.string(), // wamid.xxx — used for idempotency
  from: z.string(), // digits only, no +
  type: z.string(), // "text" | "image" | "audio" | ...
  timestamp: z.string().optional(),
  text: z
    .object({
      body: z.string(),
    })
    .optional(),
  // We accept other types but only handle "text" for MVP.
});

export const WhatsAppWebhookBody = z.object({
  object: z.string().optional(),
  entry: z
    .array(
      z.object({
        id: z.string().optional(),
        changes: z
          .array(
            z.object({
              field: z.string().optional(),
              value: z.object({
                messaging_product: z.string().optional(),
                metadata: z
                  .object({
                    phone_number_id: z.string().optional(),
                    display_phone_number: z.string().optional(),
                  })
                  .optional(),
                messages: z.array(WhatsAppMessage).optional(),
                statuses: z.array(z.unknown()).optional(),
              }),
            }),
          )
          .optional(),
      }),
    )
    .optional(),
});

export type IncomingMessage = z.infer<typeof WhatsAppMessage>;
