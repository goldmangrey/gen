import express from "express";
import { z } from "zod";
import bcrypt from "bcryptjs";
import {
  createSession,
  deleteAllSessionsForUser,
  getSession,
  getUserWithPasswordById,
  updateUserPassword,
  verifyPassword,
} from "../services/authService.js";
import { clearSessionCookie, getSessionId, logoutSession } from "../middleware/auth.js";
import { requireAuth } from "../middleware/auth.js";

const router = express.Router();

const loginSchema = z.object({
  username: z.string().trim().min(1).max(120),
  password: z.string().min(1).max(240),
});

function buildSessionCookie(sessionId: string, maxAgeSeconds: number): string {
  return [
    `sessionId=${encodeURIComponent(sessionId)}`,
    "HttpOnly",
    "Path=/",
    "SameSite=Lax",
    `Max-Age=${maxAgeSeconds}`,
  ].join("; ");
}

router.post("/login", (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid payload" });
    return;
  }

  const user = verifyPassword(parsed.data.username, parsed.data.password);
  if (!user) {
    res.status(401).json({ error: "Неверный логин или пароль" });
    return;
  }

  const session = createSession(user.id);
  const maxAgeSeconds = Math.max(1, Math.floor((Date.parse(session.expiresAt) - Date.now()) / 1000));
  res.setHeader("Set-Cookie", buildSessionCookie(session.id, maxAgeSeconds));
  res.json({ id: user.id, username: user.username, role: user.role });
});

router.get("/me", (req, res) => {
  try {
    const sessionId = getSessionId(req);
    if (!sessionId) {
      res.status(401).json({ error: "Not authenticated" });
      return;
    }

    const session = getSession(sessionId);
    if (!session) {
      clearSessionCookie(res);
      res.status(401).json({ error: "Not authenticated" });
      return;
    }

    res.json({ id: session.user.id, username: session.user.username, role: session.user.role });
  } catch (err) {
    console.error("auth/me error", err);
    res.status(500).json({ error: "Internal error in /api/auth/me" });
  }
});

router.post("/logout", (req, res) => {
  logoutSession(req);
  clearSessionCookie(res);
  res.json({ ok: true });
});

router.post("/change-password", requireAuth, (req, res) => {
  const schema = z.object({
    currentPassword: z.string().min(1),
    newPassword: z.string().min(4),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid payload" });
    return;
  }

  const userId = req.user?.id;
  if (!userId) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const existing = getUserWithPasswordById(userId);
  if (!existing) {
    res.status(404).json({ error: "User not found" });
    return;
  }

  const ok = bcrypt.compareSync(parsed.data.currentPassword, existing.passwordHash);
  if (!ok) {
    res.status(400).json({ error: "Неверный текущий пароль" });
    return;
  }

  const nextHash = bcrypt.hashSync(parsed.data.newPassword, 10);
  updateUserPassword(userId, nextHash);
  deleteAllSessionsForUser(userId);
  clearSessionCookie(res);
  res.json({ ok: true });
});

export default router;
