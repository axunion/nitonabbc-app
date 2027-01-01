import { eq } from "drizzle-orm";
import type { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createEnv,
  createMockKV,
  createTestDb,
  wrapWithDb,
} from "../../__tests__/helpers.ts";
import { schema } from "../../db/index.ts";
import app from "../../index.ts";
import type { AppEnv } from "../../types.ts";

type TestDb = ReturnType<typeof createTestDb>;

let db: TestDb;
let testApp: Hono<AppEnv>;

beforeEach(() => {
  db = createTestDb();
  testApp = wrapWithDb(app, db);
});

afterEach(() => {
  vi.restoreAllMocks();
});

async function seedAdminAndEnv() {
  const [admin] = await db
    .insert(schema.users)
    .values({
      name: "Admin User",
      role: "admin",
      lineUserId: "U_admin",
      inviteToken: "admin_token",
      inviteUsed: true,
      isActive: true,
    })
    .returning();
  const kv = createMockKV({
    "session:admin_sid": JSON.stringify({
      userId: admin.id,
      inviteToken: "admin_token",
      role: "admin",
    }),
  });
  return { admin, env: createEnv({ SESSION_KV: kv }) };
}

async function seedMemberAndEnv() {
  const [member] = await db
    .insert(schema.users)
    .values({
      name: "Member User",
      role: "member",
      lineUserId: "U_member",
      inviteToken: "member_token",
      inviteUsed: true,
      isActive: true,
    })
    .returning();
  const kv = createMockKV({
    "session:member_sid": JSON.stringify({
      userId: member.id,
      inviteToken: "member_token",
      role: "member",
    }),
  });
  return { member, env: createEnv({ SESSION_KV: kv }) };
}

const adminHeaders = { Cookie: "session_id=admin_sid" };
const memberHeaders = { Cookie: "session_id=member_sid" };

describe("GET /api/admin/members", () => {
  it("returns 401 without session", async () => {
    const res = await testApp.request(
      "http://localhost/api/admin/members",
      {},
      createEnv(),
    );
    expect(res.status).toBe(401);
  });

  it("returns 403 for member role", async () => {
    const { env } = await seedMemberAndEnv();
    const res = await testApp.request(
      "http://localhost/api/admin/members",
      { headers: memberHeaders },
      env,
    );
    expect(res.status).toBe(403);
  });

  it("returns member list for admin", async () => {
    const { env } = await seedAdminAndEnv();
    // Seed a second user
    await db.insert(schema.users).values({
      name: "Member",
      role: "member",
      lineUserId: null,
      inviteToken: "tok_member",
      inviteUsed: false,
      isActive: true,
    });

    const res = await testApp.request(
      "http://localhost/api/admin/members",
      { headers: adminHeaders },
      env,
    );
    expect(res.status).toBe(200);
    const json = (await res.json()) as unknown[];
    expect(json).toHaveLength(2);
    expect(json[0]).toMatchObject({
      name: "Admin User",
      role: "admin",
      lineUserId: "U_admin",
      inviteUsed: true,
      isActive: true,
    });
    expect(json[1]).toMatchObject({
      name: "Member",
      role: "member",
      lineUserId: null,
      inviteUsed: false,
      isActive: true,
    });
  });
});

