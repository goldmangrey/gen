import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import { db } from "../db/client.js";
import { toIsoNow } from "../utils/date.js";

const SESSION_TTL_DAYS = 7;

export type AuthUser = {
  id: number;
  username: string;
  role: string;
  isActive: boolean;
};

type SessionRow = {
  id: string;
  user_id: number;
  created_at: string;
  expires_at: string;
};

export function findActiveUserByUsername(username: string): AuthUser | null {
  const row = db
    .prepare("SELECT id, username, role, is_active FROM users WHERE username = ? LIMIT 1")
    .get(username) as { id: number; username: string; role: string; is_active: number } | undefined;

  if (!row || row.is_active !== 1) {
    return null;
  }

  return {
    id: row.id,
    username: row.username,
    role: row.role,
    isActive: row.is_active === 1,
  };
}

export function verifyPassword(username: string, password: string): AuthUser | null {
  const row = db
    .prepare("SELECT id, username, role, is_active, password_hash FROM users WHERE username = ? LIMIT 1")
    .get(username) as
    | { id: number; username: string; role: string; is_active: number; password_hash: string }
    | undefined;

  if (!row || row.is_active !== 1) {
    return null;
  }

  const ok = bcrypt.compareSync(password, row.password_hash);
  if (!ok) {
    return null;
  }

  return {
    id: row.id,
    username: row.username,
    role: row.role,
    isActive: row.is_active === 1,
  };
}

export function createSession(userId: number): { id: string; expiresAt: string } {
  const id = randomUUID();
  const now = toIsoNow();
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000).toISOString();

  db.prepare("INSERT INTO sessions (id, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)")
    .run(id, userId, now, expiresAt);

  return { id, expiresAt };
}

export function getSession(sessionId: string): (SessionRow & { user: AuthUser }) | null {
  const session = db
    .prepare("SELECT id, user_id, created_at, expires_at FROM sessions WHERE id = ?")
    .get(sessionId) as SessionRow | undefined;

  if (!session) {
    return null;
  }

  if (Date.parse(session.expires_at) <= Date.now()) {
    db.prepare("DELETE FROM sessions WHERE id = ?").run(sessionId);
    return null;
  }

  const user = db
    .prepare("SELECT id, username, role, is_active FROM users WHERE id = ?")
    .get(session.user_id) as { id: number; username: string; role: string; is_active: number } | undefined;

  if (!user || user.is_active !== 1) {
    db.prepare("DELETE FROM sessions WHERE id = ?").run(sessionId);
    return null;
  }

  return {
    ...session,
    user: {
      id: user.id,
      username: user.username,
      role: user.role,
      isActive: user.is_active === 1,
    },
  };
}

export function deleteSession(sessionId: string): void {
  db.prepare("DELETE FROM sessions WHERE id = ?").run(sessionId);
}

export function deleteAllSessionsForUser(userId: number): void {
  db.prepare("DELETE FROM sessions WHERE user_id = ?").run(userId);
}

export function getUserWithPasswordById(userId: number): { id: number; passwordHash: string } | null {
  const row = db
    .prepare("SELECT id, password_hash FROM users WHERE id = ? LIMIT 1")
    .get(userId) as { id: number; password_hash: string } | undefined;

  if (!row) return null;
  return { id: row.id, passwordHash: row.password_hash };
}

export function updateUserPassword(userId: number, passwordHash: string): void {
  db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(passwordHash, userId);
}

export function ensureDefaultAdmin(): void {
  const existing = db
    .prepare("SELECT id FROM users WHERE username = ? LIMIT 1")
    .get("admin") as { id: number } | undefined;

  if (existing) {
    return;
  }

  const passwordHash = bcrypt.hashSync("admin", 10);
  db.prepare("INSERT INTO users (username, password_hash, role, is_active) VALUES (?, ?, ?, 1)")
    .run("admin", passwordHash, "admin");
  console.warn("[auth] Default admin user created with username=admin password=admin.");
}
