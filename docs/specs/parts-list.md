# Spec P1 — Parts list v1 (cost-plus quoting)

Turn the traced design into a parts list and a cost-plus quote: **labor at his
hourly rate + parts at his cost × markup + fixed items**. The parts list is his
shopping list; the customer sees grouped totals.

All numbers below are **placeholders** (researched ballparks, see the end), and
every one is editable in Settings. Keep all math in pure, unit-tested modules
under `src/core/`, money in integer cents (`CLAUDE.md` rules apply).

## 1. Catalog (`src/core/catalog.ts`)

Part types, each holding his logged options with one default:

```ts
type PartTypeId =
  | 'sprayBody' | 'sprayNozzle' | 'rotor' | 'swingJoint' | 'fitting'
  | 'lateralPipe' | 'mainlinePipe' | 'valve' | 'valveBox' | 'wire'
  | 'dripTubing' | 'dripKit' | 'glueKit'
  | 'controller' | 'rainSensor' | 'backflow';

interface PartOption { id: string; name: string; cost: number /* cents per unit */; conductors?: number /* wire only */ }
interface PartType { id: PartTypeId; label: string; unit: 'each' | 'ft'; group: 'materials' | 'equipment'; options: PartOption[]; defaultOptionId: string }
```

Placeholder options (name — cost):

| Type | Unit | Group | Options (default first) |
|---|---|---|---|
| sprayBody | each | materials | 4" pop-up spray body — $6.00 |
| sprayNozzle | each | materials | Spray nozzle — $2.50 |
| rotor | each | materials | Rotor (PGP / 5004 class) — $14.00 |
| swingJoint | each | materials | Swing joint (1 ft funny pipe + 2 barbed elbows) — $2.00 |
| fitting | each | materials | PVC tee / elbow — $0.75 |
| lateralPipe | ft | materials | 3/4" PVC Class 200 — $0.45; 3/4" PVC Sch 40 — $0.60 |
| mainlinePipe | ft | materials | 1" PVC Sch 40 — $0.95; 1" PVC Class 200 — $0.70 |
| valve | each | materials | 1" valve — $30.00 |
| valveBox | each | materials | 10" round box — $12.00; 12" jumbo box — $28.00 |
| wire | ft | materials | 18/5 — $0.35 (5 cond.); 18/7 — $0.55 (7); 18/9 — $0.80 (9); 18/13 — $1.20 (13) |
| dripTubing | ft | materials | 1/2" inline drip — $0.18 |
| dripKit | each | materials | Drip zone kit (filter + regulator) — $40.00 |
| glueKit | each | materials | PVC primer + cement — $18.00 |
| controller | each | equipment | Basic controller — $150.00; Wi-Fi smart controller — $320.00 |
| rainSensor | each | equipment | Wired rain sensor — $35.00 |
| backflow | each | equipment | PVB backflow — $200.00; RPZ backflow — $780.00 |

Settings gets a **Parts catalog** page (link from Settings): per type, list
options (name, cost, conductors for wire), choose the default (radio), add,
edit, delete (never the last option of a type).

## 2. Estimating rules (Settings → "Estimating rules")

