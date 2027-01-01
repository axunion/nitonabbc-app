---
paths:
  - "server/**"
  - "worker/**"
  - "drizzle/**"
---

# API Rules

## Server structure

- Route definitions: `server/routes/<resource>.ts` (one file per resource)
- Route registration: add `.route("/<resource>", resourceRoute)` in `server/index.ts` (the app already has `basePath("/api")`)
- Middleware: `server/middleware/<name>.ts`
- Type definitions: manage `Bindings` and `Variables` centrally in `server/types.ts` as `AppEnv`
- Worker entry: re-export Hono app from `worker/index.ts`
- Type checking: `tsconfig.server.json` (uses the types `pnpm types` generates from `cloudflare.config.ts` into `.cloudflare/types`)

## DB access

- **All DB access goes through `c.get("db")`** — a drizzle instance injected by `dbMiddleware`
- Schema tables: `import { users, bulletins, settings } from "../db/schema.ts"`
- Query helpers: `import { eq, sql, asc, desc } from "drizzle-orm"`
- Never access `c.env.DB` directly in route handlers or middleware
- `dbMiddleware` is idempotent: if `db` is already set (e.g. by a test wrapper), it skips re-initialisation

## Schema management

- Schema definition: `server/db/schema.ts` is the single source of truth
- Shared bulletin types: `server/db/types.ts` (`SectionData`, `SectionTemplate`, `WorshipItemData`, etc.)
- Generate migration: `pnpm db:generate` (`drizzle-kit generate` → new SQL under `drizzle/`)
- Migration output: `drizzle/` directory (committed; applied by `cf`)
- Apply local: `pnpm db:migrate:local`
- Reset local DB (wipe D1 + re-apply all migrations): `pnpm db:reset`
- Seed local DB with sample data: `pnpm db:seed`
- Reset + seed in one step: `pnpm db:fresh`
- Production migrations run via GitHub Actions only — never run `cf d1 migrations apply` without `--local`

## Response conventions

- Success: `c.json(data)` or `c.json(data, statusCode)`
- Error: `c.json({ error: "message" }, statusCode)`
- Empty response: `c.body(null, 204)`

## Cloudflare Workers environment

- Node.js APIs are not available (`fs`, `path`, etc.)
- Access env vars and bindings via `c.env`; only those declared under `env` in `cloudflare.config.ts` reach the Worker, `.dev.vars` entries included
- D1 binding: `DB` · KV binding: `SESSION_KV`
- Session: `session:{uuid}` → `{ userId, inviteToken, role, renewedAt }` JSON
- OAuth state: `oauth_state:{uuid}` (invite flow: `oauth_state:invite-{uuid}`) → `"1"` or `{ inviteToken: "..." }` JSON

## Testing

See `.claude/rules/testing.md` for test targets, structure, and utilities.

## FK constraints

Foreign key constraints exist (`bulletins.created_by` / `updated_by` → `users.id`).
In DEV_AUTH mode, `getOrCreateDevUser()` in `middleware/auth.ts` automatically
creates a dev user, satisfying FK constraints.
