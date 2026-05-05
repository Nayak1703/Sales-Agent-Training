import bcrypt from "bcryptjs";
import { prisma } from "../../config/prisma";
import { Errors } from "../../utils/errors";
import { signJwt } from "../../utils/jwt";
import { createAndSendOtp, verifyOtp as verifyOtpCode } from "../../utils/otp";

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
  await createAndSendOtp(phone);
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
