import type { Request, Response, NextFunction } from "express";
import { prisma } from "../../config/prisma";
import { ChatRequestDto } from "./chat.dto";
import { chat } from "./rag.service";

/**
 * Internal-only endpoint used by:
 *   - admin /admin/chat-test debug page (admin role)
 *   - WhatsApp webhook (after the worker has resolved the user)
 *
 * For now any authenticated role can hit it; in production we'd add a
 * service token for the WhatsApp worker to skip the cookie auth.
 *
 * Conversation key: we use req.user.sub for BOTH admins and users — the
 * ChatMessage.userId column has no FK constraint, so admin IDs and User
 * IDs coexist fine. Each caller gets their own chat thread, which is
 * what makes pronoun resolution ("does IT support 4k") work — the
 * classifier needs the recent turns to rewrite into a standalone query.
 */
export async function postChat(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const input = ChatRequestDto.parse(req.body);
    const sessionId = req.user?.sub ?? null;
    const result = await chat({
      message: input.message,
      channel: input.channel,
      userId: sessionId,
      productHintOverride: input.productHintOverride,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

/**
 * Wipe the caller's ChatMessage history so the next message starts a
 * fresh conversation context. Used by the admin chat-test "Clear"
 * button, but works for any caller.
 */
export async function clearChat(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const sessionId = req.user?.sub;
    if (!sessionId) {
      res.json({ ok: true, deleted: 0 });
      return;
    }
    const result = await prisma.chatMessage.deleteMany({
      where: { userId: sessionId },
    });
    res.json({ ok: true, deleted: result.count });
  } catch (err) {
    next(err);
  }
}
