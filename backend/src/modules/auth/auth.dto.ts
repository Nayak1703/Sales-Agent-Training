import { z } from "zod";

export const AdminLoginDto = z.object({
  email: z.string().email().toLowerCase().trim(),
  password: z.string().min(1, "Password required"),
});

// E.164 phone format (e.g. +919876543210). India is +91 + 10 digits.
const phoneSchema = z
  .string()
  .trim()
  .regex(/^\+\d{8,15}$/, "Phone must be E.164 with leading + (e.g. +919876543210)");

export const RequestOtpDto = z.object({
  phone: phoneSchema,
});

export const VerifyOtpDto = z.object({
  phone: phoneSchema,
  code: z.string().regex(/^\d{6}$/, "OTP must be 6 digits"),
});

export type AdminLoginInput = z.infer<typeof AdminLoginDto>;
export type RequestOtpInput = z.infer<typeof RequestOtpDto>;
export type VerifyOtpInput = z.infer<typeof VerifyOtpDto>;
