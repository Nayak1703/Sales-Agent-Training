import { prisma } from "../../config/prisma";
import { redis } from "../../config/redis";
import { logger } from "../../utils/logger";
import { chat } from "../chat/rag.service";
import { sendText } from "./whatsapp.client";
import {
  whatsappChatQueue,
  type WhatsAppChatJob,
} from "./whatsapp.queue";
import type { IncomingMessage } from "./whatsapp.dto";

const IDEMPOTENCY_TTL_SECONDS = 24 * 60 * 60;
const idempotencyKey = (wamid: string) => `wa:msg:${wamid}`;

/**
 * Inbound webhook handler. Returns whatever 200-OK status text Meta wants
 * (we don't actually need to return anything specific — they just need a
 * 200 within ~5s or they'll retry).
 *
 * Critical paths:
 * 1) Idempotency: Meta retries aggressively. We Redis-SETNX on the wamid
 *    so the same message is never processed twice.
 * 2) User lookup: by phone (E.164 with leading "+"). Unregistered or
 *    closed accounts get a polite "not authorised" reply.
 * 3) Image / audio / button messages: we politely decline (Phase 2).
 * 4) Text messages: enqueue to BullMQ → worker calls RAG → sends reply.
 *
 * Non-text messages still get an immediate response so the user knows we
 * received them.
 */
export async function handleInboundMessage(
  msg: IncomingMessage,
): Promise<void> {
  // 1. Idempotency
  const isFresh = await redis.set(
    idempotencyKey(msg.id),
    "1",
    "EX",
    IDEMPOTENCY_TTL_SECONDS,
    "NX",
  );
  if (isFresh !== "OK") {
    logger.info({ wamid: msg.id }, "WhatsApp duplicate — skipping");
    return;
  }

  const phone = msg.from.startsWith("+") ? msg.from : `+${msg.from}`;

  // 2. Resolve user
  const user = await prisma.user.findUnique({ where: { phone } });
  if (!user) {
    await sendText(
      phone,
      "This number is not registered with Motorola Sales Training. Please contact your admin to add you.",
    );
    return;
  }
  if (user.status === "CLOSED") {
    await sendText(
      phone,
      "Your account has been closed. Please contact your admin if this is a mistake.",
    );
    return;
  }

  // 3. Non-text messages (image, audio, video, document, button, interactive, etc)
  if (msg.type !== "text" || !msg.text?.body) {
    await sendText(
      phone,
      "I can only answer text questions right now. Please type your question — about a product feature, a customer objection, or anything from your training material.",
    );
    return;
  }

  // 4. Enqueue for the worker. Meta's webhook needs us to return fast.
  const jobData: WhatsAppChatJob = {
    messageId: msg.id,
    phone,
    userId: user.id,
    text: msg.text.body,
  };
  await whatsappChatQueue.add("reply", jobData);
  logger.info(
    { wamid: msg.id, phone, userId: user.id },
    "WhatsApp message queued for RAG reply",
  );
}

/**
 * Worker entry point. Runs the RAG pipeline → sends the reply via Graph.
 * Errors thrown here trigger BullMQ's retry policy (3 attempts, exp
 * backoff). After the budget, the failure lands in the dead-letter list
 * for manual review.
 */
export async function processWhatsAppChatJob(
  job: WhatsAppChatJob,
): Promise<void> {
  const result = await chat({
    message: job.text,
    userId: job.userId,
    channel: "whatsapp",
  });

  await sendText(job.phone, result.reply);
}
