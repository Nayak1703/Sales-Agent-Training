/**
 * Source-text extraction.
 *
 * Single entry point `extract(...)` so the queue worker doesn't have to
 * branch by file kind. Each extractor returns plain text — no markup,
 * no metadata. Callers decide what to do with it (chunk + embed for the
 * vector DB; concat + send to LLM for section generation).
 *
 * Notes on a few sharp edges:
 *  - pdf-parse has an init bug if you require its index — we import the
 *    inner path to dodge it.
 *  - tesseract.js downloads ~20MB of training data on first OCR call;
 *    that's a one-time cost per container.
 *  - link extraction strips scripts/styles/nav/footer/header and squishes
 *    whitespace, which gets us most public articles cleanly. JS-rendered
 *    SPAs and paywalled pages still won't work — Phase 2 problem.
 */

// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore — pdf-parse ships no types via its inner module path
import pdfParse from "pdf-parse/lib/pdf-parse.js";
import mammoth from "mammoth";
import { parseOfficeAsync } from "officeparser";
import Tesseract from "tesseract.js";
import axios from "axios";
import * as cheerio from "cheerio";
import { logger } from "../../utils/logger";

export type SourceKind =
  | "pdf"
  | "docx"
  | "pptx"
  | "txt"
  | "image"
  | "link"
  | "text";

export type ExtractInput =
  | { kind: "pdf" | "docx" | "pptx" | "txt" | "image"; buffer: Buffer }
  | { kind: "link"; url: string }
  | { kind: "text"; text: string };

export async function extract(input: ExtractInput): Promise<string> {
  switch (input.kind) {
    case "text":
      return input.text;
    case "txt":
      return input.buffer.toString("utf8");
    case "pdf":
      return extractPdf(input.buffer);
    case "docx":
      return extractDocx(input.buffer);
    case "pptx":
      return extractPptx(input.buffer);
    case "image":
      return extractImage(input.buffer);
    case "link":
      return extractLink(input.url);
  }
}

async function extractPdf(buf: Buffer): Promise<string> {
  const parsed = await pdfParse(buf);
  const text = normalise(parsed.text ?? "");
  const numPages = parsed.numpages || 1;

  // Image-only PDFs (scanned docs, slide exports) return only stray glyphs
  // from embedded fonts — pdf-parse has no OCR. Detect via alpha-char density
  // and fall back to per-page rendering + Tesseract.
  const alphaCount = (text.match(/[a-zA-Z]/g) ?? []).length;
  if (alphaCount >= numPages * 50) return text;

  logger.info(
    { numPages, alphaCount },
    "pdf has no usable text layer — falling back to per-page OCR",
  );
  return ocrPdfPages(buf);
}

async function ocrPdfPages(buf: Buffer): Promise<string> {
  const { pdf } = await import("pdf-to-img");
  const document = await pdf(buf, { scale: 2 });

  const pageTexts: string[] = [];
  for await (const image of document) {
    const ocr = await Tesseract.recognize(image, "eng");
    pageTexts.push(ocr.data.text ?? "");
  }

  return normalise(pageTexts.join("\n\n"));
}

async function extractDocx(buf: Buffer): Promise<string> {
  const result = await mammoth.extractRawText({ buffer: buf });
  return normalise(result.value ?? "");
}

async function extractPptx(buf: Buffer): Promise<string> {
  const text = await parseOfficeAsync(buf);
  return normalise(typeof text === "string" ? text : String(text));
}

async function extractImage(buf: Buffer): Promise<string> {
  // English only in MVP. Hindi OCR is Phase 2 (different traineddata).
  const result = await Tesseract.recognize(buf, "eng", {
    logger: (m) => {
      if (m.status === "recognizing text" && m.progress > 0.99) {
        logger.debug({ progress: m.progress }, "tesseract done");
      }
    },
  });
  return normalise(result.data.text ?? "");
}

async function extractLink(url: string): Promise<string> {
  const res = await axios.get<string>(url, {
    timeout: 10_000,
    responseType: "text",
    headers: {
      "User-Agent":
        "MotorolaSalesBot/1.0 (+https://schbang-labs.example) — content fetch for training",
      Accept: "text/html,application/xhtml+xml,*/*;q=0.8",
    },
  });
  const $ = cheerio.load(res.data);
  $("script, style, noscript, nav, footer, header, iframe, svg").remove();
  const body = $("article, main, body").first();
  const raw = body.length ? body.text() : $.text();
  return normalise(raw);
}

function normalise(text: string): string {
  // Collapse runs of whitespace but keep paragraph breaks (\n\n).
  return text
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const KIND_BY_MIME: Record<string, SourceKind> = {
  "application/pdf": "pdf",
  "application/msword": "docx", // legacy doc — mammoth handles modern only; we accept and try anyway
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.ms-powerpoint": "pptx",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
  "text/plain": "txt",
  "image/png": "image",
  "image/jpeg": "image",
  "image/jpg": "image",
  "image/webp": "image",
};

export function detectKind(mimeType: string, fileName?: string): SourceKind | null {
  if (KIND_BY_MIME[mimeType]) return KIND_BY_MIME[mimeType];
  if (fileName) {
    const ext = fileName.toLowerCase().split(".").pop();
    if (ext === "pdf") return "pdf";
    if (ext === "docx" || ext === "doc") return "docx";
    if (ext === "pptx" || ext === "ppt") return "pptx";
    if (ext === "txt") return "txt";
    if (["png", "jpg", "jpeg", "webp"].includes(ext ?? "")) return "image";
  }
  return null;
}
