import type { Request, Response, NextFunction } from "express";
import { prisma } from "../../config/prisma";
import { Errors } from "../../utils/errors";
import { detectKind } from "../ingestion/extractor";
import {
  enqueueIngestion,
  deleteSourceAndVectors,
} from "../ingestion/ingestion.service";
import { AddTextSourceDto, AddLinkSourceDto } from "./sources.dto";

/* ----- Upload a file (multipart) ----- */

export async function uploadFileSource(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const moduleId = req.params.id;
    const moduleRow = await prisma.trainingModule.findUnique({
      where: { id: moduleId },
    });
    if (!moduleRow) throw Errors.NotFound("Module not found");

    if (!req.file) throw Errors.BadRequest("file required");

    const kind = detectKind(req.file.mimetype, req.file.originalname);
    if (!kind) {
      throw Errors.BadRequest(
        `Unsupported file type: ${req.file.mimetype}. Allowed: PDF, DOCX, PPTX, TXT, PNG, JPG.`,
      );
    }
    if (kind === "link" || kind === "text") {
      throw Errors.BadRequest(
        `Use the dedicated /sources/${kind} endpoint for ${kind} sources`,
      );
    }

    const source = await prisma.source.create({
      data: {
        moduleId,
        kind,
        url: req.file.path, // local path in dev; we'll switch to S3 URL in prod
        status: "pending",
      },
    });

    await enqueueIngestion(source.id);
    res.status(201).json({ source });
  } catch (err) {
    next(err);
  }
}

/* ----- Paste raw text ----- */

export async function addTextSource(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const moduleId = req.params.id;
    const moduleRow = await prisma.trainingModule.findUnique({
      where: { id: moduleId },
    });
    if (!moduleRow) throw Errors.NotFound("Module not found");

    const { rawText } = AddTextSourceDto.parse(req.body);
    const source = await prisma.source.create({
      data: { moduleId, kind: "text", rawText, status: "pending" },
    });
    await enqueueIngestion(source.id);
    res.status(201).json({ source });
  } catch (err) {
    next(err);
  }
}

/* ----- Add a link ----- */

export async function addLinkSource(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const moduleId = req.params.id;
    const moduleRow = await prisma.trainingModule.findUnique({
      where: { id: moduleId },
    });
    if (!moduleRow) throw Errors.NotFound("Module not found");

    const { url } = AddLinkSourceDto.parse(req.body);
    const source = await prisma.source.create({
      data: { moduleId, kind: "link", url, status: "pending" },
    });
    await enqueueIngestion(source.id);
    res.status(201).json({ source });
  } catch (err) {
    next(err);
  }
}

/* ----- List sources for a module (status polling) ----- */

export async function listModuleSources(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const moduleId = req.params.id;
    const items = await prisma.source.findMany({
      where: { moduleId },
      orderBy: { createdAt: "desc" },
      // Don't ship rawText / qdrantIds in list view — they can be large.
      select: {
        id: true,
        moduleId: true,
        kind: true,
        url: true,
        status: true,
        createdAt: true,
      },
    });
    res.json({ items });
  } catch (err) {
    next(err);
  }
}

/* ----- Delete a source (also removes its Qdrant points) ----- */

export async function deleteSource(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const id = req.params.id;
    await deleteSourceAndVectors(id);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
}
