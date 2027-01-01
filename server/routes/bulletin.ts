import { and, desc, eq, lt, sql } from "drizzle-orm";
import { Hono } from "hono";
import { bulletins, settings } from "../db/schema.ts";
import {
  DEFAULT_WEEKLY_PRAYER_DAYS,
  type SectionData,
  type SectionTemplate,
  type TemplateItem,
  type WorshipItemData,
} from "../db/types.ts";
import { authMiddleware } from "../middleware/auth.ts";
import type { AppEnv } from "../types.ts";
import { DEFAULT_TEMPLATE } from "./bulletinTemplateDefaults.ts";

function countWorshipProgress(data: WorshipItemData[], items: TemplateItem[]) {
  let total = 0;
  let filled = 0;
  for (const item of data) {
    const tmpl = items.find((t) => t.type === item.type);
    if (!tmpl) continue;
    const inputType = tmpl.inputType ?? "text";
    if (tmpl.fields && tmpl.fields.length > 0) {
      for (const field of tmpl.fields) {
        if (field.inputType === "none") continue;
        total++;
        if (item.fieldValues?.[field.key]?.trim()) filled++;
      }
    } else {
      if (inputType === "none") continue;
      total++;
      if (item.details?.trim()) filled++;
    }
  }
  return { total, filled };
}

function countProgress(sections: SectionData[], template: SectionTemplate[]) {
  let totalItems = 0;
  let filledItems = 0;

  for (const section of sections) {
    const tmpl = template.find((t) => t.id === section.id);
    if (section.type === "worship-program") {
      const items = tmpl?.type === "worship-program" ? tmpl.config.items : [];
      const { total, filled } = countWorshipProgress(section.data, items);
      totalItems += total;
      filledItems += filled;
    } else if (section.type === "announcements") {
      totalItems += 1;
      if (section.data.length > 0) filledItems += 1;
    } else if (section.type === "assignments") {
      const roles = tmpl?.type === "assignments" ? tmpl.config.roles : [];
      totalItems += roles.length;
      for (const role of roles) {
        if (section.data[role]?.trim()) filledItems++;
      }
    } else if (section.type === "weekly-verse") {
      totalItems += 1;
      if (section.data.text?.trim()) filledItems += 1;
    } else if (section.type === "monthly-song") {
      totalItems += 1;
      if (section.data.title?.trim()) filledItems += 1;
    } else if (section.type === "weekly-prayer") {
      const days =
        tmpl?.type === "weekly-prayer" && tmpl.config.days.length > 0
          ? tmpl.config.days
          : DEFAULT_WEEKLY_PRAYER_DAYS;
      totalItems += days.length;
      for (const day of days) {
        const val = section.data[day.key];
        // Support both new (string[]) and legacy (string) data formats
        const hasFilled = Array.isArray(val)
          ? val.some((t) => t.trim())
          : typeof val === "string" && (val as string).trim();
        if (hasFilled) filledItems++;
      }
    } else if (section.type === "service-meta") {
      const defs = tmpl?.type === "service-meta" ? tmpl.config.fieldDefs : [];
      totalItems += defs.length;
      for (const def of defs) {
        if (section.data.fieldValues[def.key]?.trim()) filledItems++;
      }
    }
    // upcoming-events, birthdays, scripture-quotes, attendance, financial-summary: no required items
  }

  return { totalItems, filledItems };
}

function toBulletinDetail(
  row: typeof bulletins.$inferSelect,
  template: SectionTemplate[],
) {
  const { totalItems, filledItems } = countProgress(row.sections, template);
  return {
    id: row.id,
    serviceDate: row.serviceDate,
    createdBy: row.createdBy,
    updatedBy: row.updatedBy,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    totalItems,
    filledItems,
    sections: row.sections,
  };
}

