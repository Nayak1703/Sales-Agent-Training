import { Router } from "express";
import * as ctrl from "./training.controller";
import { requireAuth } from "../../middleware/require-auth";

export const trainingRoutes = Router();

trainingRoutes.use(requireAuth("admin"));

// Modules
trainingRoutes.get("/modules", ctrl.listModules);
trainingRoutes.post("/modules", ctrl.createModule);
trainingRoutes.get("/modules/:id", ctrl.getModule);
trainingRoutes.patch("/modules/:id", ctrl.updateModule);
trainingRoutes.delete("/modules/:id", ctrl.deleteModule);
trainingRoutes.post("/modules/:id/publish", ctrl.publishModule);
trainingRoutes.post("/modules/:id/sections", ctrl.addSection);

// Sections
trainingRoutes.patch("/sections/:id", ctrl.updateSection);
trainingRoutes.delete("/sections/:id", ctrl.deleteSection);
trainingRoutes.post("/sections/:id/questions", ctrl.addQuestion);

// Questions
trainingRoutes.delete("/questions/:id", ctrl.deleteQuestion);
