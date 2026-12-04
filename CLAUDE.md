# Irrigation Planner

A phone-first web app for a solo residential irrigation installer in Florida.
He maps customer properties on satellite imagery (pins for controller, valves,
backflow…; traced lawn/bed areas), and gets suggested zone counts and quotes.
It replaces paper notes and slow quotes. One user. Keep it simple.

## Commands

- `npm run dev`: dev server (`--host`, so a phone on the same Wi-Fi can open it)
- `npm test`: unit tests (Vitest). Run them after touching `src/core/`.
- `npm run typecheck`, then `npm run build` (typecheck + production build to `dist/`)
- `npm run icons`: regenerate the home-screen icons in `public/`

## Layout

```
src/core/      Pure logic: no DOM, no Leaflet. Fully unit tested.
  settings.ts  Business settings + DEFAULT_SETTINGS (placeholder rates)
  pricing.ts   installQuote: settings + choices -> line items; formatMoney
  zones.ts     suggestZones: traced areas (+ optional GPM) -> zone counts
  geo.ts       polygonAreaSqft
  mercator.ts  Web Mercator projection + fitView (frames the quote image)
  model.ts     Property / Pin / Area / SavedQuote types (plain JSON) + migration
  savedQuote.ts  newSavedQuote: quote draft -> frozen SavedQuote
  backup.ts    Backup file: build, validate, merge by id, 14-day backup nudge
  visits.ts    Visit log order and date formatting
  catalog.ts   Parts catalog: part types, his options and costs (placeholders)
  estimate.ts  estimateQuote: areas + pins -> parts, labor, grouped prices
  repairs.ts   repairQuote: task templates + pin tasks -> priced repair quote
src/store.ts   Storage boundary (IndexedDB today; Google Drive sync later)
src/backup.ts  Backup export/import: store + share steps around core/backup.ts
src/map.ts     All Leaflet + Geoman code, behind the MapView class
src/leaflet-setup.ts  Exposes Leaflet as window.L for Geoman (import first)
src/main.ts    App controller: state, saving, hash routing; hands data to views/
src/style.css  All styles
src/views/     Screens and panel parts, each built from data + callbacks
  propertySheet.ts  Property panel: tab bar and whichever tab is open
  summaryTab.ts     Summary tab: square footage and suggested zones
  areasTab.ts       Areas tab: one editable card per traced area
  pinsTab.ts        Pins tab: one editable card per pin
  visitsTab.ts      Visits tab: log, edit and delete visits
  detailsTab.ts     Details tab: customer info, water supply, notes, delete
  quote.ts          Quote tab (in the panel) and the quote page layout
  quoteScreen.ts    Quote page async work: design image, PDF, share
  estimateSection.ts  Cost-plus part of the Quote tab: editable parts list
  catalog.ts        Parts catalog page: options, costs, default per part type
  repairSection.ts  Repair form on the Quote tab: tasks, steppers, parts, totals
  repairTasks.ts    Repair tasks page: edit the templates repair quotes use
  common.ts         Shared bits for the property tabs (callbacks, field, fmtSqft)
  home.ts           Home panel: search results and saved properties
  topbar.ts         Top bar: address search, or title and Back in a property
  tools.ts          Floating map tools: + Pin, Trace area, banners
  sheet.ts          Bottom sheet frame with the collapse handle
  page.ts           Full-screen page frame with Back (settings, quote)
  settings.ts       Settings screen: business info, prices, labor, zone rules
  backup.ts         Settings → Backup section: last backup, export, import
src/designImage.ts  Draws the customer design image on a canvas (tiles + zones + pins)
src/pdf.ts     One-page quote PDF (jsPDF, lazy-loaded)
src/share.ts   Share sheet on phones, download on desktop (used by PDF and backup)
src/imagery.ts Satellite tile source, shared by the map and the quote image
src/dom.ts     Tiny h() element helper (no UI framework, on purpose)
src/geocode.ts Address search (OpenStreetMap Nominatim)
```

## Rules

- **Money is integer cents.** Format only at display time with `formatMoney`.
- **Business numbers come from `Settings`, never hard-coded.** New price or
  rule? Add it to `Settings` and `DEFAULT_SETTINGS`; `withDefaults` keeps old
  saved settings working.
- **Pricing/zone math stays pure and tested** in `src/core/`. It is the part
  that has to be right.
- **Data model is JSON-only.** Properties will sync to Google Drive as files,
  so no class instances, Dates or Maps in stored objects. If you change the
  shape, bump `SCHEMA_VERSION` and handle old records in `migrateProperty`.
- **Saved quotes are frozen.** A `SavedQuote` copies its line items and the
  design (areas + pins) at creation. Never recompute a sent quote from
  current settings or the current map.
- **Zones-only quotes** show areas plus `ZONES_ONLY_PIN_KINDS` (controller,
  backflow, rain sensor). Valves, problem spots and notes stay private unless
  he picks "Full detail".
- **All storage goes through `store`.** Don't call IndexedDB elsewhere.
- **Leaflet/Geoman stays inside `map.ts`.** The rest of the app uses plain
  `{lat, lng}`. Geoman's finish/undo for tracing use private methods; they are
  isolated in `MapView.finishTrace` / `undoTracePoint`.
- **Phone first.** Inputs are 16px (stops iOS zoom-on-focus), and tap targets
  are big. Check changes at 375px wide.

## External services

- **Imagery:** Esri World Imagery tiles, keyless today. Esri says production
  use needs a free ArcGIS Location Platform API key (roadmap 0.5 makes it an
  optional setting). Keep the Esri attribution visible.
- **Address search:** Nominatim. Policy: ≤1 request/second, no search-as-you-type,
  keep the OSM attribution. We only search on submit.

## Status, roadmap and workflow

Built so far: properties on satellite imagery, pins, area tracing, zone
suggestions, settings, install quotes with a design-overlay image and PDF,
on-device storage, home-screen install, wide-screen sidebar. The PDF is built
as soon as the quote page opens, because iOS rejects `navigator.share()` if
too much time passes after the tap.

- **What to build next:** `ROADMAP.md` (feature table, specs, statuses).
  Larger specs live in `docs/specs/`.
- **How work is run:** `docs/orchestrator.md` (orchestrator, worker briefs,
  reviewer, model choice).
- **Git:** never commit to `main`. Each item gets a `feat/<id>-<slug>`
  branch and a PR; CI must pass; the owner merges. Merging to `main` deploys
  to GitHub Pages within about a minute.

## iPhone notes

- Safari may delete a website's data after ~7 days without a visit unless it was
  **added to the home screen**. The home-screen app keeps its storage apart from
  Safari, so install first, then enter data. The app calls
  `navigator.storage.persist()` on start.
- Until Drive sync exists, data lives only on that one device. The JSON
  backup (roadmap 1.2) is the safety net.
