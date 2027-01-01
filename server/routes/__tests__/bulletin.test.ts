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

async function seedMemberAndEnv() {
  const [user] = await db
    .insert(schema.users)
    .values({
      name: "Member",
      role: "member",
      lineUserId: "U_member",
      inviteToken: "member_token",
      inviteUsed: true,
      isActive: true,
    })
    .returning();
  const kv = createMockKV({
    "session:member_sid": JSON.stringify({
      userId: user.id,
      inviteToken: "member_token",
      role: "member",
    }),
  });
  return { user, env: createEnv({ SESSION_KV: kv }) };
}

const memberHeaders = { Cookie: "session_id=member_sid" };

const sampleSections = [
  {
    id: "worship",
    type: "worship-program",
    label: "礼拝プログラム",
    data: [{ type: "hymn", label: "賛美歌", details: "312番" }],
  },
  {
    id: "announcements",
    type: "announcements",
    label: "お知らせ",
    data: [{ content: "来週は合同礼拝です" }],
  },
  {
    id: "assignments",
    type: "assignments",
    label: "奉仕当番",
    data: { 受付: "田中", 音響: "佐藤" },
  },
];

// --- GET /api/bulletin ---

describe("GET /api/bulletin", () => {
  it("returns 401 without session", async () => {
    const res = await testApp.request(
      "http://localhost/api/bulletin",
      {},
      createEnv(),
    );
    expect(res.status).toBe(401);
  });

  it("returns empty array when no bulletins", async () => {
    const { env } = await seedMemberAndEnv();
    const res = await testApp.request(
      "http://localhost/api/bulletin",
      { headers: memberHeaders },
      env,
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect((json as { bulletins: unknown[] }).bulletins).toEqual([]);
    expect(typeof (json as { nextSunday: string }).nextSunday).toBe("string");
  });

  describe("nextSunday uses Japan time", () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    async function nextSundayAt(iso: string): Promise<string> {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date(iso));
      const { env } = await seedMemberAndEnv();
      const res = await testApp.request(
        "http://localhost/api/bulletin",
        { headers: memberHeaders },
        env,
      );
      return ((await res.json()) as { nextSunday: string }).nextSunday;
    }

    it("returns the following Sunday early on Monday JST (still Sunday in UTC)", async () => {
      // 2026-11-09 05:00 JST (Mon) = 2026-11-08 20:00 UTC (Sun)
      expect(await nextSundayAt("2026-11-08T20:00:00Z")).toBe("2026-11-15");
    });

    it("returns today on Sunday JST", async () => {
      // 2026-11-08 08:00 JST (Sun) = 2026-11-07 23:00 UTC (Sat)
      expect(await nextSundayAt("2026-11-07T23:00:00Z")).toBe("2026-11-08");
    });

    it("rolls over month and year boundaries", async () => {
      // 2026-12-28 12:00 JST (Mon)
      expect(await nextSundayAt("2026-12-28T03:00:00Z")).toBe("2027-01-03");
    });
  });

  it("returns bulletins ordered by service_date desc", async () => {
    const { user, env } = await seedMemberAndEnv();
    await db.insert(schema.bulletins).values([
      {
        serviceDate: "2025-01-05",
        sections: [],
        createdBy: user.id,
        updatedBy: user.id,
      },
      {
        serviceDate: "2025-01-12",
        sections: [],
        createdBy: user.id,
        updatedBy: user.id,
      },
    ]);

    const res = await testApp.request(
      "http://localhost/api/bulletin",
      { headers: memberHeaders },
      env,
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    const list = (json as { bulletins: { serviceDate: string }[] }).bulletins;
    expect(list).toHaveLength(2);
    expect(list[0].serviceDate).toBe("2025-01-12");
    expect(list[1].serviceDate).toBe("2025-01-05");
  });
});

// --- GET /api/bulletin/:id ---

