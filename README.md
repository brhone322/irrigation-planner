# Irrigation Planner

Map a customer's yard on satellite imagery, mark the equipment, trace the lawn
and beds, get a suggested zone count, and send a one-page quote with the
design drawn on the satellite image.

## Run it

```sh
npm install
npm run dev
```

Open the URL it prints. To try it on a phone on the same Wi-Fi, open the
"Network" URL it prints.

## Use it

1. Search an address, then tap **Start property here**.
2. **+ Pin**: pick what you're marking (controller, valve box, backflow…),
   then tap the map. Drag pins to move them.
3. **✎ Trace area**: tap the corners of a lawn or bed, then tap the first
   point or **Finish**. Set turf/bed, head type and zone number in the panel.
   Tap an area to select it, then drag its white corners to adjust it.
4. **Summary** shows square footage and suggested zones. Add the available
   GPM under **Details** to account for a weak water supply.
5. **Quote**: zones start at the suggestion. Pick the controller and add-ons,
   then tap **Create quote**. On the quote page, choose **Zones only** (the
   default; valves and notes stay private) or **Full detail**, then
   **Share PDF** to text or email it.
6. **⚙ Settings** (on the home screen): your business name, phone, prices,
   labor and zone rules. Quotes already created keep their prices.

Everything saves automatically on the device.

## Put it on GitHub Pages

1. Create a GitHub repo and push this folder to `main`.
2. In the repo: Settings → Pages → Source: **GitHub Actions**.
3. Each push to `main` runs the tests and deploys to
   `https://<you>.github.io/<repo>/`.

## On an iPhone

Open the site in Safari → Share → **Add to Home Screen**, and use it from the
home-screen icon. That keeps iOS from clearing its data. Note that the
home-screen app and Safari keep separate data.

## Working on it

See `CLAUDE.md` for the layout, rules and roadmap. It's written so Claude Code
(or a person) can pick the project up.
