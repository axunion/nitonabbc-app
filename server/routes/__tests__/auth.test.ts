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

describe("GET /api/auth/login", () => {
  it("redirects to LINE authorization URL", async () => {
    const env = createEnv();
    const res = await testApp.request(
      "http://localhost/api/auth/login",
      {},
      env,
    );
    expect(res.status).toBe(302);
    const location = res.headers.get("Location") ?? "";
    expect(location).toContain("access.line.me");
    expect(location).toContain("client_id=test_channel_id");
    expect(new URL(location).searchParams.get("scope")).toBe("profile");
  });

  it("leaves LINE auto login on by default and turns it off with ?auto=off", async () => {
    const byDefault = await testApp.request(
      "http://localhost/api/auth/login",
      {},
      createEnv(),
    );
    expect(byDefault.headers.get("Location")).not.toContain(
      "disable_auto_login",
    );
    const off = await testApp.request(
      "http://localhost/api/auth/login?auto=off",
      {},
      createEnv(),
    );
    expect(off.headers.get("Location")).toContain("disable_auto_login=true");
  });

  it("stores oauth state in KV with 10-minute TTL", async () => {
    const kv = createMockKV();
    const env = createEnv({ SESSION_KV: kv });
    await testApp.request("http://localhost/api/auth/login", {}, env);
    expect(kv.put).toHaveBeenCalledWith(
      expect.stringMatching(/^oauth_state:/),
      "1",
      { expirationTtl: 600 },
    );
  });

  it("sets an HttpOnly oauth_state cookie bound to the state", async () => {
    const env = createEnv();
    const res = await testApp.request(
      "http://localhost/api/auth/login",
      {},
      env,
    );
    const location = res.headers.get("Location") ?? "";
    const state = new URL(location).searchParams.get("state");
    const setCookie = res.headers.get("Set-Cookie") ?? "";
    expect(setCookie).toContain(`oauth_state=${state}`);
    expect(setCookie).toContain("HttpOnly");
  });
});

