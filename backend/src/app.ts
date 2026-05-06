import express, { type Express } from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import pinoHttp from "pino-http";
import { env } from "./config/env";
import { logger } from "./utils/logger";
import { errorHandler, notFoundHandler } from "./middleware/error-handler";
import { prisma } from "./config/prisma";
import { redis } from "./config/redis";
import { qdrant, QDRANT_COLLECTION } from "./config/qdrant";
import { authRoutes } from "./modules/auth/auth.routes";
import { usersRoutes } from "./modules/users/users.routes";
import { trainingRoutes } from "./modules/training/training.routes";
import { userRoutes } from "./modules/user/user.routes";
import { chatRoutes } from "./modules/chat/chat.routes";
import { whatsappRoutes } from "./modules/whatsapp/whatsapp.routes";

export function createApp(): Express {
  const app = express();

  app.disable("x-powered-by");
  app.set("trust proxy", 1);

  app.use(helmet());
  app.use(
    cors({
      origin: env.FRONTEND_ORIGIN,
      credentials: true,
    }),
  );
  app.use(express.json({ limit: "1mb" }));
  app.use(cookieParser());
  app.use(
    pinoHttp({
      logger,
      // Mask phone numbers in logs (PII).
      serializers: {
        req(req) {
          const masked = { ...req };
          if (typeof masked.body === "object" && masked.body && "phone" in masked.body) {
            masked.body = { ...masked.body, phone: "+91XXXXXX****" };
          }
          return masked;
        },
      },
    }),
  );

  // Liveness — process is up.
  app.get("/health", (_req, res) => {
    res.json({ ok: true, env: env.NODE_ENV, service: "motorola-backend" });
  });

  // Readiness — dependencies are reachable. Used by load balancers / monitors.
  app.get("/health/ready", async (_req, res) => {
    const checks: Record<string, "ok" | string> = {};
    try {
      await prisma.$queryRaw`SELECT 1`;
      checks.postgres = "ok";
    } catch (err) {
      checks.postgres = (err as Error).message;
    }
    try {
      const pong = await redis.ping();
      checks.redis = pong === "PONG" ? "ok" : pong;
    } catch (err) {
      checks.redis = (err as Error).message;
    }
    try {
      await qdrant.getCollection(QDRANT_COLLECTION);
      checks.qdrant = "ok";
    } catch (err) {
      checks.qdrant = (err as Error).message;
    }
    const ready = Object.values(checks).every((v) => v === "ok");
    res.status(ready ? 200 : 503).json({ ok: ready, checks });
  });

  // Feature routes — order matters: more specific paths must mount before
  // more general ones so they take precedence.
  app.use("/api/auth", authRoutes);
  app.use("/api/admin/users", usersRoutes);
  app.use("/api/admin", trainingRoutes); // /modules, /sections, /questions
  app.use("/api/user", userRoutes); // /me/modules, /modules/:id, /sections/:id/attempt
  app.use("/api/chat", chatRoutes); // /internal — RAG pipeline
  app.use("/api/whatsapp", whatsappRoutes); // /webhook — public, Meta-facing

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
