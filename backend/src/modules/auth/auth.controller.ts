import type { Request, Response, NextFunction } from "express";
import { AdminLoginDto, RequestOtpDto, VerifyOtpDto } from "./auth.dto";
import * as authService from "./auth.service";
import { otpLimiterPerHour, otpLimiterPerMinute } from "./otp.rate-limit";
import { Errors } from "../../utils/errors";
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
    try {
      await otpLimiterPerMinute.consume(phone);
      await otpLimiterPerHour.consume(phone);
    } catch {
      throw Errors.RateLimited(
        "Too many OTP requests for this number. Please wait a minute and try again.",
      );
    }
    await authService.requestUserOtp(phone);
    res.json({ ok: true });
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
