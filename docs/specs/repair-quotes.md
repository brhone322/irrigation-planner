# Spec 2.1 — Repair quotes

Repairs are priced from **task templates** built on the P1 parts catalog and
labor rate, so repair prices follow his catalog automatically. Depends on P1
(catalog, markup, labor rate) and 2.2 (visit log).

## 1. Task templates (`src/core/repairs.ts`)

```ts
interface RepairTaskTemplate {
  id: string;
  name: string;
  parts: { partTypeId: PartTypeId; qty: number }[];
  laborHours: number;
}
```

Placeholder templates (editable in Settings → "Repair tasks"; add / edit /
delete):

| Task | Parts | Labor |
|---|---|---|
| Replace spray head | sprayBody 1, sprayNozzle 1 | 0.25 h |
| Replace nozzle | sprayNozzle 1 | 0.1 h |
| Replace rotor | rotor 1 | 0.4 h |
| Replace valve | valve 1 | 1 h |
| Fix broken lateral | lateralPipe 5 ft, fitting 2 | 0.75 h |
| Replace rain sensor | rainSensor 1 | 0.5 h |
| Replace controller | controller 1 | 1 h |
| Locate and repair wire fault | wire 25 ft | 1.5 h |

Parts use the catalog default option (or the quote's option override, as in P1).

## 2. Pricing

- Task price = Σ (part cost × qty) × (1 + markup) + laborHours × rate.
- Line price = task price × quantity.
- Repair quote = **service-call fee** (existing setting, no markup) + Σ lines.
- Show him total labor hours and parts cost; workdays rule as for installs.
- Remove the old flat "Head replacement" / "Valve rebuild" prices from the
  Settings UI and replace `repairQuote()` with the template-based version.
  Keep `withDefaults` tolerant of the old fields in saved settings.

## 3. Tasks from problem pins

- `Pin` gains optional `tasks?: { templateId: string; qty: number }[]`.
  Bump `SCHEMA_VERSION`; migration leaves it undefined.
- A problem-spot pin's card gets "Add repair task" (pick a template, qty) and
  lists its tasks with remove.
- A new repair-quote draft starts from all problem pins' tasks, plus any tasks
  added directly in the quote form.

## 4. UI

- Quote tab gets an **Install | Repair** switch.
- Repair form: task list (from pins + added), qty steppers, add task, live
  total, labor hours, note → Create quote.
- `SavedQuote` gains `kind: 'install' | 'repair'` (existing quotes are
  `'install'`). Saved quotes list shows the kind.
- **Customer quote page and PDF**: one line per task — "Replace spray head ×2
  — $96.00" — plus the service call. No part names or costs. Default image
  detail for repair quotes is **Full detail** (problem spots are the point);
  the toggle still works.

## 5. "Log visit" from a quote

On the quote page, a **Log visit** button creates a `Visit` (item 2.2) with
today's date, type `install` or `repair` matching the quote's kind, notes
`Quote #<number>`, and `quoteId`. Toast "Visit logged". No status tracking
(sent / accepted / paid) yet.

## 6. Acceptance checks

1. Unit tests: task price (markup on parts only, labor at rate), quantities,
   service-call fee, migration of old pins / quotes / settings.
2. Changing a catalog cost changes new repair quotes, not saved ones.
3. Tasks added to problem pins appear in a new repair draft.
4. Customer PDF shows task lines only; his view shows parts cost and hours.
5. Log visit creates a linked visit that appears in the Visits tab.