describe("GET /api/auth/callback", () => {
  it("redirects with auth_failed when code and state are missing", async () => {
    const res = await testApp.request(
      "http://localhost/api/auth/callback",
      {},
      createEnv(),
    );
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toContain("error=auth_failed");
  });

  it("redirects with state_mismatch when state is not found in KV", async () => {
    const res = await testApp.request(
      "http://localhost/api/auth/callback?code=testcode&state=invalid_state",
      { headers: { Cookie: "oauth_state=invalid_state" } },
      createEnv(),
    );
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toContain("error=state_mismatch");
  });

  it("redirects with state_mismatch when the oauth_state cookie is missing", async () => {
    const state = "valid_state";
    const kv = createMockKV({ [`oauth_state:${state}`]: "1" });
    const env = createEnv({ SESSION_KV: kv });
    const res = await testApp.request(
      `http://localhost/api/auth/callback?code=testcode&state=${state}`,
      {},
      env,
    );
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toContain("error=state_mismatch");
  });

  it("redirects with state_mismatch when the oauth_state cookie does not match the query state", async () => {
    const state = "valid_state";
    const kv = createMockKV({ [`oauth_state:${state}`]: "1" });
    const env = createEnv({ SESSION_KV: kv });
    const res = await testApp.request(
      `http://localhost/api/auth/callback?code=testcode&state=${state}`,
      { headers: { Cookie: "oauth_state=attacker_state" } },
      env,
    );
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toContain("error=state_mismatch");
  });

  it.each([
    ["the state cookie is missing", "code=testcode&", "", true],
    [
      "the user cancels on LINE",
      "error=access_denied&",
      "oauth_state=invite-abc",
      true,
    ],
    ["the state has expired", "code=testcode&", "", false],
  ])(
    "asks to reopen the invite link when an invite flow fails because %s",
    async (_, query, cookie, stored) => {
      const kv = createMockKV(
        stored
          ? { "oauth_state:invite-abc": JSON.stringify({ inviteToken: "tok" }) }
          : {},
      );
      const res = await testApp.request(
        `http://localhost/api/auth/callback?${query}state=invite-abc`,
        { headers: { Cookie: cookie } },
        createEnv({ SESSION_KV: kv }),
      );
      expect(res.status).toBe(302);
      expect(res.headers.get("Location")).toBe("/?error=invite_interrupted");
      expect(res.headers.get("Set-Cookie") ?? "").not.toContain("session_id=");
    },
  );

  it("redirects with auth_failed when LINE token exchange fails", async () => {
    const state = "valid_state";
    const kv = createMockKV({ [`oauth_state:${state}`]: "1" });
    const env = createEnv({ SESSION_KV: kv });
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response(null, { status: 400 }),
    );
    const res = await testApp.request(
      `http://localhost/api/auth/callback?code=testcode&state=${state}`,
      { headers: { Cookie: `oauth_state=${state}` } },
      env,
    );
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toContain("error=auth_failed");
  });

  it("redirects with auth_failed when LINE profile fetch fails", async () => {
    const state = "valid_state";
    const kv = createMockKV({ [`oauth_state:${state}`]: "1" });
    const env = createEnv({ SESSION_KV: kv });
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ access_token: "token" }), {
          status: 200,
        }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 500 }));
    const res = await testApp.request(
      `http://localhost/api/auth/callback?code=testcode&state=${state}`,
      { headers: { Cookie: `oauth_state=${state}` } },
      env,
    );
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toContain("error=auth_failed");
  });

  it("redirects to /?error=not_registered when user not found in DB", async () => {
    const state = "valid_state";
    const kv = createMockKV({ [`oauth_state:${state}`]: "1" });
    const env = createEnv({ SESSION_KV: kv });
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ access_token: "token" }), {
          status: 200,
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ userId: "U1234" }), { status: 200 }),
      );
    const res = await testApp.request(
      `http://localhost/api/auth/callback?code=testcode&state=${state}`,
      { headers: { Cookie: `oauth_state=${state}` } },
      env,
    );
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toContain("error=not_registered");
  });

  it("links LINE account and creates session for invite callback", async () => {
    // Seed user with invite token
    const [inviteUser] = await db
      .insert(schema.users)
      .values({
        name: "New Member",
        role: "member",
        inviteToken: "invite-token-abc",
        inviteUsed: false,
        isActive: true,
      })
      .returning();

    const state = "invite_state";
    const kv = createMockKV({
      [`oauth_state:${state}`]: JSON.stringify({
        inviteToken: "invite-token-abc",
      }),
    });
    const env = createEnv({ SESSION_KV: kv });

    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ access_token: "token" }), {
          status: 200,
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ userId: "U_new_line" }), { status: 200 }),
      );

    const res = await testApp.request(
      `http://localhost/api/auth/callback?code=testcode&state=${state}`,
      { headers: { Cookie: `oauth_state=${state}` } },
      env,
    );
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toBe("/");
    expect(res.headers.get("Set-Cookie")).toContain("session_id=");

    // Verify LINE was linked and session stored
    expect(kv.put).toHaveBeenCalledWith(
      expect.stringMatching(/^session:/),
      expect.stringContaining(`"userId":${inviteUser.id}`),
      { expirationTtl: 60 * 60 * 24 * 30 },
    );
  });

  it("redirects with error when LINE ID is already used by another user on invite callback", async () => {
    // One user with the invite token, another already linked with this LINE ID
    await db.insert(schema.users).values([
      {
        name: "New Member",
        inviteToken: "invite-token-dup",
        inviteUsed: false,
        isActive: true,
      },
      {
        name: "Existing",
        lineUserId: "U_duplicate",
        inviteToken: "other-token",
        inviteUsed: true,
        isActive: true,
      },
    ]);

    const state = "invite_state";
    const kv = createMockKV({
      [`oauth_state:${state}`]: JSON.stringify({
        inviteToken: "invite-token-dup",
      }),
    });
    const env = createEnv({ SESSION_KV: kv });

    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ access_token: "token" }), {
          status: 200,
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ userId: "U_duplicate" }), {
          status: 200,
        }),
      );

    const res = await testApp.request(
      `http://localhost/api/auth/callback?code=testcode&state=${state}`,
      { headers: { Cookie: `oauth_state=${state}` } },
      env,
    );
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toContain("error=line_already_linked");
  });

  it("creates session, sets cookie, and redirects to / on success", async () => {
    // Seed a user with the LINE ID
    const [user] = await db
      .insert(schema.users)
      .values({
        name: "Test User",
        role: "member",
        lineUserId: "U1234",
        inviteToken: "tok_user",
        inviteUsed: true,
        isActive: true,
      })
      .returning();

    const state = "valid_state";
    const kv = createMockKV({ [`oauth_state:${state}`]: "1" });
    const env = createEnv({ SESSION_KV: kv });

    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ access_token: "token" }), {
          status: 200,
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ userId: "U1234" }), { status: 200 }),
      );

    const res = await testApp.request(
      `http://localhost/api/auth/callback?code=testcode&state=${state}`,
      { headers: { Cookie: `oauth_state=${state}` } },
      env,
    );
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toBe("/");
    expect(res.headers.get("Set-Cookie")).toContain("session_id=");
    expect(kv.put).toHaveBeenCalledWith(
      expect.stringMatching(/^session:/),
      expect.stringContaining(`"userId":${user.id}`),
      { expirationTtl: 60 * 60 * 24 * 30 },
    );
  });
});

