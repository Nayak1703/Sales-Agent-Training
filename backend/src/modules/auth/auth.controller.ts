import type { Request, Response, NextFunction } from "express";
import { AdminLoginDto, RequestOtpDto, VerifyOtpDto } from "./auth.dto";
import * as authService from "./auth.service";
import { env } from "../../config/env";

const COOKIE_NAME = "auth_token";
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

function setAuthCookie(res: Response, token: string) {
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    // Browser cookies across origins (Vercel <-> EC2) need sameSite=none + secure in prod.
    sameSite: env.NODE_ENV === "production" ? "none" : "lax",
    maxAge: ONE_DAY_MS,
    path: "/",
    ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}),
  });
}

function clearAuthCookie(res: Response) {
  res.clearCookie(COOKIE_NAME, { path: "/" });
}

export async function adminLogin(req: Request, res: Response, next: NextFunction) {
  try {
    const { email, password } = AdminLoginDto.parse(req.body);
    const { token, admin } = await authService.loginAdmin(email, password);
    setAuthCookie(res, token);
    res.json({ admin });
  } catch (err) {
    next(err);
  }
}

export async function requestOtp(req: Request, res: Response, next: NextFunction) {
  try {
    const { phone } = RequestOtpDto.parse(req.body);
    const result = await authService.requestUserOtp(phone);
    // The service returns devCode whenever Twilio isn't configured (any
    // env). Pass it through so the frontend can show it on-screen — without
    // this, a Twilio-less deployment would be unreachable.
    if (result?.devCode) {
      res.json({ ok: true, devCode: result.devCode });
    } else {
      res.json({ ok: true });
    }
  } catch (err) {
    next(err);
  }
}

export async function verifyOtp(req: Request, res: Response, next: NextFunction) {
  try {
    const { phone, code } = VerifyOtpDto.parse(req.body);
    const { token, user } = await authService.verifyUserOtp(phone, code);
    setAuthCookie(res, token);
    res.json({ user });
  } catch (err) {
    next(err);
  }
}

export async function me(req: Request, res: Response) {
  res.json({ user: req.user });
}

export function logout(_req: Request, res: Response) {
  clearAuthCookie(res);
  res.json({ ok: true });
}
