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
- Progress counting (`countProgress`) is managed in `server/routes/bulletin.ts`. Give every new type counting logic, or list it in the comment there as having no required items.

## Steps to add a section type (summary)

Follow the Type system, Dispatcher pattern, and Server-side constraints sections above,
then:

1. Add a branch for the type in each of these; the typecheck doesn't catch every missing one:
   - `isValidSection` and `sanitizeTemplate` in `server/routes/bulletinTemplate.ts`
   - `buildSectionsFromTemplate` in `server/routes/bulletin.ts` (unhandled types fall through to `assignments`)
   - `normalizeSections` in `src/pages/Bulletin/hooks/useBulletinForm.ts` (unlisted types are dropped, and lost on the next save)
   - `hasSectionViewContent` in `src/utils/bulletin.ts`
2. Add test cases for the new type to `bulletin.test.ts` (generation, progress) and `bulletinTemplate.test.ts` (validation, sanitizing) in `server/routes/__tests__/`
3. Add the section to `DEFAULT_TEMPLATE` in `server/routes/bulletinTemplateDefaults.ts` and update the §5 catalog / §8 default listing in `docs/bulletin.md`
