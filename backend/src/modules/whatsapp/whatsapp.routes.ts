import { Router } from "express";
import * as ctrl from "./whatsapp.controller";

/**
 * Public webhook routes — Meta cannot carry our auth cookie. Light defence:
 *  - GET verify uses a shared secret (WHATSAPP_VERIFY_TOKEN).
 *  - POST receive idempotency-dedupes via wamid + drops malformed payloads.
 *  - Phase 2 should add X-Hub-Signature-256 HMAC validation here.
 */
export const whatsappRoutes = Router();

whatsappRoutes.get("/webhook", ctrl.verifyWebhook);
whatsappRoutes.post("/webhook", ctrl.receiveWebhook);
