import { RateLimiterRedis } from "rate-limiter-flexible";
import { redis } from "../../config/redis";

/**
 * Two-tier rate limit on /auth/user/request-otp, keyed by phone number.
 *
 * Why two tiers: the per-minute limit stops accidental double-clicks and
 * naive scripts; the per-hour limit caps SMS spend even if an attacker
 * cycles through phones. Both share the same backing Redis but distinct
 * key prefixes.
 */
export const otpLimiterPerMinute = new RateLimiterRedis({
  storeClient: redis,
  keyPrefix: "rl:otp:m",
  points: 1,
  duration: 60,
});

export const otpLimiterPerHour = new RateLimiterRedis({
  storeClient: redis,
  keyPrefix: "rl:otp:h",
  points: 5,
  duration: 60 * 60,
});
