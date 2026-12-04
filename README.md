# Arctic Station Console

Arctic Station Console is a zero-external-dependency static web app built for The Arcticathon. It presents seven deterministic days of synthetic Arctic field-station telemetry as an operable resilience console for power, weather, supplies and expedition decisions.

**Live demo:** [https://aariv.xyz/arctic-station-console/](https://aariv.xyz/arctic-station-console/)
**Devpost judge brief:** [DEVPOST_SUBMISSION.md](DEVPOST_SUBMISSION.md)

The demo station is Aurora Icefield Relay on Nordaustlandet, Svalbard. The telemetry is modeled in the style of a Svalbard or Alert winter station, but it is synthetic demonstration data rather than a live feed. That is deliberate. The console can be judged offline, every calculation is reproducible, and the browser still performs a real first-party `fetch('./data/station.json')` request.

## Run

Any static file server rooted at this directory works because the app fetches the bundled JSON endpoint.

```sh
python3 -m http.server 8000
```

Open `http://127.0.0.1:8000/` and use the three linked pages.

- `#/` Overview
- `#/supplies` Supplies
- `#/log` Station Log
- `#/log/2027-01-24` through `#/log/2027-01-30` nested expedition day detail routes

## Requirement map

- Three linked pages are implemented in the persistent Nav component.
- The Station Log has one nested route per expedition day.
- Eight reusable string-rendering components are registered in `js/components.mjs`: Shell, StatusCard, SensorList, Nav, SupplyTable, DaySlider, PowerGauge and VerificationPanel.
- Shell accepts children. StatusCard accepts props. SensorList is nested inside every StatusCard.
- `js/app.mjs` fetches `./data/station.json` with the browser Fetch API.
- The Time Travel range input covers all seven days and updates deterministic telemetry, charts, reserve calculations and nested log dates.
- Supplies includes an interactive reorder and rationing simulator with clamped, item-specific transfer steps and five percent rationing steps.
- The Overview page includes a visible Requirements and Self-Test Verification panel. It proves routes, nesting, component structure, JSON record count and deterministic telemetry.

## Files

- `index.html` static entry point
- `styles.css` full polar instrument visual system and responsive layout
- `js/app.mjs` browser fetch, state, routing and event binding
- `js/components.mjs` reusable rendering components
- `js/station-model.mjs` deterministic pure model and validation logic
- `data/station.json` seven days of canonical telemetry and inventory data
- `tests/station.test.mjs` Node unit tests
- `tests/browser-audit.mjs` real headless Chrome interaction audit

## Verification

Run the unit tests with the exact required command.

```sh
nice -n 19 node --test --test-concurrency=1
```

Run the browser audit directly.

```sh
nice -n 19 node tests/browser-audit.mjs
```

The browser audit uses a random local server port and a random Chrome DevTools port, never ports 9333 or 9335. It verifies real pointer clicks and keyboard stepping at `1440x900` and `390x844`, checks console errors, page exceptions, network failures, external requests and horizontal overflow, captures screenshots into `docs/`, then deletes its temporary Chrome profile. On Linux systems without Chrome or Chromium it downloads a pinned Chrome headless shell and its documented runtime libraries into a temporary folder, verifies the browser archive digest, and deletes the temporary runtime afterward. Set `CHROME_PATH` or `CHROME_BIN` to use a specific browser executable.

## Data model

The power reserve calculation combines usable diesel energy and battery energy, then divides by the critical station load.

```text
reserve hours = (diesel litres x 9.6 kWh per litre x 0.34 efficiency + battery capacity x state of charge) / critical load
```

Wind chill uses the standard North American wind chill equation and is rounded to one decimal place. All stored telemetry in `data/station.json` must match those deterministic calculations. The validator and unit tests enforce that relationship.

## Design and accessibility

The interface uses a crisp cold-slate and ice-white polar instrument palette. It has semantic controls, visible focus rings, high-contrast status colors, mobile card layouts for wide tables, no external fonts or images, and a reduced-motion media rule after the base rules. The writing avoids em dashes and en dashes.
