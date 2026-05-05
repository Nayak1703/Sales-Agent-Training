import type { ErrorRequestHandler, Request, Response, NextFunction } from "express";
import { ZodError } from "zod";
import { AppError } from "../utils/errors";
import { logger } from "../utils/logger";

export const errorHandler: ErrorRequestHandler = (
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
) => {
  if (err instanceof AppError) {
    res.status(err.status).json({
      code: err.code,
      message: err.message,
      ...(err.details ? { details: err.details } : {}),
    });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      code: "VALIDATION_ERROR",
      message: "Invalid request data",
      details: err.flatten().fieldErrors,
    });
    return;
  }

  logger.error({ err }, "unhandled error");
  res.status(500).json({
    code: "INTERNAL_ERROR",
    message: "Internal Server Error",
  });
};

export const notFoundHandler = (_req: Request, res: Response) => {
  res.status(404).json({ code: "NOT_FOUND", message: "Route not found" });
};
