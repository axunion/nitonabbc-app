import type { Context } from "hono";
import { setCookie } from "hono/cookie";
import type { AppEnv, SessionData } from "./types.ts";

const SESSION_TTL = 60 * 60 * 24 * 30;
// At most one KV write a day per session
const RENEW_INTERVAL_MS = 24 * 60 * 60 * 1000;

/** Stores the session and its cookie with a full lifetime, for both login and renewal. */
export async function saveSession(
  c: Context<AppEnv>,
  sessionId: string,
  session: Omit<SessionData, "renewedAt">,
): Promise<void> {
  const data: SessionData = { ...session, renewedAt: Date.now() };
  await c.env.SESSION_KV.put(`session:${sessionId}`, JSON.stringify(data), {
    expirationTtl: SESSION_TTL,
  });
  setCookie(c, "session_id", sessionId, {
    httpOnly: true,
    secure: true,
    sameSite: "Lax",
    path: "/",
    maxAge: SESSION_TTL,
  });
}

export function needsRenewal(session: SessionData): boolean {
  return Date.now() - (session.renewedAt ?? 0) > RENEW_INTERVAL_MS;
}