describe("GET /api/bulletin/:id", () => {
  it("returns 401 without session", async () => {
    const res = await testApp.request(
      "http://localhost/api/bulletin/1",
      {},
      createEnv(),
    );
    expect(res.status).toBe(401);
  });

  it("returns 404 when bulletin not found", async () => {
    const { env } = await seedMemberAndEnv();
    const res = await testApp.request(
      "http://localhost/api/bulletin/9999",
      { headers: memberHeaders },
      env,
    );
    expect(res.status).toBe(404);
  });

  it("returns bulletin detail", async () => {
    const { user, env } = await seedMemberAndEnv();
    const [bulletin] = await db
      .insert(schema.bulletins)
      .values({
        serviceDate: "2025-01-05",
        sections: sampleSections as never,
        createdBy: user.id,
        updatedBy: user.id,
      })
      .returning();

    const res = await testApp.request(
      `http://localhost/api/bulletin/${bulletin.id}`,
      { headers: memberHeaders },
      env,
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toMatchObject({
      id: bulletin.id,
      serviceDate: "2025-01-05",
      sections: sampleSections,
    });
  });
});

// --- POST /api/bulletin ---

describe("POST /api/bulletin", () => {
  it("returns 401 without session", async () => {
    const res = await testApp.request(
      "http://localhost/api/bulletin",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ serviceDate: "2025-01-05" }),
      },
      createEnv(),
    );
    expect(res.status).toBe(401);
  });

  it("returns 400 without serviceDate", async () => {
    const { env } = await seedMemberAndEnv();
    const res = await testApp.request(
      "http://localhost/api/bulletin",
      {
        method: "POST",
        headers: { ...memberHeaders, "Content-Type": "application/json" },
        body: JSON.stringify({}),
      },
      env,
    );
    expect(res.status).toBe(400);
  });

  it("returns 400 with invalid date format", async () => {
    const { env } = await seedMemberAndEnv();
    const res = await testApp.request(
      "http://localhost/api/bulletin",
      {
        method: "POST",
        headers: { ...memberHeaders, "Content-Type": "application/json" },
        body: JSON.stringify({ serviceDate: "not-a-date" }),
      },
      env,
    );
    expect(res.status).toBe(400);
  });

  it("creates a bulletin and returns 201", async () => {
    const { env } = await seedMemberAndEnv();
    const res = await testApp.request(
      "http://localhost/api/bulletin",
      {
        method: "POST",
        headers: { ...memberHeaders, "Content-Type": "application/json" },
        body: JSON.stringify({
          serviceDate: "2025-01-05",
          sections: sampleSections,
        }),
      },
      env,
    );
    expect(res.status).toBe(201);
    const json = await res.json();
    expect(json).toMatchObject({ serviceDate: "2025-01-05" });
  });

  it("returns 409 for duplicate service date", async () => {
    const { user, env } = await seedMemberAndEnv();
    await db.insert(schema.bulletins).values({
      serviceDate: "2025-01-05",
      sections: [],
      createdBy: user.id,
      updatedBy: user.id,
    });

    const res = await testApp.request(
      "http://localhost/api/bulletin",
      {
        method: "POST",
        headers: { ...memberHeaders, "Content-Type": "application/json" },
        body: JSON.stringify({ serviceDate: "2025-01-05" }),
      },
      env,
    );
    expect(res.status).toBe(409);
  });
});

// --- POST /api/bulletin/generate ---

