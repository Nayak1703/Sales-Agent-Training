import jwt, { type SignOptions } from "jsonwebtoken";
import { env } from "../config/env";

export type Role = "admin" | "user";

export type JwtPayload = {
  sub: string;
  role: Role;
};

export function signJwt(payload: JwtPayload): string {
  const opts: SignOptions = { expiresIn: env.JWT_EXPIRES_IN as SignOptions["expiresIn"] };
  return jwt.sign(payload, env.JWT_SECRET, opts);
}

/** Throws on invalid/expired token. Caller should map to AppError. */
export function verifyJwt(token: string): JwtPayload {
  const decoded = jwt.verify(token, env.JWT_SECRET);
  if (typeof decoded !== "object" || decoded === null) {
    throw new Error("Invalid token payload");
  }
  const { sub, role } = decoded as JwtPayload;
  if (typeof sub !== "string" || (role !== "admin" && role !== "user")) {
    throw new Error("Invalid token payload");
  }
  return { sub, role };
}
