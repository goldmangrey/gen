import type express from "express";
import { deleteSession, getSession } from "../services/authService.js";

type CookieMap = Record<string, string>;

function parseCookies(header: string | undefined): CookieMap {
  if (!header) return {};
  return header.split(";").reduce<CookieMap>((acc, part) => {
    const [rawKey, ...rawValue] = part.trim().split("=");
    if (!rawKey) return acc;
    acc[rawKey] = decodeURIComponent(rawValue.join("=") ?? "");
    return acc;
  }, {});
}

export function getSessionId(req: express.Request): string | null {
  const cookies = parseCookies(req.headers.cookie);
  const sessionId = cookies.sessionId;
  return sessionId && sessionId.trim().length > 0 ? sessionId : null;
}

export function requireAuth(req: express.Request, res: express.Response, next: express.NextFunction) {
  const sessionId = getSessionId(req);
  if (!sessionId) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const session = getSession(sessionId);
  if (!session) {
    res.setHeader("Set-Cookie", "sessionId=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax");
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  req.user = session.user;
  next();
}

export function clearSessionCookie(res: express.Response) {
  res.setHeader("Set-Cookie", "sessionId=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax");
}

export function logoutSession(req: express.Request): void {
  const sessionId = getSessionId(req);
  if (sessionId) {
    deleteSession(sessionId);
  }
}
