import { Router } from "express";
import * as ctrl from "./user.controller";
import { requireAuth } from "../../middleware/require-auth";

export const userRoutes = Router();

userRoutes.use(requireAuth("user"));

userRoutes.get("/me/modules", ctrl.listMyModules);
userRoutes.get("/modules/:id", ctrl.getModule);
userRoutes.post("/sections/:id/attempt", ctrl.attemptSection);
userRoutes.post("/me/whatsapp/ping", ctrl.pingMe);
