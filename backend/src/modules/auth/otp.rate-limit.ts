import { RateLimiterRedis } from "rate-limiter-flexible";
import { redis } from "../../config/redis";

/**
 * Two-tier rate limit on /auth/user/request-otp, keyed by phone number.
 *
 * Why two tiers: the per-minute limit stops accidental double-clicks and
 * naive scripts; the per-hour limit caps SMS spend even if an attacker
 * cycles through phones. Both share the same backing Redis but distinct
 * key prefixes.
 *
 * NOTE: this is consumed only AFTER we've verified the phone belongs to
 * a real, active user (see auth.service.ts). Typos do not burn budget.
 */
export const otpLimiterPerMinute = new RateLimiterRedis({
  storeClient: redis,
  keyPrefix: "rl:otp:m",
  points: 3, // generous enough for "didn't see the OTP, try again" without abuse risk.
  duration: 60,
});

export const otpLimiterPerHour = new RateLimiterRedis({
  storeClient: redis,
  keyPrefix: "rl:otp:h",
  points: 10,
  duration: 60 * 60,
});
