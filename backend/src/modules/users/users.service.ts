import { Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { Errors } from "../../utils/errors";
import type { CreateUserInput, ListUsersInput } from "./users.dto";

export async function listUsers(opts: ListUsersInput) {
  const where: Prisma.UserWhereInput = {};

  if (opts.q) {
    where.OR = [
      { name: { contains: opts.q, mode: "insensitive" } },
      { phone: { contains: opts.q } },
      { email: { contains: opts.q, mode: "insensitive" } },
      { city: { contains: opts.q, mode: "insensitive" } },
      { storeId: { contains: opts.q, mode: "insensitive" } },
    ];
  }
  if (opts.status !== "all") where.status = opts.status;

  const [items, total] = await Promise.all([
    prisma.user.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (opts.page - 1) * opts.pageSize,
      take: opts.pageSize,
    }),
    prisma.user.count({ where }),
  ]);

  return {
    items,
    total,
    page: opts.page,
    pageSize: opts.pageSize,
    totalPages: Math.max(1, Math.ceil(total / opts.pageSize)),
  };
}

export async function createUser(input: CreateUserInput) {
  // Pre-check uniqueness so we can return a clean 409 instead of a Prisma P2002.
  const [byPhone, byEmail] = await Promise.all([
    prisma.user.findUnique({ where: { phone: input.phone } }),
    prisma.user.findUnique({ where: { email: input.email } }),
  ]);
  if (byPhone) throw Errors.Conflict(`Phone ${input.phone} is already registered`);
  if (byEmail) throw Errors.Conflict(`Email ${input.email} is already registered`);

  return prisma.user.create({ data: input });
}

export async function getUser(id: string) {
  const user = await prisma.user.findUnique({ where: { id } });
  if (!user) throw Errors.NotFound("User not found");
  return user;
}

export async function closeUser(id: string) {
  const user = await getUser(id);
  if (user.status === "CLOSED") return user;
  return prisma.user.update({ where: { id }, data: { status: "CLOSED" } });
}

export async function reopenUser(id: string) {
  const user = await getUser(id);
  if (user.status === "ACTIVE") return user;
  return prisma.user.update({ where: { id }, data: { status: "ACTIVE" } });
}
