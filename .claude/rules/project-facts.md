# Project facts

- Test: `pnpm test`
- Typecheck and lint: `pnpm check` (generates the Worker types, then Biome + `tsc -b --noEmit`); `pnpm fix` applies Biome's fixes
- Enforced by: lefthook runs Biome on staged files and the typecheck on pre-commit, and the tests on pre-push; `.github/workflows/ci.yml` runs check, test, and build on every push and PR
- Tests live in `__tests__/` beside the code under `server/`; `src/` is deliberately untested except the design token sync test (see `.claude/rules/testing.md`). New tests follow the neighbouring files.
- Risk areas:
  - `server/routes/auth.ts`, `server/routes/invite.ts`, `server/middleware/` — LINE login, sessions, and invite tokens; a bug lets someone in as another member
  - `server/routes/admin.ts` — roles, deactivation, and LINE unlinking
  - `server/routes/bulletin.ts`, `server/routes/bulletinTemplate.ts`, and the section types with their three dispatchers (see `.claude/rules/bulletin.md`) — a missed branch or field silently loses bulletin data
  - `server/db/schema.ts`, `drizzle/` — migrations run against the only production database
- Conventions: CLAUDE.md, `DESIGN.md`, `.claude/rules/conventions.md`, `.claude/rules/commits.md`, and the path-scoped `.claude/rules/{api,bulletin,frontend,testing}.md` whose `paths` match the change; specs in `docs/`
- External APIs to look up rather than recall: `cf` (the Cloudflare CLI and `cloudflare.config.ts`), `solid-js` 2 with `@solidjs/web`, `@kobalte/core`, `drizzle-orm`, `hono`, `@solidjs/router` (versions pinned in `package.json`), and the LINE Login API
- Running the app: `pnpm dev` serves http://localhost:5173; login is skipped with `DEV_AUTH=true` (see CLAUDE.md, Environments). `pnpm db:fresh` wipes and reseeds the local database. Check layouts on both sides of the 900px breakpoint, e.g. at 375px and 1280px.
