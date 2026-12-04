# Roadmap

The orchestrator (see `docs/orchestrator.md`) works from this file and keeps
the **Status** column current. Workers read `CLAUDE.md`, their item's section
below, and its linked spec — nothing else is needed to start.

Statuses: `todo` · `doing` · `PR open` · `done` · `blocked` · `needs you`
(a step only the owner can do) · `later` (not scheduled).

## Build order

| ID | Item | Status | Model | Depends on | Touches |
|---|---|---|---|---|---|
| 0.2 | CI on pull requests | done | Haiku | — | `.github/workflows/` |
| 0.3 | Bump GitHub Actions versions | done | Haiku | — | `.github/workflows/` |
| 0.4 | Split `main.ts` into view modules | done | Sonnet | 0.2 | `src/main.ts`, `src/views/` |
| 0.5 | Optional imagery API key | PR open | Haiku | 0.4 | `src/imagery.ts`, `src/map.ts`, `src/designImage.ts`, settings |
| 1.2 | Backup export / import (JSON) | PR open | Haiku | 0.4 | `src/store.ts`, settings view |
| — | **Stop: ask the owner before continuing** | | | | |
| 2.2 | Visit log | todo | Sonnet | 0.4 | model, store, new view |
| P1 | Parts list v1 — [spec](docs/specs/parts-list.md) | todo | Sonnet | 0.4 | `src/core/`, quote + settings views |
| 2.1 | Repair quotes — [spec](docs/specs/repair-quotes.md) | todo | Sonnet | P1, 2.2 | `src/core/`, quote view, pins |
| — | **Demo for the installer** | | | | |
| 2.3 | GPS-pinned photos | later | Sonnet | Drive or backup | |
| 2.4 | Business logo on quotes | later | Haiku | | |
| 2.5 | Good / better / best options | later | Sonnet | P1 | |
| 2.6 | Polish backlog (compact tracing banner, cramped search box, iPhone test fixes) | later | Haiku | | |
| 2.7 | Equipment history per pin (brand/model, install year, last replaced) | later | Sonnet | 2.2 | |
| P2 | Auto-placed heads on the map (feeds the parts list) | later | Opus | P1 | |
| 3.1 | AI settings panel (his API key, monthly cap) | later | Sonnet | | |
| 3.2 | Voice-to-quote | later | Opus | 3.1 | |
| 3.3 | Photo analysis | later | Sonnet | 3.1, 2.3 | |
| 3.4 | Lawn auto-detection (research spike) | later | Opus | 3.1 | |
| 3.5 | AI head placement by planting type (grass, garden, …) | later | Opus | 3.1, P2 | |
| 1.1 | Google Drive sync | later — needs you | Opus | owner's one-time Google Cloud registration | |

Not building: invoicing / scheduling / payments — recommend Square Invoices,
Wave or Jobber instead.

---

## 0.2 CI on pull requests

Add `.github/workflows/ci.yml` running on `pull_request` to `main`:
`npm ci`, `npm test`, `npm run build`. Node 24, npm cache.

Done when:
- A PR shows a passing "CI" check.
- The existing deploy workflow is unchanged.

## 0.3 Bump GitHub Actions versions

Deploy runs warn that `actions/checkout@v4`, `actions/setup-node@v4`,
`actions/upload-pages-artifact@v3`, `actions/deploy-pages@v4` target the
deprecated Node 20 runtime. Move each to its current major version (check each
action's GitHub releases; do not guess). Apply to both workflows.

Done when:
- The workflows reference current majors.
- CI passes on the PR; after merge the deploy runs without Node 20 warnings.

## 0.4 Split `main.ts` into view modules

Pure refactor, **no behavior change**. `src/main.ts` (~600 lines) holds the
home sheet, all property tabs, pages and routing; every feature edits it, so
parallel work collides. Move each tab/screen into `src/views/` (e.g.
`home.ts`, `summaryTab.ts`, `areasTab.ts`, `pinsTab.ts`, `detailsTab.ts`),
following the existing pattern of `views/quote.ts` and `views/settings.ts`:
a view is a function taking data + callbacks and returning an element. Keep
state, routing, saving and map wiring in `main.ts`.

Done when:
- `main.ts` is under ~250 lines; each view file has one job.
- Tests and build pass. Manually confirmed in the browser at phone width:
  search → create property → pin → trace → quote → PDF still work.

## 0.5 Optional imagery API key

Esri says production use of World Imagery needs an API key (free tier: 2M
tiles/month). Keep the keyless endpoint as the fallback.

- Settings → Business section: "Imagery API key (optional)" text field.
- With a key: use Esri's keyed imagery endpoint with `?token=<key>` (verify the
  exact URL in Esri's ArcGIS Location Platform docs — believed to be
  `https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}`).
  Without: today's `server.arcgisonline.com` URL.
- Both the live map and the quote image (`designImage.ts`) use the same
  source via `src/imagery.ts`. Changing the key updates the map without reload.
- When blank, show a one-line note under the field: "A free Esri key is
  recommended for business use" linking to `https://location.arcgis.com/`.

Done when:
- Blank key: identical behavior to today.
- Key set: tile requests carry the token. A bad key falls back to keyless
  rather than a blank map, or shows a clear message.

## 1.2 Backup export / import

Safety net until Drive sync: all data lives in one browser on one device.

- Settings → new "Backup" section.
- **Export**: one JSON file `irrigation-backup-YYYY-MM-DD.json` containing
  `{ app: "irrigation-planner", exportedAt, schemaVersion, settings,
  properties }`. Hand off through the share sheet on phones (iCloud / Drive /
  email), download on desktop. Generalize the share/download helper in
  `src/pdf.ts` rather than duplicating it.
- **Import**: file picker → validate the `app` field and shape → run each
  property through `migrateProperty` → merge by id (newer `updatedAt` wins) →
  ask before replacing settings. Report "Imported N properties (M updated)".
- Show "Last backup: <date>" and a gentle nudge if it's older than 14 days.

Done when:
- Unit tests cover merge-by-id and rejecting a non-backup file.
- An export → clear data → import round trip restores everything,
  including saved quotes.

## 2.2 Visit log

- Model: `Property.visits: Visit[]`, where `Visit = { id, date (YYYY-MM-DD),
  type: 'install' | 'repair' | 'inspection' | 'timer' | 'other', notes,
  quoteId? }`. Bump `SCHEMA_VERSION`; `migrateProperty` adds `visits: []`.
- New "Visits" tab on the property: add form (date defaults to today, type,
  notes), list newest first, edit and delete.
- Property list cards show "Last visit: Mar 3, 2027" when present.
- The "Log visit" button on quotes is part of item 2.1, not this item.

Done when:
- Unit tests cover the migration and newest-first ordering.
- Visits survive reload, are included in backup export (1.2), and the
  property list shows the last visit.

## P1 Parts list v1 / 2.1 Repair quotes

See the linked specs. Each is one PR.