describe("POST /api/bulletin/generate", () => {
  it("returns 401 without session", async () => {
    const res = await testApp.request(
      "http://localhost/api/bulletin/generate",
      { method: "POST" },
      createEnv(),
    );
    expect(res.status).toBe(401);
  });

  it("generates bulletin from template with 201", async () => {
    const { env } = await seedMemberAndEnv();
    const res = await testApp.request(
      "http://localhost/api/bulletin/generate",
      {
        method: "POST",
        headers: { ...memberHeaders, "Content-Type": "application/json" },
        body: JSON.stringify({ serviceDate: "2025-06-01" }),
      },
      env,
    );
    expect(res.status).toBe(201);
    const json = await res.json();
    expect(json).toMatchObject({ serviceDate: "2025-06-01" });
  });

  it("returns 400 for a malformed serviceDate", async () => {
    const { env } = await seedMemberAndEnv();
    const res = await testApp.request(
      "http://localhost/api/bulletin/generate",
      {
        method: "POST",
        headers: { ...memberHeaders, "Content-Type": "application/json" },
        body: JSON.stringify({ serviceDate: "06/01/2025" }),
      },
      env,
    );
    expect(res.status).toBe(400);
  });

  it("generates from the default template when none is saved", async () => {
    const { env } = await seedMemberAndEnv();
    const res = await testApp.request(
      "http://localhost/api/bulletin/generate",
      {
        method: "POST",
        headers: { ...memberHeaders, "Content-Type": "application/json" },
        body: JSON.stringify({ serviceDate: "2025-06-08" }),
      },
      env,
    );
    expect(res.status).toBe(201);
    const created = (await res.json()) as { id: number };

    const detailRes = await testApp.request(
      `http://localhost/api/bulletin/${created.id}`,
      { headers: memberHeaders },
      env,
    );
    const detail = (await detailRes.json()) as { sections: { id: string }[] };
    expect(detail.sections).toHaveLength(14);
    expect(detail.sections[0].id).toBe("morning");
  });

  it("returns 409 for duplicate service date on generate", async () => {
    const { user, env } = await seedMemberAndEnv();
    await db.insert(schema.bulletins).values({
      serviceDate: "2025-06-01",
      sections: [],
      createdBy: user.id,
      updatedBy: user.id,
    });

    const res = await testApp.request(
      "http://localhost/api/bulletin/generate",
      {
        method: "POST",
        headers: { ...memberHeaders, "Content-Type": "application/json" },
        body: JSON.stringify({ serviceDate: "2025-06-01" }),
      },
      env,
    );
    expect(res.status).toBe(409);
  });
});

// --- PUT /api/bulletin/:id ---

describe("PUT /api/bulletin/:id", () => {
  it("returns 401 without session", async () => {
    const res = await testApp.request(
      "http://localhost/api/bulletin/1",
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      },
      createEnv(),
    );
    expect(res.status).toBe(401);
  });

  it("returns 404 when bulletin not found", async () => {
    const { env } = await seedMemberAndEnv();
    const res = await testApp.request(
      "http://localhost/api/bulletin/9999",
      {
        method: "PUT",
        headers: { ...memberHeaders, "Content-Type": "application/json" },
        body: JSON.stringify({ serviceDate: "2025-01-05" }),
      },
      env,
    );
    expect(res.status).toBe(404);
  });

  it("returns 409 when changing to a date that already has a bulletin", async () => {
    const { user, env } = await seedMemberAndEnv();
    const [first, second] = await db
      .insert(schema.bulletins)
      .values([
        {
          serviceDate: "2025-01-05",
          sections: [],
          createdBy: user.id,
          updatedBy: user.id,
        },
        {
          serviceDate: "2025-01-12",
          sections: [],
          createdBy: user.id,
          updatedBy: user.id,
        },
      ])
      .returning();

    const res = await testApp.request(
      `http://localhost/api/bulletin/${second.id}`,
      {
        method: "PUT",
        headers: { ...memberHeaders, "Content-Type": "application/json" },
        body: JSON.stringify({ serviceDate: first.serviceDate }),
      },
      env,
    );
    expect(res.status).toBe(409);
    const unchanged = await db.query.bulletins.findFirst({
      where: (b, { eq }) => eq(b.id, second.id),
    });
    expect(unchanged?.serviceDate).toBe("2025-01-12");
  });

  it("returns 400 for invalid serviceDate format", async () => {
    const { user, env } = await seedMemberAndEnv();
    const [bulletin] = await db
      .insert(schema.bulletins)
      .values({
        serviceDate: "2025-01-05",
        sections: [],
        createdBy: user.id,
        updatedBy: user.id,
      })
      .returning();

    const res = await testApp.request(
      `http://localhost/api/bulletin/${bulletin.id}`,
      {
        method: "PUT",
        headers: { ...memberHeaders, "Content-Type": "application/json" },
        body: JSON.stringify({ serviceDate: "not-a-date" }),
      },
      env,
    );
    expect(res.status).toBe(400);
  });

  it("updates bulletin and returns 200", async () => {
    const { user, env } = await seedMemberAndEnv();
    const [bulletin] = await db
      .insert(schema.bulletins)
      .values({
        serviceDate: "2025-01-05",
        sections: [],
        createdBy: user.id,
        updatedBy: user.id,
      })
      .returning();

    const res = await testApp.request(
      `http://localhost/api/bulletin/${bulletin.id}`,
      {
        method: "PUT",
        headers: { ...memberHeaders, "Content-Type": "application/json" },
        body: JSON.stringify({
          serviceDate: "2025-01-12",
          sections: sampleSections,
        }),
      },
      env,
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toMatchObject({
      serviceDate: "2025-01-12",
      sections: sampleSections,
    });
  });
});

