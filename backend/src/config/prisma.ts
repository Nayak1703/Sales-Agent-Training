import { PrismaClient } from "@prisma/client";
import { env } from "./env";
import { logger } from "../utils/logger";

/**
 * Single shared Prisma client.
 *
 * Why a singleton: Prisma opens a connection pool. Creating fresh clients in
 * request handlers exhausts Postgres connections under load. We also keep the
 * instance on globalThis in dev so hot reload (tsx watch) doesn't leak clients
 * across rebuilds.
 */
const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

if (env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}

export async function disconnectPrisma() {
  try {
    await prisma.$disconnect();
  } catch (err) {
    logger.warn({ err }, "prisma disconnect failed");
  }
}
