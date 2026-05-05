import { z } from "zod";

const phoneSchema = z
  .string()
  .trim()
  .regex(/^\+\d{8,15}$/, "Phone must be E.164 with leading + (e.g. +919876543210)");

const pincodeSchema = z
  .string()
  .trim()
  .regex(/^\d{4,10}$/, "Pincode must be 4–10 digits");

export const CreateUserDto = z.object({
  name: z.string().trim().min(2, "Name is too short"),
  email: z.string().email().toLowerCase().trim(),
  phone: phoneSchema,
  city: z.string().trim().min(2),
  state: z.string().trim().min(2),
  pincode: pincodeSchema,
  storeId: z.string().trim().min(1),
  storePincode: pincodeSchema,
  language: z.enum(["en", "hinglish"]).default("en"),
});

export const ListUsersQuery = z.object({
  q: z.string().trim().optional(),
  status: z.enum(["ACTIVE", "CLOSED", "all"]).default("all"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export type CreateUserInput = z.infer<typeof CreateUserDto>;
export type ListUsersInput = z.infer<typeof ListUsersQuery>;