describe("PUT /api/bulletin/:id — concurrent section edits", () => {
  const verse = (text: string) => ({
    id: "verse",
    type: "weekly-verse",
    label: "今週のみことば",
    data: { reference: "", text },
  });
  const song = (title: string) => ({
    id: "song",
    type: "monthly-song",
    label: "今月の歌",
    data: { title, lyrics: "" },
  });

  async function seedTwoSections() {
    const { user, env } = await seedMemberAndEnv();
    const [bulletin] = await db
      .insert(schema.bulletins)
      .values({
        serviceDate: "2025-01-05",
        sections: [verse("old"), song("old")] as never,
        createdBy: user.id,
        updatedBy: user.id,
      })
      .returning();
    const put = (body: unknown) =>
      testApp.request(
        `http://localhost/api/bulletin/${bulletin.id}`,
        {
          method: "PUT",
          headers: { ...memberHeaders, "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
        env,
      );
    const storedSections = async () =>
      (
        await db.query.bulletins.findFirst({
          where: (b, { eq }) => eq(b.id, bulletin.id),
        })
      )?.sections;
    return { put, storedSections };
  }

  it("keeps a section someone else saved when another section is saved", async () => {
    const { put, storedSections } = await seedTwoSections();

    // Both members loaded the "old" sections; each saves only their own
    await put({ sections: [verse("A")], baseSections: [verse("old")] });
    const res = await put({
      sections: [song("B")],
      baseSections: [song("old")],
    });

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      sections: [verse("A"), song("B")],
    });
    expect(await storedSections()).toEqual([verse("A"), song("B")]);
  });

  it("keeps both sections when the two requests overlap", async () => {
    const { put, storedSections } = await seedTwoSections();

    const responses = await Promise.all([
      put({ sections: [verse("A")], baseSections: [verse("old")] }),
      put({ sections: [song("B")], baseSections: [song("old")] }),
    ]);

    expect(responses.map((r) => r.status)).toEqual([200, 200]);
    expect(await storedSections()).toEqual([verse("A"), song("B")]);
  });

  it("returns 409 and saves nothing when the same section changed since it was loaded", async () => {
    const { put, storedSections } = await seedTwoSections();

    await put({ sections: [verse("A")], baseSections: [verse("old")] });
    const res = await put({
      sections: [verse("B"), song("B")],
      baseSections: [verse("old"), song("old")],
    });

    expect(res.status).toBe(409);
    expect(await storedSections()).toEqual([verse("A"), song("old")]);
  });

  it("accepts only one of two overlapping saves of the same section", async () => {
    const { put, storedSections } = await seedTwoSections();

    const responses = await Promise.all([
      put({ sections: [verse("A")], baseSections: [verse("old")] }),
      put({ sections: [verse("B")], baseSections: [verse("old")] }),
    ]);

    expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
    const winner = responses[0].status === 200 ? "A" : "B";
    expect(await storedSections()).toEqual([verse(winner), song("old")]);
  });

  it("accepts a retry of a save that was already stored", async () => {
    const { put, storedSections } = await seedTwoSections();
    const body = { sections: [verse("A")], baseSections: [verse("old")] };

    await put(body);
    const res = await put(body);

    expect(res.status).toBe(200);
    expect(await storedSections()).toEqual([verse("A"), song("old")]);
  });

  it("overwrites the same section once the latest version is the base", async () => {
    const { put, storedSections } = await seedTwoSections();

    await put({ sections: [verse("A")], baseSections: [verse("old")] });
    const res = await put({
      sections: [verse("B")],
      baseSections: [verse("A")],
    });

    expect(res.status).toBe(200);
    expect(await storedSections()).toEqual([verse("B"), song("old")]);
  });

  it("leaves the sections alone when only the date changes", async () => {
    const { put, storedSections } = await seedTwoSections();

    const res = await put({ serviceDate: "2025-01-12" });

    expect(res.status).toBe(200);
    expect(await storedSections()).toEqual([verse("old"), song("old")]);
  });
});

