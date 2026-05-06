import { mkdirSync } from "node:fs";
import { extname } from "node:path";
import multer from "multer";
import { v4 as uuidv4 } from "uuid";
import { env } from "./env";

// Ensure the upload dir exists at module load (sync is fine — runs once).
mkdirSync(env.UPLOAD_DIR, { recursive: true });

const ALLOWED_MIMES = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "text/plain",
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
]);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, env.UPLOAD_DIR),
  filename: (_req, file, cb) => {
    const id = uuidv4();
    const ext = extname(file.originalname).toLowerCase();
    cb(null, `${id}${ext}`);
  },
});

export const uploadFile = multer({
  storage,
  limits: {
    fileSize: 50 * 1024 * 1024, // 50 MB
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIMES.has(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error(`Unsupported file type: ${file.mimetype}`));
    }
  },
}).single("file");
