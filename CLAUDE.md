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
  pricing.ts   installQuote / repairQuote: settings + choices -> line items
  zones.ts     suggestZones: traced areas (+ optional GPM) -> zone counts
  geo.ts       polygonAreaSqft
  mercator.ts  Web Mercator projection + fitView (frames the quote image)
  model.ts     Property / Pin / Area / SavedQuote types (plain JSON) + migration
src/store.ts   Storage boundary (IndexedDB today; Google Drive sync later)
src/map.ts     All Leaflet + Geoman code, behind the MapView class
src/main.ts    UI controller: state, top bar, tools, bottom sheet, hash routing
src/views/     settings.ts (Settings screen), quote.ts (Quote tab + quote page)
src/designImage.ts  Draws the customer design image on a canvas (tiles + zones + pins)
src/pdf.ts     One-page quote PDF (jsPDF, lazy-loaded) + share sheet / download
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

- **Imagery:** Esri World Imagery tiles, used keyless for the demo. Before real
  use, create a free ArcGIS Location Platform account, make an API key limited
  to the site's URL, and add `?token=` to the tile URL in `map.ts`. Keep the
  Esri attribution visible.
- **Address search:** Nominatim. Policy: ≤1 request/second, no search-as-you-type,
  keep the OSM attribution. We only search on submit.

## Status and roadmap

Done (weekend 1): address search, properties list, pins, area tracing with
square footage, editing, zone suggestion summary, on-device storage, home-screen
install (manifest + icons).

Done (weekend 2): Settings screen (business info, prices, labor, zone rules);
Quote tab (zones prefilled from the suggestion, controller/add-ons, live total
and workdays); saved quotes with frozen prices and design; quote page with the
design overlay image (zones-only / full-detail toggle, disclaimer, Esri
attribution); one-page PDF shared via the phone's share sheet (download on
desktop). The PDF is built as soon as the quote page opens, because iOS rejects
`navigator.share()` if too much time passes after the tap.

Next: test on a real iPhone (tracing by finger, share sheet, home-screen
storage). Then Google Drive sync (local-first; `drive.file` scope; one JSON
file per property + photos) before any real customer data. Then GPS-pinned
photos (check iOS keeps location data on upload), repair quote UI (math
already in `repairQuote`), visit log, good/better/best options, business logo
on quotes. AI (his own API key, monthly cap, button-triggered only):
voice-to-quote, photo analysis, lawn auto-detection.

## iPhone notes

- Safari may delete a website's data after ~7 days without a visit unless it was
  **added to the home screen**. The home-screen app keeps its storage apart from
  Safari, so install first, then enter data. The app calls
  `navigator.storage.persist()` on start.
- Until Drive sync exists, data lives only on that one device. Don't enter
  real customers yet.