// --- DELETE /api/bulletin/:id ---

describe("DELETE /api/bulletin/:id", () => {
  it("returns 401 without session", async () => {
    const res = await testApp.request(
      "http://localhost/api/bulletin/1",
      { method: "DELETE" },
      createEnv(),
    );
    expect(res.status).toBe(401);
  });

  it("returns 404 when bulletin not found", async () => {
    const { env } = await seedMemberAndEnv();
    const res = await testApp.request(
      "http://localhost/api/bulletin/9999",
      { method: "DELETE", headers: memberHeaders },
      env,
    );
    expect(res.status).toBe(404);
  });

  it("deletes bulletin and returns 200", async () => {
    const { user, env } = await seedMemberAndEnv();
    const [bulletin] = await db
      .insert(schema.bulletins)
      .values({
        serviceDate: "2025-01-05",
        sections: [],
        createdBy: user.id,
        updatedBy: user.id,
      })
      .returning();

    const res = await testApp.request(
      `http://localhost/api/bulletin/${bulletin.id}`,
      { method: "DELETE", headers: memberHeaders },
      env,
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true });
  });
});

// --- Generate: default template section shapes ---

describe("POST /api/bulletin/generate — section data shapes", () => {
  it("generates monthly-song with lyrics field", async () => {
    const { env } = await seedMemberAndEnv();
    const res = await testApp.request(
      "http://localhost/api/bulletin/generate",
      {
        method: "POST",
        headers: { ...memberHeaders, "Content-Type": "application/json" },
        body: JSON.stringify({ serviceDate: "2025-07-06" }),
      },
      env,
    );
    expect(res.status).toBe(201);
    const json = (await res.json()) as {
      sections: { type: string; data: unknown }[];
    };
    const song = json.sections.find((s) => s.type === "monthly-song");
    expect(song?.data).toMatchObject({ title: "", lyrics: "" });
  });

  it("generates weekly-prayer with string[] per day", async () => {
    const { env } = await seedMemberAndEnv();
    const res = await testApp.request(
      "http://localhost/api/bulletin/generate",
      {
        method: "POST",
        headers: { ...memberHeaders, "Content-Type": "application/json" },
        body: JSON.stringify({ serviceDate: "2025-07-13" }),
      },
      env,
    );
    expect(res.status).toBe(201);
    const json = (await res.json()) as {
      sections: { type: string; data: unknown }[];
    };
    const prayer = json.sections.find((s) => s.type === "weekly-prayer");
    // Data must be an object where each value is an array of strings
    expect(prayer?.data).toBeDefined();
    const data = prayer?.data as Record<string, unknown>;
    for (const val of Object.values(data)) {
      expect(Array.isArray(val)).toBe(true);
    }
  });
});

// --- Generate: copies from the previous bulletin ---

