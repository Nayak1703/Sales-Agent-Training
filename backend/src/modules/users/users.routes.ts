import { Router } from "express";
import * as ctrl from "./users.controller";
import { requireAuth } from "../../middleware/require-auth";

export const usersRoutes = Router();

// All routes require admin role.
usersRoutes.use(requireAuth("admin"));

usersRoutes.get("/", ctrl.listUsers);
usersRoutes.post("/", ctrl.createUser);
usersRoutes.get("/:id", ctrl.getUser);
usersRoutes.get("/:id/progress", ctrl.getUserProgress);
usersRoutes.patch("/:id/close", ctrl.closeUser);
usersRoutes.patch("/:id/reopen", ctrl.reopenUser);