| Rule | Placeholder |
|---|---|
| Spray head spacing | 12 ft |
| Rotor head spacing | 35 ft |
| Drip tubing per sq ft of bed | 0.75 ft |
| Fittings per head | 2 |
| Mainline routing factor / fallback | × 1.3 / 50 ft |
| Wire routing factor / fallback | × 1.2 / 50 ft |
| Spare wire conductors | 1 |
| Valves per valve box | 3 |
| Labor rate | $85.00 / h |
| Hours per head | 0.25 |
| Hours per 100 ft of trench | 0.5 |
| Hours per valve | 1 |
| Setup hours per job | 2 |
| Parts markup | 30 % |
| Pricing mode | Cost-plus (default) / Flat per zone (today's model) |

Keep the existing per-zone prices and `installQuote` working for "Flat per
zone" mode.

## 3. Estimate math (`src/core/estimate.ts`)

Inputs: the property's areas and pins, the quote's zone count and choices,
estimating rules, catalog (with per-quote option overrides).

- **Head count per area** (spray or rotor; drip areas have no heads), with
  spacing `s`, area `A` (sq ft), perimeter `P` (ft):
  `heads = ceil(A / s² + P / (2·s) + 1)` — Pick's theorem for a head grid,
  which counts edge rows, so narrow strips get more heads than area alone.
  Add `polygonPerimeterFt` to `src/core/geo.ts` (with a test).
  Sanity check: a 24 × 24 ft square at 12 ft spacing → 4 + 4 + 1 = 9 heads.
- sprayNozzle = spray heads. swingJoint = all heads. fitting = heads × fittingsPerHead.
- lateralPipe ft = Σ (heads × spacing) per head type.
- mainlinePipe ft = distance(water-source pin → nearest valve-box pin) × 1.3;
  fallback if either pin is missing. Note which fallback was used.
- valve = quote zone count. valveBox = ceil(valves / valvesPerBox).
- wire ft = distance(controller pin → nearest valve-box pin) × 1.2, else
  fallback. Wire option = the cheapest option with `conductors ≥ zones + 1 +
  spare`; if none is big enough, the largest, with a visible warning.
- dripTubing ft = drip bed sq ft × 0.75. dripKit = drip zones (from
  `suggestZones`, or zones the user assigned to drip areas).
- glueKit = 1 per job.
- Equipment: controller (if chosen), rainSensor (if chosen), backflow (if chosen).
- **Trench ft** = lateral + mainline (drip and wire excluded).
- **Labor hours** = heads × 0.25 + trench / 100 × 0.5 + valves × 1 + setup 2.

Output: lines `{ partTypeId, optionId, name, qty, unit, unitCost, cost,
edited }`, plus notes (fallbacks, wire warning), plus totals below.

## 4. Pricing

- Materials price = Σ materials cost × (1 + markup). Equipment price = Σ
  equipment cost × (1 + markup). Labor = hours × rate. Permit = fixed setting
  price (no markup). Round each group to whole cents once.
- Workdays = hours ÷ crew ÷ hours/day, rounded up to the half day (existing
  rule).
- Saved quotes freeze everything: lines, options, rules, prices, groups.
  Add `pricingMode` to `SavedQuote`; existing saved quotes are `'perZone'` and
  must still render unchanged (migration).

## 5. Editing

- Quote draft stores `qtyOverrides: Partial<Record<PartTypeId, number>>`,
  `optionOverrides: Partial<Record<PartTypeId, string>>` and
  `customLines: { id, label, qty, unitCost, group }[]`.
- An overridden line shows an **edited** badge and "reset to estimate"; all
  other lines keep following the map.
- Per part type, an option picker (defaults to the catalog default).

## 6. UI

- **Quote tab (cost-plus mode)**: zones (as today) + controller / backflow /
  rain sensor / permit choices → **Estimate** section listing lines grouped
  Materials / Equipment with qty, option and cost → hours, markup, group
  prices, total, workdays → "Add custom line" → **Share parts list** → Create
  quote. Keep it usable at 375 px wide.
- **Share parts list**: plain text through the share sheet (copy to clipboard
  on desktop, with a toast):
  ```
  Parts — <customer>, <address>
  40 × 4" pop-up spray body
  865 ft × 3/4" PVC Class 200
  …
  Est. parts cost: $1,512.40
  ```
- **Customer quote page and PDF**: grouped lines only — Materials, Equipment,
  Labor, Permit — with total and workdays. No part names, quantities or costs.
  When a rain sensor is included add the footnote: "Rain shutoff device
  required by Florida law (F.S. 373.62)."

## 7. Acceptance checks

1. Unit tests: head formula (the 24 × 24 example), perimeter, every quantity
   rule, wire auto-sizing including the "too many zones" warning, mainline and
   wire fallbacks, markup and grouping, rounding to cents.
2. Sanity test: a typical yard — 4,000 sq ft spray turf + 6,000 sq ft rotor
   turf, 6 zones, basic controller, PVB, rain sensor, permit, pins present —
   lands between **$600 and $1,300 per zone** (expected ≈ $790).
3. Quantity override survives a map edit; reset restores the estimate.
4. Old saved quotes (per-zone) still open and export to PDF unchanged.
5. Settings → Parts catalog edits change new estimates, not saved quotes.
6. Flat-per-zone mode in Settings still produces today's quote.

## Sources for placeholders

UF/IFAS AE220 (keep sprays and rotors on separate zones; application rates);
retail and supply-house listings (Rain Bird store, Home Depot 18/7 wire,
SupplyHouse Watts RPZ, Zoro Febco PVB, Dripworks Hunter PGV); LawnLove /
Angi Tampa ($600–1,300 per zone installed); Florida Statutes 373.62 (rain
sensor). Spacing, labor productivity and markup are industry estimates, not
sourced — expect the installer to correct them.