describe("POST /api/bulletin/generate — copies from previous bulletin", () => {
  it("copies assignments, monthly-song, birthdays, and weekly-prayer from the most recent bulletin", async () => {
    const { user, env } = await seedMemberAndEnv();
    await db.insert(schema.settings).values({
      key: "bulletin_template",
      value: JSON.stringify([
        {
          id: "assign",
          type: "assignments",
          label: "奉仕当番",
          visible: true,
          config: { roles: ["司会"] },
        },
        {
          id: "song",
          type: "monthly-song",
          label: "今月の歌",
          visible: true,
          config: {},
        },
        {
          id: "birthdays",
          type: "birthdays",
          label: "誕生日",
          visible: true,
          config: {},
        },
        {
          id: "prayer",
          type: "weekly-prayer",
          label: "祈り",
          visible: true,
          config: {
            days: [
              { key: "日", label: "日曜日", defaults: [] },
              { key: "月", label: "月曜日", defaults: [] },
            ],
          },
        },
      ]),
    });
    const prevSections = [
      {
        id: "assign",
        type: "assignments",
        label: "奉仕当番",
        data: { 司会: "5" },
      },
      {
        id: "song",
        type: "monthly-song",
        label: "今月の歌",
        data: { title: "暗闇過ぎ去って", lyrics: "1番...\n2番..." },
      },
      {
        id: "birthdays",
        type: "birthdays",
        label: "誕生日",
        data: [{ day: "2日", name: "勇人兄" }],
      },
      {
        id: "prayer",
        type: "weekly-prayer",
        label: "祈り",
        data: { 日: ["牧師の働き"], 月: [] },
      },
    ];
    await db.insert(schema.bulletins).values({
      serviceDate: "2025-08-03",
      sections: prevSections as never,
      createdBy: user.id,
      updatedBy: user.id,
    });

    const res = await testApp.request(
      "http://localhost/api/bulletin/generate",
      {
        method: "POST",
        headers: { ...memberHeaders, "Content-Type": "application/json" },
        body: JSON.stringify({ serviceDate: "2025-08-10" }),
      },
      env,
    );
    expect(res.status).toBe(201);
    const json = (await res.json()) as {
      sections: { id: string; data: unknown }[];
    };
    const byId = (id: string) => json.sections.find((s) => s.id === id)?.data;
    expect(byId("assign")).toEqual({ 司会: "5" });
    expect(byId("song")).toEqual({
      title: "暗闇過ぎ去って",
      lyrics: "1番...\n2番...",
    });
    expect(byId("birthdays")).toEqual([{ day: "2日", name: "勇人兄" }]);
    expect(byId("prayer")).toEqual({ 日: ["牧師の働き"], 月: [] });
  });

  it("falls back to empty data / template defaults when no previous bulletin exists", async () => {
    const { env } = await seedMemberAndEnv();
    await db.insert(schema.settings).values({
      key: "bulletin_template",
      value: JSON.stringify([
        {
          id: "assign",
          type: "assignments",
          label: "奉仕当番",
          visible: true,
          config: { roles: ["司会"] },
        },
        {
          id: "song",
          type: "monthly-song",
          label: "今月の歌",
          visible: true,
          config: {},
        },
        {
          id: "birthdays",
          type: "birthdays",
          label: "誕生日",
          visible: true,
          config: {},
        },
        {
          id: "prayer",
          type: "weekly-prayer",
          label: "祈り",
          visible: true,
          config: {
            days: [{ key: "日", label: "日曜日", defaults: ["牧師の働き"] }],
          },
        },
      ]),
    });

    const res = await testApp.request(
      "http://localhost/api/bulletin/generate",
      {
        method: "POST",
        headers: { ...memberHeaders, "Content-Type": "application/json" },
        body: JSON.stringify({ serviceDate: "2025-08-10" }),
      },
      env,
    );
    expect(res.status).toBe(201);
    const json = (await res.json()) as {
      sections: { id: string; data: unknown }[];
    };
    const byId = (id: string) => json.sections.find((s) => s.id === id)?.data;
    expect(byId("assign")).toEqual({});
    expect(byId("song")).toEqual({ title: "", lyrics: "" });
    expect(byId("birthdays")).toEqual([]);
    expect(byId("prayer")).toEqual({ 日: ["牧師の働き"] });
  });

  it("ignores a later bulletin when generating an earlier date", async () => {
    const { user, env } = await seedMemberAndEnv();
    await db.insert(schema.settings).values({
      key: "bulletin_template",
      value: JSON.stringify([
        {
          id: "assign",
          type: "assignments",
          label: "奉仕当番",
          visible: true,
          config: { roles: ["司会"] },
        },
      ]),
    });
    // A future bulletin already exists (e.g. a special date generated ahead of time)
    await db.insert(schema.bulletins).values({
      serviceDate: "2025-12-25",
      sections: [
        {
          id: "assign",
          type: "assignments",
          label: "奉仕当番",
          data: { 司会: "future-member" },
        },
      ] as never,
      createdBy: user.id,
      updatedBy: user.id,
    });

    const res = await testApp.request(
      "http://localhost/api/bulletin/generate",
      {
        method: "POST",
        headers: { ...memberHeaders, "Content-Type": "application/json" },
        body: JSON.stringify({ serviceDate: "2025-08-10" }),
      },
      env,
    );
    expect(res.status).toBe(201);
    const json = (await res.json()) as {
      sections: { id: string; data: unknown }[];
    };
    const byId = (id: string) => json.sections.find((s) => s.id === id)?.data;
    // Must not copy from the later (2025-12-25) bulletin
    expect(byId("assign")).toEqual({});
  });

  it("copies from the most recent bulletin before the target date, not the oldest or latest", async () => {
    const { user, env } = await seedMemberAndEnv();
    await db.insert(schema.settings).values({
      key: "bulletin_template",
      value: JSON.stringify([
        {
          id: "assign",
          type: "assignments",
          label: "奉仕当番",
          visible: true,
          config: { roles: ["司会"] },
        },
      ]),
    });
    const bulletinWith = (serviceDate: string, who: string) => ({
      serviceDate,
      sections: [
        {
          id: "assign",
          type: "assignments",
          label: "奉仕当番",
          data: { 司会: who },
        },
      ] as never,
      createdBy: user.id,
      updatedBy: user.id,
    });
    // Insert out of date order so id order differs from date order
    await db
      .insert(schema.bulletins)
      .values(bulletinWith("2025-08-03", "closest"));
    await db
      .insert(schema.bulletins)
      .values(bulletinWith("2025-07-06", "older"));
    await db
      .insert(schema.bulletins)
      .values(bulletinWith("2025-12-25", "later"));

    const res = await testApp.request(
      "http://localhost/api/bulletin/generate",
      {
        method: "POST",
        headers: { ...memberHeaders, "Content-Type": "application/json" },
        body: JSON.stringify({ serviceDate: "2025-08-10" }),
      },
      env,
    );
    expect(res.status).toBe(201);
    const json = (await res.json()) as {
      sections: { id: string; data: unknown }[];
    };
    expect(json.sections.find((s) => s.id === "assign")?.data).toEqual({
      司会: "closest",
    });
  });
});

