import { eq } from "drizzle-orm";
import { getCookie } from "hono/cookie";
import { createMiddleware } from "hono/factory";
import { users } from "../db/schema.ts";
import { needsRenewal, saveSession } from "../session.ts";
import type { AppEnv, SessionData, User } from "../types.ts";

async function getOrCreateDevUser(
  db: AppEnv["Variables"]["db"],
): Promise<User> {
  const row = await db.query.users.findFirst({
    where: eq(users.lineUserId, "dev_line_user_id"),
  });

  if (row) {
    return {
      id: row.id,
      name: row.name,
      role: row.role,
      lineUserId: row.lineUserId ?? "",
      isActive: row.isActive,
    };
  }

  const [upserted] = await db
    .insert(users)
    .values({
      name: "Dev Admin",
      role: "admin",
      lineUserId: "dev_line_user_id",
      inviteToken: "dev_invite_token",
      inviteUsed: true,
      isActive: true,
    })
    .onConflictDoUpdate({
      target: users.lineUserId,
      set: { name: "Dev Admin", role: "admin" },
    })
    .returning();

  return {
    id: upserted.id,
    name: upserted.name,
    role: upserted.role,
    lineUserId: upserted.lineUserId ?? "",
    isActive: upserted.isActive,
  };
}

export const authMiddleware = createMiddleware<AppEnv>(async (c, next) => {
  const db = c.get("db");

  if (c.env.DEV_AUTH === "true") {
    const devUser = await getOrCreateDevUser(db);
    c.set("user", devUser);
    await next();
    return;
  }

  const sessionId = getCookie(c, "session_id");
  if (!sessionId) {
    return c.json({ error: "Unauthorized" }, 401);
  }

  const raw = await c.env.SESSION_KV.get(`session:${sessionId}`);
  if (!raw) {
    return c.json({ error: "Unauthorized" }, 401);
  }

  const session = JSON.parse(raw) as SessionData;

  const row = await db.query.users.findFirst({
    where: eq(users.id, session.userId),
  });

  // Reinviting and reactivating replace the token, so a session from before then
  // (a lost phone) stays ended even after the same LINE account registers again
  if (!row?.isActive || row.inviteToken !== session.inviteToken) {
    return c.json({ error: "Unauthorized" }, 401);
  }

  if (needsRenewal(session)) {
    // Parallel requests renew the same key at once and KV rejects the excess;
    // the session is valid either way
    await saveSession(c, sessionId, session).catch((e) =>
      console.error("Session renewal failed:", e),
    );
  }

  const user: User = {
    id: row.id,
    name: row.name,
    role: row.role,
    lineUserId: row.lineUserId ?? "",
    isActive: row.isActive,
  };

  c.set("user", user);
  await next();
});
