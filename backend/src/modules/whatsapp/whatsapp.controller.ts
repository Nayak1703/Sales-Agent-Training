import type { Request, Response } from "express";
import { env } from "../../config/env";
import { logger } from "../../utils/logger";
import { WhatsAppWebhookBody } from "./whatsapp.dto";
import { handleInboundMessage } from "./whatsapp.service";

/**
 * Meta sends a GET to verify our webhook on first registration:
 *   /webhook?hub.mode=subscribe&hub.verify_token=<ours>&hub.challenge=<random>
 * We must respond 200 with the body == hub.challenge if the token matches.
 *
 * If verify token doesn't match, we 403. (Don't 200 with a wrong-token
 * marker — Meta requires raw challenge echo.)
 */
export function verifyWebhook(req: Request, res: Response) {
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];

  if (
    mode === "subscribe" &&
    typeof token === "string" &&
    token === env.WHATSAPP_VERIFY_TOKEN
  ) {
    logger.info("WhatsApp webhook verified");
    res.status(200).send(typeof challenge === "string" ? challenge : "");
    return;
  }

  logger.warn(
    { mode, tokenMatches: token === env.WHATSAPP_VERIFY_TOKEN },
    "WhatsApp webhook verification failed",
  );
  res.sendStatus(403);
}

/**
 * Meta posts every inbound message + status update here. We MUST 200 fast
 * (~5s budget) — anything heavier is enqueued and handled async.
 *
 * This route is public-facing (Meta can't carry our cookie). Light defence:
 *   - The verify token gates the GET above.
 *   - Phase 2 should add X-Hub-Signature-256 HMAC verification using the
 *     App Secret. Skipping for MVP since the worst case is a curl-able
 *     endpoint that drops messages onto our queue keyed by wamid (which
 *     gets idempotency-deduped anyway).
 */
export async function receiveWebhook(req: Request, res: Response) {
  // Always 200 first, then process. Even on parse error, we don't want
  // Meta to retry a bad payload forever — log and move on.
  res.sendStatus(200);

  const parsed = WhatsAppWebhookBody.safeParse(req.body);
  if (!parsed.success) {
    logger.warn({ err: parsed.error.flatten() }, "WhatsApp webhook bad shape");
    return;
  }

  const messages =
    parsed.data.entry?.flatMap(
      (e) => e.changes?.flatMap((c) => c.value.messages ?? []) ?? [],
    ) ?? [];

  if (messages.length === 0) {
    // Status updates / read receipts / etc. Not interesting for the bot.
    return;
  }

  // Handle each message independently — one bad message shouldn't kill
  // a batch (Meta sometimes batches multiple messages per webhook hit).
  for (const msg of messages) {
    try {
      await handleInboundMessage(msg);
    } catch (err) {
      logger.error(
        { err: (err as Error).message, wamid: msg.id },
        "WhatsApp inbound handler failed",
      );
    }
  }
}
