import { Router } from "express";
import * as ctrl from "./chat.controller";
import { requireAuth } from "../../middleware/require-auth";

export const chatRoutes = Router();

// Any authenticated role can call this. Admin uses it for the debug page;
// agents will hit it indirectly via the WhatsApp webhook worker (which
// will resolve the user from the phone number, then call the service
// directly bypassing this HTTP route).
chatRoutes.use(requireAuth());

chatRoutes.post("/internal", ctrl.postChat);
chatRoutes.delete("/internal", ctrl.clearChat);
