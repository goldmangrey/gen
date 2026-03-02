import express from "express";
import { requireAuth } from "../middleware/auth.js";
import { resetDocuments } from "../services/resetDocumentsService.js";

const router = express.Router();

router.post("/reset-documents", requireAuth, (req, res) => {
  const user = req.user;
  if (!user || user.role !== "admin") {
    res.status(403).json({ error: "Forbidden" });
    return;
  }

  resetDocuments();
  res.json({ success: true });
});

export default router;
