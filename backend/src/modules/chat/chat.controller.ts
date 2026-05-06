import type { Request, Response, NextFunction } from "express";
import { ChatRequestDto } from "./chat.dto";
import { chat } from "./rag.service";

/**
 * Internal-only endpoint used by:
 *   - admin /admin/chat-test debug page (admin role)
 *   - WhatsApp webhook (after the worker has resolved the user)
 *
 * For now any authenticated role can hit it; in production we'd add a
 * service token for the WhatsApp worker to skip the cookie auth.
 */
export async function postChat(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const input = ChatRequestDto.parse(req.body);
    const userId = req.user?.role === "user" ? req.user.sub : null;
    const result = await chat({
      message: input.message,
      channel: input.channel,
      userId,
      productHintOverride: input.productHintOverride,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}
