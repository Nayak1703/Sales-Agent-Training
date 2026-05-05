import type { Request, Response, NextFunction } from "express";
import { verifyJwt, type JwtPayload, type Role } from "../utils/jwt";
import { Errors } from "../utils/errors";

declare module "express-serve-static-core" {
  interface Request {
    user?: JwtPayload;
  }
}

const COOKIE_NAME = "auth_token";

function extractToken(req: Request): string | null {
  // Prefer cookie (browser flow), fall back to Authorization header (CLI/scripts).
  const fromCookie = req.cookies?.[COOKIE_NAME];
  if (typeof fromCookie === "string" && fromCookie.length > 0) return fromCookie;

  const auth = req.headers.authorization;
  if (auth?.startsWith("Bearer ")) return auth.slice(7).trim();

  return null;
}

export function requireAuth(role?: Role) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const token = extractToken(req);
    if (!token) return next(Errors.Unauthorized("Missing auth token"));

    let payload: JwtPayload;
    try {
      payload = verifyJwt(token);
    } catch {
      return next(Errors.Unauthorized("Invalid or expired token"));
    }

    if (role && payload.role !== role) {
      return next(Errors.Forbidden(`This endpoint requires role: ${role}`));
    }

    req.user = payload;
    next();
  };
}
