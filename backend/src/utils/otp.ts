import { randomInt } from "node:crypto";
import bcrypt from "bcryptjs";
import { redis } from "../config/redis";
import { env } from "../config/env";
import { logger } from "./logger";

const OTP_TTL_SECONDS = 10 * 60; // 10 minutes
const OTP_LENGTH = 6;
const otpKey = (phone: string) => `otp:${phone}`;

export function generateOtp(): string {
  return randomInt(0, 1_000_000).toString().padStart(OTP_LENGTH, "0");
}

/**
 * Generate, persist, and dispatch an OTP for a phone number.
 *
 * Persistence: hashed (bcrypt), in Redis, with a 10-minute TTL. We do NOT
 * keep a row per OTP in Postgres — OTPs are inherently ephemeral, and a
 * row-per-request approach grows the DB indefinitely with dead data. The
 * Redis SET below also overwrites any prior unused code for the same phone,
 * which is the same "invalidate previous on new request" semantic we had
 * before, but for free.
 *
 * Dispatch:
 *   - Twilio (if env credentials present) — Phase 2 wiring.
 *   - Console fallback — printed via the structured logger.
 *
 * Return value: the raw `devCode` is returned whenever Twilio is NOT
 * configured, so the frontend can show it on-screen. Without it, a
 * Twilio-less deployment would be unreachable. As soon as real Twilio
 * creds are present, devCode is dropped from the response.
 */
export async function createAndSendOtp(phone: string): Promise<{ devCode?: string }> {
  const code = generateOtp();
  const codeHash = await bcrypt.hash(code, 10);

  await redis.set(otpKey(phone), codeHash, "EX", OTP_TTL_SECONDS);

  await dispatchOtp(phone, code);

  return hasTwilio() ? {} : { devCode: code };
}

function hasTwilio(): boolean {
  return Boolean(
    env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN && env.TWILIO_VERIFY_SID,
  );
}

async function dispatchOtp(phone: string, code: string) {
  if (!hasTwilio()) {
    logger.info(
      { phone, code, channel: "console-fallback" },
      `🔐 OTP — phone=${phone} code=${code} (no Twilio configured)`,
    );
    return;
  }

  // TODO(phase-2): wire Twilio Programmable SMS or Verify here.
  // For now, fall back to logging even if Twilio is configured, so we don't
  // accidentally bill calls during local development.
  logger.warn(
    { phone, code },
    "Twilio creds detected but real SMS dispatch is not wired yet — logging code instead",
  );
}

/**
 * Returns true iff the active OTP for `phone` matches `code`. Consumes
 * the key (single-use) on success. The 10-minute TTL handles expiry.
 */
export async function verifyOtp(phone: string, code: string): Promise<boolean> {
  const key = otpKey(phone);
  const codeHash = await redis.get(key);
  if (!codeHash) return false;

  const ok = await bcrypt.compare(code, codeHash);
  if (!ok) return false;

  await redis.del(key);
  return true;
}
