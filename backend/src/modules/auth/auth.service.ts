import bcrypt from "bcryptjs";
import { prisma } from "../../config/prisma";
import { Errors } from "../../utils/errors";
import { signJwt } from "../../utils/jwt";
import { createAndSendOtp, verifyOtp as verifyOtpCode } from "../../utils/otp";
import { otpLimiterPerHour, otpLimiterPerMinute } from "./otp.rate-limit";

export async function loginAdmin(email: string, password: string) {
  const admin = await prisma.admin.findUnique({ where: { email } });
  if (!admin) throw Errors.Unauthorized("Invalid credentials");

  const ok = await bcrypt.compare(password, admin.passwordHash);
  if (!ok) throw Errors.Unauthorized("Invalid credentials");

  const token = signJwt({ sub: admin.id, role: "admin" });
  return {
    token,
    admin: { id: admin.id, email: admin.email, name: admin.name },
  };
}

export async function requestUserOtp(phone: string) {
  // 1. Existence check first — typos and unknown phones must not burn the
  //    rate-limit budget, and they shouldn't generate any DB rows or SMS.
  const user = await prisma.user.findUnique({ where: { phone } });
  if (!user) {
    throw Errors.NotFound(
      "This phone is not registered. Ask your admin to add you.",
    );
  }
  if (user.status === "CLOSED") throw Errors.AccountClosed();

  // 2. Rate limit only for valid phones. Two tiers keyed by phone:
  //    3 per minute (handles "didn't see the OTP — resend"), 10 per hour
  //    (caps SMS spend / brute-force).
  try {
    await otpLimiterPerMinute.consume(phone);
    await otpLimiterPerHour.consume(phone);
  } catch {
    throw Errors.RateLimited(
      "Too many OTP requests for this number. Please wait a moment and try again.",
    );
  }

  // 3. Create + dispatch. Returns { devCode } in dev mode for test convenience.
  return await createAndSendOtp(phone);
}

export async function verifyUserOtp(phone: string, code: string) {
  const ok = await verifyOtpCode(phone, code);
  if (!ok) throw Errors.Unauthorized("Invalid or expired OTP");

  const user = await prisma.user.findUnique({ where: { phone } });
  if (!user) {
    throw Errors.NotFound("Phone not registered. Ask your admin to add you.");
  }
  if (user.status === "CLOSED") throw Errors.AccountClosed();

  const token = signJwt({ sub: user.id, role: "user" });
  return {
    token,
    user: {
      id: user.id,
      name: user.name,
      phone: user.phone,
      language: user.language,
    },
  };
}
