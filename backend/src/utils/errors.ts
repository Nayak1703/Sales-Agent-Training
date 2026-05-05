/**
 * Thrown anywhere in service/controller code to produce a structured 4xx/5xx response.
 * The error handler middleware translates this into JSON `{ code, message }`.
 */
export class AppError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status: number = 400,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export const Errors = {
  Unauthorized: (msg = "Unauthorized") => new AppError("UNAUTHORIZED", msg, 401),
  Forbidden: (msg = "Forbidden") => new AppError("FORBIDDEN", msg, 403),
  NotFound: (msg = "Not found") => new AppError("NOT_FOUND", msg, 404),
  BadRequest: (msg = "Bad request", details?: unknown) =>
    new AppError("BAD_REQUEST", msg, 400, details),
  Conflict: (msg = "Conflict") => new AppError("CONFLICT", msg, 409),
  RateLimited: (msg = "Too many requests") =>
    new AppError("RATE_LIMITED", msg, 429),
  AccountClosed: () =>
    new AppError("ACCOUNT_CLOSED", "This account has been closed.", 403),
};
