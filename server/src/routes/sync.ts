import express from "express";
import { z } from "zod";
import { SyncAlreadyRunningError, triggerSync } from "../services/documentService.js";
import { getBaseUrl } from "../utils/date.js";
import { requireAuth } from "../middleware/auth.js";

const router = express.Router();

const schema = z.object({
  deviceId: z.string().trim().min(1).max(120),
});

router.post("/trigger", requireAuth, (req, res) => {
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid payload" });
    return;
  }

  const baseUrl = getBaseUrl(req.protocol, req.get("host") ?? "localhost:3000");

  try {
    const result = triggerSync(parsed.data.deviceId, baseUrl);
    res.json(result);
  } catch (error) {
    if (error instanceof SyncAlreadyRunningError) {
      res.status(409).json({ error: "Синхронизация уже выполняется" });
      return;
    }

    throw error;
  }
});

export default router;
