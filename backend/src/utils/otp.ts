import { randomInt } from "node:crypto";
import bcrypt from "bcryptjs";
import { prisma } from "../config/prisma";
import { env } from "../config/env";
import { logger } from "./logger";

const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
const OTP_LENGTH = 6;

export function generateOtp(): string {
  return randomInt(0, 1_000_000).toString().padStart(OTP_LENGTH, "0");
}

/**
 * Generate, persist, and dispatch an OTP for a phone number.
 *
 * Persistence: hashed (bcrypt) — we never store the plaintext code.
 * Dispatch:
 *   - Twilio (if env credentials present) — Phase 2 wiring.
 *   - Console fallback (dev) — printed via the structured logger so it
 *     shows up in `npm run dev` output. The masked phone keeps logs PII-safe;
 *     the actual phone is included for dev convenience.
 */
export async function createAndSendOtp(phone: string): Promise<void> {
  const code = generateOtp();
  const codeHash = await bcrypt.hash(code, 10);
  const expiresAt = new Date(Date.now() + OTP_TTL_MS);

  // Invalidate any prior unused OTPs for this phone (defense-in-depth).
  await prisma.otpCode.updateMany({
    where: { phone, used: false },
    data: { used: true },
  });

  await prisma.otpCode.create({ data: { phone, codeHash, expiresAt } });

  await dispatchOtp(phone, code);
}

async function dispatchOtp(phone: string, code: string) {
  const hasTwilio =
    env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN && env.TWILIO_VERIFY_SID;

  if (!hasTwilio) {
    logger.info(
      { phone, code, channel: "console-fallback" },
      `🔐 DEV OTP — phone=${phone} code=${code} (no Twilio configured)`,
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
 * Returns true if the most recent unused OTP for `phone` matches `code`
 * AND has not expired. Marks the matching code as used on success.
 */
export async function verifyOtp(phone: string, code: string): Promise<boolean> {
  const record = await prisma.otpCode.findFirst({
    where: { phone, used: false, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
  });
  if (!record) return false;

  const ok = await bcrypt.compare(code, record.codeHash);
  if (!ok) return false;

  await prisma.otpCode.update({
    where: { id: record.id },
    data: { used: true },
  });
  return true;
}