describe("POST /api/bulletin/generate — weekly assignments", () => {
  const assignments = (id: string, who: string) => ({
    id,
    type: "assignments",
    label: id,
    data: { 司会: who },
  });

  // Uses the default template, which has both assignments-this and assignments-next
  async function generateAfter(
    previous: { serviceDate: string; thisWeek: string; nextWeek: string }[],
  ) {
    const { user, env } = await seedMemberAndEnv();
    for (const p of previous) {
      await db.insert(schema.bulletins).values({
        serviceDate: p.serviceDate,
        sections: [
          assignments("assignments-this", p.thisWeek),
          assignments("assignments-next", p.nextWeek),
        ] as never,
        createdBy: user.id,
        updatedBy: user.id,
      });
    }
    const res = await testApp.request(
      "http://localhost/api/bulletin/generate",
      {
        method: "POST",
        headers: { ...memberHeaders, "Content-Type": "application/json" },
        body: JSON.stringify({ serviceDate: "2025-03-02" }),
      },
      env,
    );
    expect(res.status).toBe(201);
    const json = (await res.json()) as {
      sections: { id: string; data: unknown }[];
    };
    const byId = (id: string) => json.sections.find((s) => s.id === id)?.data;
    return {
      thisWeek: byId("assignments-this"),
      nextWeek: byId("assignments-next"),
    };
  }

  it("moves last week's next-week assignments into this week and empties next week", async () => {
    const result = await generateAfter([
      { serviceDate: "2025-02-23", thisWeek: "1", nextWeek: "2" },
    ]);
    expect(result).toEqual({ thisWeek: { 司会: "2" }, nextWeek: {} });
  });

  it("starts both empty when there is no bulletin exactly one week before", async () => {
    const result = await generateAfter([
      { serviceDate: "2025-02-16", thisWeek: "1", nextWeek: "2" },
    ]);
    expect(result).toEqual({ thisWeek: {}, nextWeek: {} });
  });

  it("uses the bulletin one week before even when a midweek one is newer", async () => {
    const result = await generateAfter([
      { serviceDate: "2025-02-23", thisWeek: "1", nextWeek: "2" },
      { serviceDate: "2025-02-26", thisWeek: "3", nextWeek: "4" },
    ]);
    expect(result).toEqual({ thisWeek: { 司会: "2" }, nextWeek: {} });
  });
});

// --- Progress counting ---