function toBulletinSummary(
  row: typeof bulletins.$inferSelect,
  template: SectionTemplate[],
) {
  const { sections: _s, ...summary } = toBulletinDetail(row, template);
  return summary;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// service_date is UNIQUE, so this signals "a bulletin for that date exists"
function isUniqueViolation(e: unknown): boolean {
  return e instanceof Error && e.message.includes("UNIQUE constraint");
}

// The church operates in Japan, so "today" follows JST (UTC+9, no DST).
const JST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** Returns the current or next Sunday in JST as "YYYY-MM-DD". Sunday returns today. */
function getNextSunday(): string {
  // Shift so that the UTC fields of this Date read as JST wall-clock time
  const today = new Date(Date.now() + JST_OFFSET_MS);
  const dayOfWeek = today.getUTCDay();
  const daysUntilSunday = dayOfWeek === 0 ? 0 : 7 - dayOfWeek;
  const nextSunday = new Date(today);
  nextSunday.setUTCDate(today.getUTCDate() + daysUntilSunday);
  return nextSunday.toISOString().slice(0, 10);
}

async function getTemplate(
  db: AppEnv["Variables"]["db"],
): Promise<SectionTemplate[]> {
  const row = await db.query.settings.findFirst({
    where: eq(settings.key, "bulletin_template"),
  });
  if (!row) return DEFAULT_TEMPLATE;
  return JSON.parse(row.value) as SectionTemplate[];
}

type MonthlySongData = Extract<SectionData, { type: "monthly-song" }>["data"];
type BirthdaysData = Extract<SectionData, { type: "birthdays" }>["data"];
type AssignmentsData = Extract<SectionData, { type: "assignments" }>["data"];
type WeeklyPrayerData = Extract<SectionData, { type: "weekly-prayer" }>["data"];

// Returns the previous bulletin's data for a section, if a section with the
// same id and type exists in it (used to carry forward repetitive sections
// like assignments/monthly-song/birthdays/weekly-prayer between weeks).
function copyForward<Data>(
  previousById: Map<string, SectionData>,
  id: string,
  type: SectionData["type"],
): Data | undefined {
  const prev = previousById.get(id);
  return prev?.type === type ? (prev.data as Data) : undefined;
}

// Ids of the two duty rosters in the default template. Section ids can't be
// edited, so they tell this week's roster from next week's.
const ASSIGNMENTS_THIS_WEEK_ID = "assignments-this";
const ASSIGNMENTS_NEXT_WEEK_ID = "assignments-next";

/**
 * @param previousSections sections of the most recent earlier bulletin
 * @param weekBeforeSections sections of the bulletin dated exactly one week earlier
 */
function buildSectionsFromTemplate(
  template: SectionTemplate[],
  previousSections?: SectionData[],
  weekBeforeSections?: SectionData[],
): SectionData[] {
  const previousById = new Map(previousSections?.map((s) => [s.id, s]));
  const weekBeforeById = new Map(weekBeforeSections?.map((s) => [s.id, s]));
  return template
    .filter((s) => s.visible !== false)
    .map((s): SectionData => {
      if (s.type === "worship-program") {
        const data = s.config.items.map((t) => {
          const item: WorshipItemData = { type: t.type, label: t.label };
          if (t.fields && t.fields.length > 0) {
            item.fieldValues = {};
            for (const field of t.fields) {
              item.fieldValues[field.key] = "";
            }
          }
          return item;
        });
        return { id: s.id, type: "worship-program", label: s.label, data };
      }
      if (s.type === "announcements") {
        return { id: s.id, type: "announcements", label: s.label, data: [] };
      }
      if (s.type === "weekly-verse") {
        return {
          id: s.id,
          type: "weekly-verse",
          label: s.label,
          data: { reference: "", text: "" },
        };
      }
      if (s.type === "monthly-song") {
        return {
          id: s.id,
          type: "monthly-song",
          label: s.label,
          data: copyForward<MonthlySongData>(
            previousById,
            s.id,
            "monthly-song",
          ) ?? { title: "", lyrics: "" },
        };
      }
      if (s.type === "text-block") {
        return {
          id: s.id,
          type: "text-block",
          label: s.label,
          data: { heading: "", body: "" },
        };
      }
      if (s.type === "weekly-prayer") {
        const days =
          s.config.days.length > 0 ? s.config.days : DEFAULT_WEEKLY_PRAYER_DAYS;
        const defaultData: Record<string, string[]> = {};
        for (const d of days) {
          defaultData[d.key] = [...d.defaults];
        }
        return {
          id: s.id,
          type: "weekly-prayer",
          label: s.label,
          data:
            copyForward<WeeklyPrayerData>(
              previousById,
              s.id,
              "weekly-prayer",
            ) ?? defaultData,
        };
      }
      if (s.type === "upcoming-events") {
        return {
          id: s.id,
          type: "upcoming-events",
          label: s.label,
          data: [],
        };
      }
      if (s.type === "birthdays") {
        return {
          id: s.id,
          type: "birthdays",
          label: s.label,
          data:
            copyForward<BirthdaysData>(previousById, s.id, "birthdays") ?? [],
        };
      }
      if (s.type === "scripture-quotes") {
        return {
          id: s.id,
          type: "scripture-quotes",
          label: s.label,
          data: [],
        };
      }
      if (s.type === "attendance") {
        const data: Record<string, { adults: string }> = {};
        for (const m of s.config.meetings) {
          data[m.key] = { adults: "" };
        }
        return { id: s.id, type: "attendance", label: s.label, data };
      }
      if (s.type === "service-meta") {
        const fieldValues: Record<string, string> = {};
        for (const def of s.config.fieldDefs) {
          fieldValues[def.key] = "";
        }
        return {
          id: s.id,
          type: "service-meta",
          label: s.label,
          data: { fieldValues },
        };
      }
      if (s.type === "financial-summary") {
        const data: Record<string, { amount: string }> = {};
        for (const item of s.config.items) {
          data[item.key] = { amount: "" };
        }
        return {
          id: s.id,
          type: "financial-summary",
          label: s.label,
          data,
        };
      }
      // "Next week" in the bulletin one week earlier is this week's roster
      let assignments: AssignmentsData | undefined;
      if (s.id === ASSIGNMENTS_THIS_WEEK_ID) {
        assignments = copyForward(
          weekBeforeById,
          ASSIGNMENTS_NEXT_WEEK_ID,
          "assignments",
        );
      } else if (s.id !== ASSIGNMENTS_NEXT_WEEK_ID) {
        assignments = copyForward(previousById, s.id, "assignments");
      }
      return {
        id: s.id,
        type: "assignments",
        label: s.label,
        data: assignments ?? {},
      };
    });
}

/**
 * Replaces the stored sections that were edited, leaving the others as they are.
 * Returns null when an edited section no longer matches the version it was
 * edited from (`base`), i.e. someone else saved it in the meantime.
 */
function mergeSections(
  stored: SectionData[],
  edited: SectionData[],
  base: SectionData[],
): SectionData[] | null {
  const merged = [...stored];
  for (const section of edited) {
    const index = merged.findIndex((s) => s.id === section.id);
    const baseSection = base.find((s) => s.id === section.id);
    const storedJson = JSON.stringify(stored[index]);
    // Already stored as submitted: a retry after a lost response, not a conflict
    if (storedJson === JSON.stringify(section)) continue;
    if (baseSection && storedJson !== JSON.stringify(baseSection)) return null;
    if (index === -1) merged.push(section);
    else merged[index] = section;
  }
  return merged;
}

// Saves that may lose the race against other saves before giving up
const MAX_SAVE_ATTEMPTS = 5;

export const bulletinRoute = new Hono<AppEnv>();

bulletinRoute.use("/*", authMiddleware);

// GET /api/bulletin — list all bulletins + next Sunday date
bulletinRoute.get("/", async (c) => {
  const db = c.get("db");
  const [template, rows] = await Promise.all([
    getTemplate(db),
    db.select().from(bulletins).orderBy(desc(bulletins.serviceDate)),
  ]);

  return c.json({
    bulletins: rows.map((r) => toBulletinSummary(r, template)),
    nextSunday: getNextSunday(),
  });
});

// POST /api/bulletin/generate — create a bulletin from the template for serviceDate (default: next Sunday)
bulletinRoute.post("/generate", async (c) => {
  const db = c.get("db");
  const user = c.get("user");

  const body = await c.req
    .json<{ serviceDate?: string }>()
    .catch((): { serviceDate?: string } => ({}));
  if (body.serviceDate !== undefined && !DATE_RE.test(body.serviceDate)) {
    return c.json({ error: "serviceDate must be YYYY-MM-DD" }, 400);
  }
  const serviceDate = body.serviceDate ?? getNextSunday();

  const [template, prevRows, weekBefore] = await Promise.all([
    getTemplate(db),
    db
      .select()
      .from(bulletins)
      .where(lt(bulletins.serviceDate, serviceDate))
      .orderBy(desc(bulletins.serviceDate))
      .limit(1),
    db.query.bulletins.findFirst({
      where: eq(bulletins.serviceDate, sql`date(${serviceDate}, '-7 days')`),
    }),
  ]);

  const sections = buildSectionsFromTemplate(
    template,
    prevRows[0]?.sections,
    weekBefore?.sections,
  );

  try {
    const [newRow] = await db
      .insert(bulletins)
      .values({
        serviceDate,
        sections,
        createdBy: user.id,
        updatedBy: user.id,
      })
      .returning();

    return c.json(toBulletinDetail(newRow, template), 201);
  } catch (e) {
    if (isUniqueViolation(e)) {
      return c.json({ error: "Bulletin for this date already exists" }, 409);
    }
    throw e;
  }
});

// GET /api/bulletin/:id — get single bulletin
bulletinRoute.get("/:id", async (c) => {
  const db = c.get("db");
  const id = Number(c.req.param("id"));
  if (!Number.isInteger(id) || id <= 0) {
    return c.json({ error: "Invalid id" }, 400);
  }
  const [template, row] = await Promise.all([
    getTemplate(db),
    db.query.bulletins.findFirst({ where: eq(bulletins.id, id) }),
  ]);

  if (!row) {
    return c.json({ error: "Bulletin not found" }, 404);
  }

  return c.json(toBulletinDetail(row, template));
});

// POST /api/bulletin — create a new bulletin
bulletinRoute.post("/", async (c) => {
  const db = c.get("db");
  const user = c.get("user");
  const body = await c.req.json<{
    serviceDate?: string;
    sections?: unknown[];
  }>();

  if (!body.serviceDate || !DATE_RE.test(body.serviceDate)) {
    return c.json({ error: "serviceDate is required (YYYY-MM-DD)" }, 400);
  }

  const template = await getTemplate(db);
  const sections: SectionData[] =
    Array.isArray(body.sections) && body.sections.length > 0
      ? (body.sections as SectionData[])
      : buildSectionsFromTemplate(template);

  try {
    const [newRow] = await db
      .insert(bulletins)
      .values({
        serviceDate: body.serviceDate,
        sections,
        createdBy: user.id,
        updatedBy: user.id,
      })
      .returning();

    return c.json(toBulletinDetail(newRow, template), 201);
  } catch (e) {
    if (isUniqueViolation(e)) {
      return c.json({ error: "Bulletin for this date already exists" }, 409);
    }
    throw e;
  }
});

// PUT /api/bulletin/:id — update the date and/or the given sections of a bulletin.
// Sections left out of the body stay as stored.
bulletinRoute.put("/:id", async (c) => {
  const db = c.get("db");
  const id = Number(c.req.param("id"));
  if (!Number.isInteger(id) || id <= 0) {
    return c.json({ error: "Invalid id" }, 400);
  }
  const user = c.get("user");
  const body = await c.req.json<{
    serviceDate?: string;
    sections?: SectionData[];
    /** The edited sections as they were loaded, to detect saves by others */
    baseSections?: SectionData[];
  }>();

  if (body.serviceDate !== undefined && !DATE_RE.test(body.serviceDate)) {
    return c.json({ error: "serviceDate must be YYYY-MM-DD" }, 400);
  }

  for (let attempt = 0; attempt < MAX_SAVE_ATTEMPTS; attempt++) {
    const [existing] = await db
      // The raw text, so that the write below can compare it as stored
      .select({ rawSections: sql<string>`${bulletins.sections}` })
      .from(bulletins)
      .where(eq(bulletins.id, id));
    if (!existing) {
      return c.json({ error: "Bulletin not found" }, 404);
    }

    const sections =
      body.sections &&
      mergeSections(
        JSON.parse(existing.rawSections) as SectionData[],
        body.sections,
        body.baseSections ?? [],
      );
    if (sections === null) {
      return c.json({ error: "Section was changed by someone else" }, 409);
    }

    let updated: typeof bulletins.$inferSelect | undefined;
    try {
      [updated] = await db
        .update(bulletins)
        .set({
          ...(body.serviceDate !== undefined
            ? { serviceDate: body.serviceDate }
            : {}),
          ...(sections ? { sections } : {}),
          updatedBy: user.id,
          updatedAt: sql`(datetime('now'))`,
        })
        .where(
          and(
            eq(bulletins.id, id),
            // Another save between the read and this write would be lost, so
            // write only over what was read and otherwise merge again
            sections
              ? sql`${bulletins.sections} = ${existing.rawSections}`
              : undefined,
          ),
        )
        .returning();
    } catch (e) {
      if (isUniqueViolation(e)) {
        return c.json({ error: "Bulletin for this date already exists" }, 409);
      }
      throw e;
    }
    if (updated) {
      return c.json(toBulletinDetail(updated, await getTemplate(db)));
    }
  }

  return c.json({ error: "Bulletin is being saved by others" }, 503);
});

// DELETE /api/bulletin/:id — delete a bulletin
bulletinRoute.delete("/:id", async (c) => {
  const db = c.get("db");
  const id = Number(c.req.param("id"));
  if (!Number.isInteger(id) || id <= 0) {
    return c.json({ error: "Invalid id" }, 400);
  }

  const existing = await db.query.bulletins.findFirst({
    where: eq(bulletins.id, id),
  });
  if (!existing) {
    return c.json({ error: "Bulletin not found" }, 404);
  }

  await db.delete(bulletins).where(eq(bulletins.id, id));

  return c.json({ ok: true });
});