describe("POST /api/auth/logout", () => {
  it("deletes session from KV and returns 204", async () => {
    const kv = createMockKV({ "session:test_sid": '{"userId":1}' });
    const env = createEnv({ SESSION_KV: kv });
    const res = await testApp.request(
      "http://localhost/api/auth/logout",
      { method: "POST", headers: { Cookie: "session_id=test_sid" } },
      env,
    );
    expect(res.status).toBe(204);
    expect(kv.delete).toHaveBeenCalledWith("session:test_sid");
  });

  it("returns 204 even without session cookie", async () => {
    const res = await testApp.request(
      "http://localhost/api/auth/logout",
      { method: "POST" },
      createEnv(),
    );
    expect(res.status).toBe(204);
  });
});

describe("GET /api/auth/me", () => {
  it("returns 401 when no session cookie", async () => {
    const res = await testApp.request(
      "http://localhost/api/auth/me",
      {},
      createEnv(),
    );
    expect(res.status).toBe(401);
  });

  it("returns 401 when session is not found in KV", async () => {
    const res = await testApp.request(
      "http://localhost/api/auth/me",
      { headers: { Cookie: "session_id=ghost" } },
      createEnv(),
    );
    expect(res.status).toBe(401);
  });

  it("returns 401 when user is inactive", async () => {
    const [user] = await db
      .insert(schema.users)
      .values({
        name: "Inactive User",
        lineUserId: "U1234",
        inviteToken: "tok_inactive",
        inviteUsed: true,
        isActive: false,
      })
      .returning();
    const kv = createMockKV({
      "session:sid": JSON.stringify({
        userId: user.id,
        lineUserId: "U1234",
        role: "member",
      }),
    });
    const res = await testApp.request(
      "http://localhost/api/auth/me",
      { headers: { Cookie: "session_id=sid" } },
      createEnv({ SESSION_KV: kv }),
    );
    expect(res.status).toBe(401);
  });

  it.each([
    ["unlinked by a reinvite", null],
    ["relinked to another LINE account", "U_correct"],
  ])(
    "returns 401 when the member was %s after login",
    async (_, lineUserId) => {
      const [user] = await db
        .insert(schema.users)
        .values({
          name: "Reinvited User",
          role: "member",
          lineUserId,
          inviteToken: "tok_reinvited",
          inviteUsed: lineUserId !== null,
          isActive: true,
        })
        .returning();
      const kv = createMockKV({
        "session:sid": JSON.stringify({
          userId: user.id,
          lineUserId: "U_wrong",
          role: "member",
        }),
      });
      const res = await testApp.request(
        "http://localhost/api/auth/me",
        { headers: { Cookie: "session_id=sid" } },
        createEnv({ SESSION_KV: kv }),
      );
      expect(res.status).toBe(401);
    },
  );

  it("returns user info for a valid session", async () => {
    const [user] = await db
      .insert(schema.users)
      .values({
        name: "Test User",
        role: "member",
        lineUserId: "U1234",
        inviteToken: "tok_user",
        inviteUsed: true,
        isActive: true,
      })
      .returning();
    const kv = createMockKV({
      "session:sid": JSON.stringify({
        userId: user.id,
        lineUserId: "U1234",
        role: "member",
      }),
    });
    const res = await testApp.request(
      "http://localhost/api/auth/me",
      { headers: { Cookie: "session_id=sid" } },
      createEnv({ SESSION_KV: kv }),
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toMatchObject({
      id: user.id,
      name: "Test User",
      role: "member",
    });
  });

  describe("session renewal", () => {
    const DAY_MS = 24 * 60 * 60 * 1000;

    async function requestMe(
      renewedAt: number | undefined,
      {
        isActive = true,
        lineUserId = "U1234",
        putFails = false,
      }: { isActive?: boolean; lineUserId?: string; putFails?: boolean } = {},
    ) {
      const [user] = await db
        .insert(schema.users)
        .values({
          name: "Test User",
          lineUserId,
          inviteToken: "tok_user",
          inviteUsed: true,
          isActive,
        })
        .returning();
      const kv = createMockKV({
        "session:sid": JSON.stringify({
          userId: user.id,
          lineUserId: "U1234",
          role: "member",
          renewedAt,
        }),
      });
      if (putFails) vi.mocked(kv.put).mockRejectedValue(new Error("429"));
      const res = await testApp.request(
        "http://localhost/api/auth/me",
        { headers: { Cookie: "session_id=sid" } },
        createEnv({ SESSION_KV: kv }),
      );
      return { res, kv };
    }

    it.each([
      ["was last renewed over a day ago", () => Date.now() - 2 * DAY_MS],
      ["predates renewal", () => undefined],
    ])("extends a session that %s", async (_, renewedAt) => {
      const { res, kv } = await requestMe(renewedAt());
      expect(res.status).toBe(200);
      expect(kv.put).toHaveBeenCalledWith(
        "session:sid",
        expect.stringContaining('"renewedAt":'),
        { expirationTtl: 60 * 60 * 24 * 30 },
      );
      const setCookie = res.headers.get("Set-Cookie") ?? "";
      expect(setCookie).toContain("session_id=sid");
      expect(setCookie).toContain("HttpOnly");
    });

    it("still serves the request when the renewal write fails", async () => {
      const { res } = await requestMe(undefined, { putFails: true });
      expect(res.status).toBe(200);
    });

    it.each([
      ["deactivated", { isActive: false }],
      ["relinked to another LINE account", { lineUserId: "U_other" }],
    ])(
      "does not extend the session of a member who was %s",
      async (_, opts) => {
        const { res, kv } = await requestMe(undefined, opts);
        expect(res.status).toBe(401);
        expect(kv.put).not.toHaveBeenCalled();
        expect(res.headers.get("Set-Cookie")).toBeNull();
      },
    );

    it("does not write again within a day", async () => {
      const { res, kv } = await requestMe(Date.now() - DAY_MS / 2);
      expect(res.status).toBe(200);
      expect(kv.put).not.toHaveBeenCalled();
      expect(res.headers.get("Set-Cookie")).toBeNull();
    });
  });

  it("bypasses auth and returns dev user when DEV_AUTH=true", async () => {
    const res = await testApp.request(
      "http://localhost/api/auth/me",
      {},
      createEnv({ DEV_AUTH: "true" }),
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toMatchObject({ name: "Dev Admin", role: "admin" });
  });
});
