---
paths:
  - "src/**"
---

# Frontend Rules

## UI library

- Use **@kobalte/core** headless UI primitives (no Tailwind)
- Import individually from `@kobalte/core/<component>`
- Pass CSS Modules classes via the `class` prop
- Define state styles with `data-*` attribute selectors:
  - `[data-disabled]`, `[data-pressed]`, `[data-hover]`, `[data-focus-visible]`, `[data-expanded]`, `[data-checked]`

## CSS Modules

- File extension: `.module.css`, placed in the same directory as the component
- Always use CSS variables from `src/styles/tokens.css` (no hardcoded values):
  - Colors: `var(--color-*)`, focus: `var(--focus-ring)`, typography: `var(--type-*)` (HIG text styles), `var(--font-*)`, `var(--tracking-*)`
  - Spacing: `var(--space-*)`, border-radius: `var(--radius-*)`, shadows: `var(--shadow-*)`
  - Transitions: `var(--duration-*)`, `var(--ease-*)`, z-index: `var(--z-*)`
  - Layout: `var(--app-max-width)` (member layout cap below 900px), `var(--content-width)` (content column width)
  - Platform metrics: `var(--margin)`, `var(--control-height)`, `var(--control-height-sm)`, `var(--control-radius)`, `var(--field-radius)`, `var(--row-height)`, `var(--group-radius)`, `var(--bar-height)`, `var(--bar-button-size)` — iOS values below 900px, macOS values at ≥900px
- Below 900px the UI follows iOS 27, at ≥900px macOS 27 (member and admin pages alike). Prefer the platform tokens over per-component media queries; use a `@media (min-width: 900px)` block only for structural differences
- Define shared styles in `src/styles/shared.module.css` and apply them via `composes` in each page (e.g. `composes: pairedCancel from "../../styles/shared.module.css";`)

### Admin theme (`/admin` pages)

- Admin pages (AdminLayout, Management, BulletinTemplate) use the flat neutral admin palette on the same platform metrics: `--admin-*` tokens from `src/styles/admin-tokens.css` plus shared patterns in `src/styles/admin.module.css` (e.g. `composes: card from "../../styles/admin.module.css";`)
- Glass and `shared.module.css` are off limits there; see `DESIGN.md`, Do's and Don'ts

## Icons

- Use **@lucide/solid**. Standard `stroke-width={1.5}`.
- Size per platform in CSS (see DESIGN.md Components → Icons): 24px for dashboard widgets and the iOS tab bar, 16px for macOS sidebar rows

## Action buttons

- Avoid using the header `rightAction`; place action buttons inside the page container instead

## i18n

- Use `@solid-primitives/i18n`
- Locale files: `src/locales/{ja,en}.ts`
- Keys are camelCase under a per-feature namespace (e.g. `bulletin.newBulletin`)
- Never hardcode UI text — always render through `t()`

## Directory structure

- `src/api/<resource>.ts` — centralize API fetch functions here; pages do not write fetch logic inline
- `src/pages/<Page>/hooks/use<PageName>.ts` — extract complex page-specific logic into `hooks/` within the page directory; there is no global `src/hooks/`
- `src/styles/shared.module.css` — member page containers use `composes: pageContainer`, which includes the fadeIn animation (do not write it inline)

## Design details

Read @DESIGN.md before changing UI: tokens, layout, components, and the Do's and Don'ts. Its YAML front matter mirrors `src/styles/tokens.css` and `src/styles/admin-tokens.css`; change both in the same commit (`src/styles/__tests__/designTokens.test.ts` enforces it).
