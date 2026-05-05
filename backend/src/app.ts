import express, { type Express } from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import pinoHttp from "pino-http";
import { env } from "./config/env";
import { logger } from "./utils/logger";
import { errorHandler, notFoundHandler } from "./middleware/error-handler";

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

  app.get("/health", (_req, res) => {
    res.json({
      ok: true,
      env: env.NODE_ENV,
      service: "motorola-backend",
      // Deeper checks (postgres, qdrant, redis) wired in once those clients exist.
    });
  });

  // Feature routes mount here in subsequent steps:
  // app.use("/api/auth", authRoutes);
  // app.use("/api/admin", adminRoutes);
  // ...

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