describe("POST /api/admin/members", () => {
  it("returns 400 when name is missing", async () => {
    const { env } = await seedAdminAndEnv();
    const res = await testApp.request(
      "http://localhost/api/admin/members",
      {
        method: "POST",
        headers: { ...adminHeaders, "Content-Type": "application/json" },
        body: JSON.stringify({ role: "member" }),
      },
      env,
    );
    expect(res.status).toBe(400);
  });

  it("returns 400 when role is invalid", async () => {
    const { env } = await seedAdminAndEnv();
    const res = await testApp.request(
      "http://localhost/api/admin/members",
      {
        method: "POST",
        headers: { ...adminHeaders, "Content-Type": "application/json" },
        body: JSON.stringify({ name: "New", role: "superadmin" }),
      },
      env,
    );
    expect(res.status).toBe(400);
  });

  it("returns 400 when serviceRoles contains invalid value", async () => {
    const { env } = await seedAdminAndEnv();
    const res = await testApp.request(
      "http://localhost/api/admin/members",
      {
        method: "POST",
        headers: { ...adminHeaders, "Content-Type": "application/json" },
        body: JSON.stringify({ name: "New", serviceRoles: ["不正な役割"] }),
      },
      env,
    );
    expect(res.status).toBe(400);
  });

  it("creates a member with 201 and returns the new member", async () => {
    const { env } = await seedAdminAndEnv();
    const res = await testApp.request(
      "http://localhost/api/admin/members",
      {
        method: "POST",
        headers: { ...adminHeaders, "Content-Type": "application/json" },
        body: JSON.stringify({ name: "New Member", role: "member" }),
      },
      env,
    );
    expect(res.status).toBe(201);
    const json = await res.json();
    expect(json).toMatchObject({
      name: "New Member",
      role: "member",
      lineUserId: null,
      inviteUsed: false,
      isActive: true,
      serviceRoles: [],
    });
    expect(typeof (json as { inviteToken: string }).inviteToken).toBe("string");
  });

  it("creates member with serviceRoles", async () => {
    const { env } = await seedAdminAndEnv();
    const res = await testApp.request(
      "http://localhost/api/admin/members",
      {
        method: "POST",
        headers: { ...adminHeaders, "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Preacher",
          serviceRoles: ["説教", "司会"],
        }),
      },
      env,
    );
    expect(res.status).toBe(201);
    const json = await res.json();
    expect(json).toMatchObject({ serviceRoles: ["説教", "司会"] });
  });
});

describe("PUT /api/admin/members/:id", () => {
  it("returns 404 when member not found", async () => {
    const { env } = await seedAdminAndEnv();
    const res = await testApp.request(
      "http://localhost/api/admin/members/9999",
      {
        method: "PUT",
        headers: { ...adminHeaders, "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Updated" }),
      },
      env,
    );
    expect(res.status).toBe(404);
  });

  it("updates member and returns 200", async () => {
    const { env } = await seedAdminAndEnv();
    const [target] = await db
      .insert(schema.users)
      .values({
        name: "Old Name",
        role: "member",
        inviteToken: "tok_target",
      })
      .returning();

    const res = await testApp.request(
      `http://localhost/api/admin/members/${target.id}`,
      {
        method: "PUT",
        headers: { ...adminHeaders, "Content-Type": "application/json" },
        body: JSON.stringify({ name: "New Name", role: "admin" }),
      },
      env,
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toMatchObject({
      id: target.id,
      name: "New Name",
      role: "admin",
    });
  });

  it("updates serviceRoles and returns 200", async () => {
    const { env } = await seedAdminAndEnv();
    const [target] = await db
      .insert(schema.users)
      .values({ name: "Member", inviteToken: "tok_svc" })
      .returning();

    const res = await testApp.request(
      `http://localhost/api/admin/members/${target.id}`,
      {
        method: "PUT",
        headers: { ...adminHeaders, "Content-Type": "application/json" },
        body: JSON.stringify({ serviceRoles: ["奏楽", "受付"] }),
      },
      env,
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toMatchObject({ serviceRoles: ["奏楽", "受付"] });
  });

  it("returns 400 when serviceRoles contains invalid value on PUT", async () => {
    const { env } = await seedAdminAndEnv();
    const [target] = await db
      .insert(schema.users)
      .values({ name: "Member", inviteToken: "tok_inv" })
      .returning();

    const res = await testApp.request(
      `http://localhost/api/admin/members/${target.id}`,
      {
        method: "PUT",
        headers: { ...adminHeaders, "Content-Type": "application/json" },
        body: JSON.stringify({ serviceRoles: ["存在しない役割"] }),
      },
      env,
    );
    expect(res.status).toBe(400);
  });
});

describe("DELETE /api/admin/members/:id", () => {
  it("returns 404 when member not found", async () => {
    const { env } = await seedAdminAndEnv();
    const res = await testApp.request(
      "http://localhost/api/admin/members/9999",
      { method: "DELETE", headers: adminHeaders },
      env,
    );
    expect(res.status).toBe(404);
  });

  it("returns 400 when trying to deactivate self", async () => {
    const { admin, env } = await seedAdminAndEnv();
    const res = await testApp.request(
      `http://localhost/api/admin/members/${admin.id}`,
      { method: "DELETE", headers: adminHeaders },
      env,
    );
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json).toMatchObject({ error: "Cannot deactivate yourself" });
  });

  it("deactivates member with 200", async () => {
    const { env } = await seedAdminAndEnv();
    const [target] = await db
      .insert(schema.users)
      .values({ name: "Target", inviteToken: "tok_target" })
      .returning();

    const res = await testApp.request(
      `http://localhost/api/admin/members/${target.id}`,
      { method: "DELETE", headers: adminHeaders },
      env,
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true });

    // Verify the user is now inactive in DB
    const [row] = await db
      .select()
      .from(schema.users)
      .where(eq(schema.users.id, target.id));
    expect(row?.isActive).toBe(false);
  });
});

