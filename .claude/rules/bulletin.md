---
paths:
  - "src/pages/Bulletin*/**"
  - "server/routes/bulletin*.ts"
  - "src/types/bulletin.ts"
  - "server/db/types.ts"
  - "src/utils/bulletin.ts"
  - "src/api/bulletin.ts"
---

# Bulletin Rules

Conventions for the bulletin section block model.

@docs/bulletin.md

## Type system

- `SectionTemplate` / `SectionData` are discriminated unions (narrow via the `type` field)
- Unknown `type` values are received as `UnknownSection`; skip rendering and editing for forward compatibility
- Use `AnySection = SectionData | UnknownSection` — do not leave values as `unknown`
- The unions exist twice: `src/types/bulletin.ts` (frontend) and `server/db/types.ts` (server). When adding a new section type, add it to both and add a case to every dispatcher

## Dispatcher pattern

Section-type-specific UI is provided through three dispatchers. When adding a new type, add a branch to **all** of them:

| File | Role |
|------|------|
| `src/pages/Bulletin/components/SectionView.tsx` | Read-only UI |
| `src/pages/Bulletin/components/SectionEditor.tsx` | Input UI |
| `src/pages/BulletinTemplate/components/SectionCard.tsx` | Template management UI |

## Server-side constraints

- Always sanitize on template save (`PUT /api/bulletin-template`):
  - Reject duplicate `id` values with 400
  - Validate that `type` is a known value (do not save unknown types) — the known values are `VALID_SECTION_TYPES` in `server/routes/bulletinTemplate.ts`; add every new type there
- Progress counting (`countProgress`) is managed in `server/routes/bulletin.ts`. Add counting logic for every new type.

## Steps to add a section type (summary)

Follow the Type system, Dispatcher pattern, and Server-side constraints sections above,
then:

1. Add test cases for the new type to `server/routes/__tests__/bulletin.test.ts`
2. Add the section to `DEFAULT_TEMPLATE` in `server/routes/bulletinTemplateDefaults.ts` and update the §5 catalog / §8 default listing in `docs/bulletin.md`
