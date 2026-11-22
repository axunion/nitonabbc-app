# CLAUDE.md

## Project Overview

PWA for members (~30) of Nitonabbc Church. Solid.js + TypeScript, Vite build, pnpm.

- LINE authentication only, 2 roles (admin / member)
- "God's Glory" theme, mobile-first (see Product character below)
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

**Allowed locally:**

- `pnpm db:migrate:local` — apply pending migrations to local D1
- `pnpm db:reset` — wipe local D1 and re-apply all migrations from scratch
- `pnpm db:seed` — insert sample data from `scripts/seed.sql`
- `pnpm db:fresh` — `db:reset` + `db:seed` in one step
- All other local dev operations: `pnpm dev`, `pnpm build`, `pnpm check`, `pnpm test`, etc.

## Architecture

- **Routing**: `@solidjs/router`. Routes defined in `src/index.tsx`, root layout in `src/App.tsx` (auth gate + Toaster)
  - Member routes (`/`, `/settings`, `/bulletin/*`) nest under `MemberLayout` (TabBar)
  - Admin routes (`/admin/*`) nest under `AdminLayout` (sidebar, admin role guard)
  - TabBar behavior (mobile vs desktop, per-tab state restoration): see `docs/spec.md`
- **Auth context**: `useAuth()` from `src/store/AuthContext.tsx` — provides user info and `logout`

See `.claude/rules/` for detailed conventions per area (UI, CSS, API, testing), and `DESIGN.md` for the design system (tokens, theme, layout).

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

## Product character

- Member PWA for ~30 church members, mostly non-technical, mostly launched from a smartphone home screen; only admins manage users.
- Looks native per Apple HIG, split at 900px: iOS below (large titles, floating Liquid Glass tab bar, inset grouped content, 44pt controls), macOS above (inset sidebar, unified toolbar, 28pt controls).
- Member area: frosted warm-white glass over a warm mesh gradient with a Deep Gold accent — calm, bright, reverent. Admin area: flat neutral zinc surfaces, same accent, for focused data entry.
- Glass only on the navigation layer; every value comes from the tokens in `DESIGN.md`, never hardcoded. Admin features are never exposed to non-admin members.

## Subagents

Investigation, review, and verification run through dedicated read-only/test-only
subagents. The main conversation always writes the code itself, at every tier below and
across every turn of a `/goal` run — see the rationale at the end of this section.

- **Trivial** (typo, one-line config tweak): implement directly, no agents.
- **Non-trivial but contained** (a self-contained change in one area): implement
  directly. Optionally run the built-in `Explore` agent first to confirm an existing
  convention, or `researcher` when the change leans on Kobalte, drizzle-orm, Hono,
  `@solidjs/router`, or the LINE Login API. Afterward, run `reviewer` and `tester` in
  parallel automatically, without asking first — both are read-only/test-only, so the
  cost is low and they exist specifically to catch blind spots in reviewing your own
  work. If the change touches LINE auth, sessions, invite tokens, or admin routes, also
  run `security-reviewer` alongside them.
- **Large, ambiguous, or high-risk** (spans many files, the task itself is genuinely
  ambiguous, or it substantially touches a risk area: the LINE auth/session/invite flow,
  or the bulletin section type system and its three dispatchers — see
  `.claude/rules/bulletin.md`): propose that the user drive it with the built-in `/goal`
  command, with a completion condition that explicitly requires `reviewer` and `tester`
  (and `security-reviewer` where relevant) to pass — e.g. "implement X; done when
  reviewer reports no findings and tester passes," not just "implement X." `/goal`'s
  evaluator only checks the condition text, so a condition that omits the agents ends
  the loop right after implementation. Once set, each turn: research (`Explore` +
  `researcher` in parallel) → implement here → `reviewer` + `tester`
  (+ `security-reviewer` if applicable) in parallel, repeating until the evaluator
  confirms the condition holds. Always propose this rather than assuming it's wanted —
  a multi-pass run costs real time and tokens.

**Visual-verification gate** — a separate axis from the tiers above, keyed to whether
the change touches rendered UI at all, not to how risky it is:

- No rendered surface touched: skip, no browser needed.
- A small, isolated, single-property UI tweak: a quick manual glance at the running app
  is enough.
- Layout that can vary by viewport, a change spanning multiple components sharing
  styles, or chasing a reported visual bug: run `inspector`. Give it the full picture —
  it has no memory of this conversation — and treat a fix as unverified until a re-run
  comes back clean. It needs no confirmation to run, but it isn't automatic for every UI
  change either: it costs a dev server and a browser, so it's a judgment call against
  these three cases each time. It stays out of `/goal` completion conditions, since its
  verdicts are visual judgments the evaluator can't check.

This gate covers verifying a *known change*. Agreeing a direction for a UI goal and then
implementing and refining it against the rendered screen, with no plan written up front,
is the `/ui-refine` skill (explicit invocation only), which drives `inspector`.

No write agent exists at any tier: implementation is exactly the kind of work — multiple
phases sharing significant context (planning, implementation, testing) with iterative
refinement — that belongs in the main conversation. A write agent would also need nearly
every tool, hand back a working tree rather than a useful summary, and forget its own
code between fix passes. The read-only agents keep what matters: an opinion from
something that didn't write the code.

`researcher` uses `WebSearch`/`WebFetch` only; `.mcp.json` is intentionally not used
project-wide. `security-reviewer` is a narrower, hand-written agent kept alongside
`reviewer` rather than merged into it.

## Claude Code Automation

Configs in `.claude/rules/`, agents in `.claude/agents/`, skills in `.claude/skills/`.
