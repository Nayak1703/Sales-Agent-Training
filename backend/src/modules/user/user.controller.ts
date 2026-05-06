import type { Request, Response, NextFunction } from "express";
import * as svc from "./user.service";
import { SubmitAttemptDto } from "./user.dto";
import { Errors } from "../../utils/errors";

function requireUserId(req: Request): string {
  if (!req.user || req.user.role !== "user") {
    throw Errors.Forbidden("Sales-agent role required");
  }
  return req.user.sub;
}

export async function listMyModules(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const userId = requireUserId(req);
    const items = await svc.listUserModules(userId);
    res.json({ items });
  } catch (err) {
    next(err);
  }
}

export async function getModule(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const userId = requireUserId(req);
    const data = await svc.getModuleForUser(userId, req.params.id);
    res.json(data);
  } catch (err) {
    next(err);
  }
}

export async function attemptSection(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const userId = requireUserId(req);
    const input = SubmitAttemptDto.parse(req.body);
    const result = await svc.attemptSection(userId, req.params.id, input);
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function pingMe(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const userId = requireUserId(req);
    const result = await svc.pingUserOnWhatsApp(userId);
    res.json(result);
  } catch (err) {
    next(err);
  }
}
