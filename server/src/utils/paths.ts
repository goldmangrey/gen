import fs from "node:fs";
import path from "node:path";

export const SERVER_ROOT = path.resolve(process.cwd());
export const DATA_DIR = path.resolve(SERVER_ROOT, "data");
export const PDF_DIR = path.resolve(DATA_DIR, "pdfs");
export const DB_PATH = path.resolve(DATA_DIR, "db.sqlite");

export const MAX_PDF_SIZE_BYTES = 30 * 1024 * 1024;
export const MAX_UPLOAD_FILES = 25;

export function ensureDataDirs(): void {
  fs.mkdirSync(PDF_DIR, { recursive: true });
}

export function isPdfFile(fileName: string, mimeType?: string): boolean {
  const extensionOk = fileName.toLowerCase().endsWith(".pdf");
  const mimeOk = !mimeType || mimeType === "application/pdf";
  return extensionOk && mimeOk;
}

