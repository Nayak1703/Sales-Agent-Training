import { Router } from "express";
import * as ctrl from "./training.controller";
import * as sourcesCtrl from "./sources.controller";
import { requireAuth } from "../../middleware/require-auth";
import { uploadFile } from "../../config/multer";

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
trainingRoutes.post("/modules/:id/generate", ctrl.generateModuleSections);

// Sources (file upload + paste text + paste link)
trainingRoutes.get("/modules/:id/sources", sourcesCtrl.listModuleSources);
trainingRoutes.post(
  "/modules/:id/sources/file",
  uploadFile,
  sourcesCtrl.uploadFileSource,
);
trainingRoutes.post("/modules/:id/sources/text", sourcesCtrl.addTextSource);
trainingRoutes.post("/modules/:id/sources/link", sourcesCtrl.addLinkSource);
trainingRoutes.delete("/sources/:id", sourcesCtrl.deleteSource);

// Sections
trainingRoutes.patch("/sections/:id", ctrl.updateSection);
trainingRoutes.delete("/sections/:id", ctrl.deleteSection);
trainingRoutes.post("/sections/:id/questions", ctrl.addQuestion);

// Questions
trainingRoutes.patch("/questions/:id", ctrl.updateQuestion);
trainingRoutes.delete("/questions/:id", ctrl.deleteQuestion);