describe("POST /api/admin/members/:id/reactivate", () => {
  it("returns 401 without session", async () => {
    const res = await testApp.request(
      "http://localhost/api/admin/members/1/reactivate",
      { method: "POST" },
      createEnv(),
    );
    expect(res.status).toBe(401);
  });

  it("returns 400 for a non-numeric id", async () => {
    const { env } = await seedAdminAndEnv();
    const res = await testApp.request(
      "http://localhost/api/admin/members/abc/reactivate",
      { method: "POST", headers: adminHeaders },
      env,
    );
    expect(res.status).toBe(400);
  });

  it("returns 403 for member role", async () => {
    const { env } = await seedMemberAndEnv();
    const res = await testApp.request(
      "http://localhost/api/admin/members/1/reactivate",
      { method: "POST", headers: memberHeaders },
      env,
    );
    expect(res.status).toBe(403);
  });

  it("returns 404 when member not found", async () => {
    const { env } = await seedAdminAndEnv();
    const res = await testApp.request(
      "http://localhost/api/admin/members/9999/reactivate",
      { method: "POST", headers: adminHeaders },
      env,
    );
    expect(res.status).toBe(404);
  });

  it("reactivates a deactivated member", async () => {
    const { env } = await seedAdminAndEnv();
    const [target] = await db
      .insert(schema.users)
      .values({ name: "Target", inviteToken: "tok_target", isActive: false })
      .returning();

    const res = await testApp.request(
      `http://localhost/api/admin/members/${target.id}/reactivate`,
      { method: "POST", headers: adminHeaders },
      env,
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ id: target.id, isActive: true });

    const [row] = await db
      .select()
      .from(schema.users)
      .where(eq(schema.users.id, target.id));
    expect(row?.isActive).toBe(true);
  });

  it("issues a new invite token when the old invite was never used", async () => {
    const { env } = await seedAdminAndEnv();
    const [target] = await db
      .insert(schema.users)
      .values({ name: "Target", inviteToken: "tok_old", isActive: false })
      .returning();

    await testApp.request(
      `http://localhost/api/admin/members/${target.id}/reactivate`,
      { method: "POST", headers: adminHeaders },
      env,
    );

    const [row] = await db
      .select()
      .from(schema.users)
      .where(eq(schema.users.id, target.id));
    expect(row?.inviteToken).not.toBe("tok_old");
    expect(row?.inviteUsed).toBe(false);
  });

  it("keeps the LINE link but ends the old sessions of a member who had already signed in", async () => {
    const { env } = await seedAdminAndEnv();
    const [target] = await db
      .insert(schema.users)
      .values({
        name: "Target",
        inviteToken: "tok_used",
        inviteUsed: true,
        lineUserId: "U_target",
        isActive: false,
      })
      .returning();
    await env.SESSION_KV.put(
      "session:lost_phone",
      JSON.stringify({
        userId: target.id,
        inviteToken: "tok_used",
        role: "member",
        renewedAt: Date.now(),
      }),
    );

    await testApp.request(
      `http://localhost/api/admin/members/${target.id}/reactivate`,
      { method: "POST", headers: adminHeaders },
      env,
    );

    const [row] = await db
      .select()
      .from(schema.users)
      .where(eq(schema.users.id, target.id));
    expect(row?.lineUserId).toBe("U_target");
    expect(row?.inviteUsed).toBe(true);
    const me = await testApp.request(
      "http://localhost/api/auth/me",
      { headers: { Cookie: "session_id=lost_phone" } },
      env,
    );
    expect(me.status).toBe(401);
  });

  it("leaves an already-active member's pending invite untouched", async () => {
    const { env } = await seedAdminAndEnv();
    const [target] = await db
      .insert(schema.users)
      .values({ name: "Target", inviteToken: "tok_live", isActive: true })
      .returning();

    const res = await testApp.request(
      `http://localhost/api/admin/members/${target.id}/reactivate`,
      { method: "POST", headers: adminHeaders },
      env,
    );

    expect(res.status).toBe(200);
    const [row] = await db
      .select()
      .from(schema.users)
      .where(eq(schema.users.id, target.id));
    expect(row?.inviteToken).toBe("tok_live");
  });
});

