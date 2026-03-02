import express from "express";
import { z } from "zod";
import { ensureDevice, listRegisteredDevices, syncIn, syncOutForDevice } from "../services/documentService.js";
import { getBaseUrl } from "../utils/date.js";
import { USER_IDS } from "../types/common.js";
import { requireAuth } from "../middleware/auth.js";

const router = express.Router();

const registerSchema = z.object({
  deviceId: z.string().trim().min(1).max(120),
  name: z.string().trim().min(1).max(120).optional(),
});

const ackDateSchema = z
  .string()
  .trim()
  .refine((value) => !Number.isNaN(Date.parse(value)), "ackDate must be a valid ISO date string");

const syncInItemSchema = z.object({
  documentId: z.string().trim().min(1),
  userId: z.enum(USER_IDS),
  progress: z.number().int().min(0).max(100),
  isAcknowledged: z.boolean(),
  ackDate: ackDateSchema.nullable(),
});

router.post("/register", (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid payload" });
    return;
  }

  ensureDevice(parsed.data.deviceId, parsed.data.name);
  res.json({ ok: true });
});

router.get("/", requireAuth, (_req, res) => {
  const devices = listRegisteredDevices();
  res.json({ devices });
});

router.get("/:deviceId/sync-out", (req, res) => {
  const deviceId = req.params.deviceId;
  const baseUrl = getBaseUrl(req.protocol, req.get("host") ?? "localhost:3000");
  const documents = syncOutForDevice(deviceId, baseUrl);
  res.json({ documents });
});

router.post("/:deviceId/sync-in", (req, res) => {
  const payload = z.array(syncInItemSchema).safeParse(req.body);
  if (!payload.success) {
    res.status(400).json({ error: payload.error.issues[0]?.message ?? "Invalid payload" });
    return;
  }

  const result = syncIn(req.params.deviceId, payload.data);
  res.json(result);
});

export default router;
