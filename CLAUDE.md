# CLAUDE.md

## Project Overview

PWA for members (~30) of Nitonabbc Church. Solid.js + TypeScript, Vite build, pnpm.

- LINE authentication only, 2 roles (admin / member)
- "God's Glory" theme, mobile-first (see `.claude/rules/product-character.md`)
- Japanese/English i18n
- External subdomain services embedded via iframe

## Specification Documents

Specs live in `docs/`. Always read the relevant doc before implementing.
Add a new doc in `docs/` and link it from `spec.md` when adding features.

@docs/spec.md

## Safety: Deployment and Production Data

Production deployments and remote DB migrations run exclusively via GitHub Actions.
The npm scripts `deploy` and `db:migrate:remote` are **intentionally not defined** in
`package.json` to prevent accidental local execution.

**Never run the following from a local machine:**

- `wrangler deploy` — production deployments run via manual dispatch of `deploy.yml` on `main`
- `wrangler d1 migrations apply ... --remote` — production DB migrations run via GitHub Actions only
- Any other `wrangler` command targeting production with `--remote`

Everything else is local and allowed: `pnpm dev`, `pnpm build`, `pnpm check`,
`pnpm test`, and the `pnpm db:*` scripts, which only touch local D1 (see
`.claude/rules/api.md`).

## Architecture

- **Routing**: `@solidjs/router`. Routes defined in `src/index.tsx`, root layout in `src/App.tsx` (auth gate + Toaster)
  - Member routes (`/`, `/settings`, `/bulletin/*`) nest under `MemberLayout` (TabBar)
  - Admin routes (`/admin/*`) nest under `AdminLayout` (sidebar at ≥900px, admin role guard)
  - TabBar behavior (mobile vs desktop, per-tab state restoration): see `docs/spec.md`
- **Auth context**: `useAuth()` from `src/store/AuthContext.tsx` — provides user info and `logout`

See `.claude/rules/` for detailed conventions per area (UI, CSS, API, bulletin, testing), and `DESIGN.md` for the design system (tokens, theme, layout).

## Environments

| Env | Description |
|-----|-------------|
| Local | `pnpm dev` starts Vite (HMR) + workerd together via `@cloudflare/vite-plugin`, with D1/KV simulated under `.wrangler/state`. Set `DEV_AUTH=true` in `.dev.vars` to skip LINE auth and auto-login as admin |
| Production | Deployed via manual dispatch of `deploy.yml` on `main` — auto-deploy on push is currently disabled pending production readiness |

There is no remote preview environment: `wrangler.jsonc` has a single set of D1/KV
bindings, so anything deployed shares production data. All verification happens
locally. Adding one later means a separate `env` block in `wrangler.jsonc` with its own
D1/KV resources, plus the new domain's callback URL registered in the LINE channel
(the app builds the callback URL from the request, not from config).

## Database (Cloudflare D1 + Drizzle)

See `.claude/rules/api.md` for schema, access, and migration-command conventions (loads automatically when editing `server/`, `worker/`, or `drizzle/`). Use the `/db-migrate` skill for the guided schema-change workflow.

## Code Structure

One concern per file; split new code when a file exceeds ~300 lines. Don't split
existing files unless asked.

## Claude Code Automation

Configs in `.claude/rules/`, agents in `.claude/agents/`, skills in `.claude/skills/`.