async function seedBulletinWithTemplate(
  template: unknown[],
  sections: unknown[],
  serviceDate = "2025-01-05",
) {
  const { user, env } = await seedMemberAndEnv();
  await db.insert(schema.settings).values({
    key: "bulletin_template",
    value: JSON.stringify(template),
  });
  const [bulletin] = await db
    .insert(schema.bulletins)
    .values({
      serviceDate,
      sections: sections as never,
      createdBy: user.id,
      updatedBy: user.id,
    })
    .returning();
  return { bulletin, env };
}

describe("countProgress via GET /api/bulletin/:id", () => {
  it("counts worship progress correctly", async () => {
    const { bulletin, env } = await seedBulletinWithTemplate(
      [
        {
          id: "worship",
          type: "worship-program",
          label: "礼拝",
          visible: true,
          config: {
            items: [
              { type: "hymn", label: "賛美歌", inputType: "text" },
              { type: "prayer", label: "祈り", inputType: "member" },
            ],
          },
        },
      ],
      [
        {
          id: "worship",
          type: "worship-program",
          label: "礼拝",
          data: [
            { type: "hymn", label: "賛美歌", details: "312番" }, // filled
            { type: "prayer", label: "祈り", details: "" }, // empty
          ],
        },
      ],
    );

    const res = await testApp.request(
      `http://localhost/api/bulletin/${bulletin.id}`,
      { headers: memberHeaders },
      env,
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect((json as { totalItems: number }).totalItems).toBe(2);
    expect((json as { filledItems: number }).filledItems).toBe(1);
  });

  it("skips worship items whose type is not in the current template", async () => {
    const { bulletin, env } = await seedBulletinWithTemplate(
      [
        {
          id: "worship",
          type: "worship-program",
          label: "礼拝",
          visible: true,
          config: {
            items: [{ type: "hymn", label: "賛美歌", inputType: "text" }],
          },
        },
      ],
      // Stored data has "doxology" which is no longer in the template
      [
        {
          id: "worship",
          type: "worship-program",
          label: "礼拝",
          data: [
            { type: "hymn", label: "賛美歌", details: "312番" },
            { type: "doxology", label: "頌栄", details: "" },
          ],
        },
      ],
    );

    const res = await testApp.request(
      `http://localhost/api/bulletin/${bulletin.id}`,
      { headers: memberHeaders },
      env,
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect((json as { totalItems: number }).totalItems).toBe(1);
    expect((json as { filledItems: number }).filledItems).toBe(1);
  });

  it("counts weekly-prayer progress with string[] data", async () => {
    const { bulletin, env } = await seedBulletinWithTemplate(
      [
        {
          id: "prayer",
          type: "weekly-prayer",
          label: "祈り",
          visible: true,
          config: {
            days: [
              { key: "日", label: "日曜日", defaults: ["牧師の働き"] },
              { key: "月", label: "月曜日", defaults: [] },
            ],
          },
        },
      ],
      [
        {
          id: "prayer",
          type: "weekly-prayer",
          label: "祈り",
          data: { 日: ["牧師の働き", "別の課題"], 月: [] },
        },
      ],
      "2025-02-02",
    );

    const res = await testApp.request(
      `http://localhost/api/bulletin/${bulletin.id}`,
      { headers: memberHeaders },
      env,
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    // 2 days total, 1 day has items (日), 1 day is empty (月)
    expect((json as { totalItems: number }).totalItems).toBe(2);
    expect((json as { filledItems: number }).filledItems).toBe(1);
  });

  it("counts monthly-song progress based on title", async () => {
    const { user, env } = await seedMemberAndEnv();
    const sections = [
      {
        id: "song",
        type: "monthly-song",
        label: "今月の歌",
        data: { title: "暗闇過ぎ去って", lyrics: "" },
      },
    ];
    const [bulletin] = await db
      .insert(schema.bulletins)
      .values({
        serviceDate: "2025-02-09",
        sections: sections as never,
        createdBy: user.id,
        updatedBy: user.id,
      })
      .returning();

    const res = await testApp.request(
      `http://localhost/api/bulletin/${bulletin.id}`,
      { headers: memberHeaders },
      env,
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect((json as { totalItems: number }).totalItems).toBe(1);
    expect((json as { filledItems: number }).filledItems).toBe(1);
  });
});
