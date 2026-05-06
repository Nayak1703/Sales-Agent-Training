import type { Request, Response, NextFunction } from "express";
import { CreateUserDto, ListUsersQuery } from "./users.dto";
import * as svc from "./users.service";

export async function listUsers(req: Request, res: Response, next: NextFunction) {
  try {
    const query = ListUsersQuery.parse(req.query);
    const result = await svc.listUsers(query);
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function createUser(req: Request, res: Response, next: NextFunction) {
  try {
    const input = CreateUserDto.parse(req.body);
    const user = await svc.createUser(input);
    res.status(201).json({ user });
  } catch (err) {
    next(err);
  }
}

export async function getUser(req: Request, res: Response, next: NextFunction) {
  try {
    const user = await svc.getUser(req.params.id);
    res.json({ user });
  } catch (err) {
    next(err);
  }
}

export async function closeUser(req: Request, res: Response, next: NextFunction) {
  try {
    const user = await svc.closeUser(req.params.id);
    res.json({ user });
  } catch (err) {
    next(err);
  }
}

export async function reopenUser(req: Request, res: Response, next: NextFunction) {
  try {
    const user = await svc.reopenUser(req.params.id);
    res.json({ user });
  } catch (err) {
    next(err);
  }
}

export async function getUserProgress(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const data = await svc.getUserTrainingProgress(req.params.id);
    res.json(data);
  } catch (err) {
    next(err);
  }
}
