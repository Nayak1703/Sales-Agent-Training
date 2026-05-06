import type { Request, Response, NextFunction } from "express";
import { z } from "zod";
import {
  CreateModuleDto,
  UpdateModuleDto,
  ListModulesQuery,
  PublishModuleDto,
  CreateSectionDto,
  UpdateSectionDto,
  CreateQuestionDto,
} from "./training.dto";
import * as svc from "./training.service";
import { generateSections } from "./generation.service";

const GenerateDto = z.object({
  instructionText: z.string().trim().max(10_000).optional(),
});

/* ----- Modules ----- */

export async function listModules(req: Request, res: Response, next: NextFunction) {
  try {
    const query = ListModulesQuery.parse(req.query);
    const result = await svc.listModules(query);
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function createModule(req: Request, res: Response, next: NextFunction) {
  try {
    const input = CreateModuleDto.parse(req.body);
    const module = await svc.createModule(input);
    res.status(201).json({ module });
  } catch (err) {
    next(err);
  }
}

export async function getModule(req: Request, res: Response, next: NextFunction) {
  try {
    const module = await svc.getModule(req.params.id);
    res.json({ module });
  } catch (err) {
    next(err);
  }
}

export async function updateModule(req: Request, res: Response, next: NextFunction) {
  try {
    const input = UpdateModuleDto.parse(req.body);
    const module = await svc.updateModule(req.params.id, input);
    res.json({ module });
  } catch (err) {
    next(err);
  }
}

export async function deleteModule(req: Request, res: Response, next: NextFunction) {
  try {
    await svc.deleteModule(req.params.id);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
}

export async function publishModule(req: Request, res: Response, next: NextFunction) {
  try {
    const { isPublished } = PublishModuleDto.parse(req.body);
    const module = await svc.setPublished(req.params.id, isPublished);
    res.json({ module });
  } catch (err) {
    next(err);
  }
}

export async function generateModuleSections(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { instructionText } = GenerateDto.parse(req.body ?? {});
    const moduleData = await generateSections(req.params.id, instructionText);
    res.json({ module: moduleData });
  } catch (err) {
    next(err);
  }
}

/* ----- Sections ----- */

export async function addSection(req: Request, res: Response, next: NextFunction) {
  try {
    const input = CreateSectionDto.parse(req.body);
    const section = await svc.addSection(req.params.id, input);
    res.status(201).json({ section });
  } catch (err) {
    next(err);
  }
}

export async function updateSection(req: Request, res: Response, next: NextFunction) {
  try {
    const input = UpdateSectionDto.parse(req.body);
    const section = await svc.updateSection(req.params.id, input);
    res.json({ section });
  } catch (err) {
    next(err);
  }
}

export async function deleteSection(req: Request, res: Response, next: NextFunction) {
  try {
    await svc.deleteSection(req.params.id);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
}

/* ----- Questions ----- */

export async function addQuestion(req: Request, res: Response, next: NextFunction) {
  try {
    const input = CreateQuestionDto.parse(req.body);
    const question = await svc.addQuestion(req.params.id, input);
    res.status(201).json({ question });
  } catch (err) {
    next(err);
  }
}

export async function updateQuestion(req: Request, res: Response, next: NextFunction) {
  try {
    const input = CreateQuestionDto.parse(req.body);
    const question = await svc.updateQuestion(req.params.id, input);
    res.json({ question });
  } catch (err) {
    next(err);
  }
}

export async function deleteQuestion(req: Request, res: Response, next: NextFunction) {
  try {
    await svc.deleteQuestion(req.params.id);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
}
