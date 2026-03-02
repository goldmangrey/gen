import express from "express";
import multer from "multer";
import { z } from "zod";
import {
  createDocuments,
  getDocumentFile,
  listDocuments,
  renameDocument,
} from "../services/documentService.js";
import { requireAuth } from "../middleware/auth.js";
import {
  MAX_PDF_SIZE_BYTES,
  MAX_UPLOAD_FILES,
  isPdfFile,
} from "../utils/paths.js";

const router = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_PDF_SIZE_BYTES,
    files: MAX_UPLOAD_FILES,
  },
});

const renameSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(1, "displayName must not be empty")
    .max(120, "displayName is too long"),
});

function normalizeUploadedFileName(originalName: string): string {
  if (/[А-Яа-яЁё]/.test(originalName)) {
    return originalName;
  }

  const decoded = Buffer.from(originalName, "latin1").toString("utf8");
  return /[А-Яа-яЁё]/.test(decoded) ? decoded : originalName;
}

function buildUtf8ContentDisposition(fileName: string): string {
  const fallback = fileName.replace(/[^\x20-\x7E]/g, "_").replace(/["\\]/g, "_");
  const encoded = encodeURIComponent(fileName);
  return `inline; filename="${fallback || "document.pdf"}"; filename*=UTF-8''${encoded}`;
}

router.post("/", requireAuth, upload.array("files", MAX_UPLOAD_FILES), (req, res) => {
  const files = ((req.files as Express.Multer.File[]) ?? []).map((file) => ({
    ...file,
    originalname: normalizeUploadedFileName(file.originalname),
  }));
  if (files.length === 0) {
    res.status(400).json({ error: "No files uploaded" });
    return;
  }

  const invalid = files.find((file) => !isPdfFile(file.originalname, file.mimetype));
  if (invalid) {
    res.status(400).json({ error: `Only PDF files are allowed: ${invalid.originalname}` });
    return;
  }

  const created = createDocuments(
    files.map((file) => ({
      buffer: file.buffer,
      originalname: file.originalname,
    })),
  );

  res.status(201).json({ documents: created });
});

router.get("/", requireAuth, (req, res) => {
  const requestedDevice = typeof req.query.deviceId === "string" ? req.query.deviceId : "device1";
  const documents = listDocuments(requestedDevice);
  res.json({ documents });
});

router.patch("/:id", requireAuth, (req, res) => {
  const parsed = renameSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid payload" });
    return;
  }

  const updated = renameDocument(req.params.id, parsed.data.displayName);
  if (!updated) {
    res.status(404).json({ error: "Document not found" });
    return;
  }

  res.json({ document: updated });
});

router.get("/:id/file", (req, res) => {
  const fileInfo = getDocumentFile(req.params.id);
  if (!fileInfo) {
    res.status(404).json({ error: "Document not found" });
    return;
  }

  res.type("application/pdf");
  res.setHeader("Content-Disposition", buildUtf8ContentDisposition(fileInfo.originalName));
  res.sendFile(fileInfo.filePath);
});

export default router;