describe("POST /api/admin/members/:id/reinvite", () => {
  it("returns 404 when member not found", async () => {
    const { env } = await seedAdminAndEnv();
    const res = await testApp.request(
      "http://localhost/api/admin/members/9999/reinvite",
      { method: "POST", headers: adminHeaders },
      env,
    );
    expect(res.status).toBe(404);
  });

  it("returns 400 and keeps the LINE link when trying to reinvite self", async () => {
    const { admin, env } = await seedAdminAndEnv();
    const res = await testApp.request(
      `http://localhost/api/admin/members/${admin.id}/reinvite`,
      { method: "POST", headers: adminHeaders },
      env,
    );
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json).toMatchObject({ error: "Cannot reinvite yourself" });
    const row = await db.query.users.findFirst({
      where: eq(schema.users.id, admin.id),
    });
    expect(row).toMatchObject({
      lineUserId: "U_admin",
      inviteToken: "admin_token",
      inviteUsed: true,
    });
  });

  it("resets LINE link and generates new invite token", async () => {
    const { env } = await seedAdminAndEnv();
    const [target] = await db
      .insert(schema.users)
      .values({
        name: "Linked Member",
        lineUserId: "U_old",
        inviteToken: "old_token",
        inviteUsed: true,
      })
      .returning();
    await env.SESSION_KV.put(
      "session:lost_phone",
      JSON.stringify({
        userId: target.id,
        inviteToken: "old_token",
        role: "member",
        renewedAt: Date.now(),
      }),
    );

    const res = await testApp.request(
      `http://localhost/api/admin/members/${target.id}/reinvite`,
      { method: "POST", headers: adminHeaders },
      env,
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toMatchObject({
      id: target.id,
      lineUserId: null,
      inviteUsed: false,
    });
    // New token must differ from old
    expect((json as { inviteToken: string }).inviteToken).not.toBe("old_token");

    // The same LINE account registering again must not revive the old session
    await db
      .update(schema.users)
      .set({ lineUserId: "U_old", inviteUsed: true })
      .where(eq(schema.users.id, target.id));
    const me = await testApp.request(
      "http://localhost/api/auth/me",
      { headers: { Cookie: "session_id=lost_phone" } },
      env,
    );
    expect(me.status).toBe(401);
  });
});
