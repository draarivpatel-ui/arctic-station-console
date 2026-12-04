# Arctic Station Console Devpost Submission

## Elevator pitch

Arctic Station Console turns seven deterministic days of synthetic polar telemetry into an operable resilience console for power, weather, supplies and expedition judgment. It is offline-friendly, reproducible and openly labeled as demonstration data, while still performing a real first-party JSON fetch.

## Links

- Live Demo URL: https://aariv.xyz/arctic-station-console/
- Repo URL: https://github.com/draarivpatel-ui/arctic-station-console

## 30-second Judge Demo Script

0:00 to 0:06 - Open the live demo on Overview. Read the problem statement and press the 1-click Run 30s Judge Demo button above the fold.

0:06 to 0:16 - The aria-live proof card uses the real deterministic engine on the final expedition day: wind chill, baseline microgrid reserve, reserve after the diesel transfer scenario and diesel endurance appear without a page reload.

0:16 to 0:24 - Point to Time Travel at 30 January 2027 and the Overview reserve cards. The same scenario also applies the diesel reorder step used by the Supplies simulator.

0:24 to 0:30 - Open Supplies and show Generator diesel stock and days remaining. Return to Overview and press Run self-test for the 10/10 requirement proof if time remains.

## 60-second Judge Demo Script

0:00 to 0:10 - Open the live demo on Overview. Point to the persistent Nav links for Overview, Supplies and Station Log, the Time Travel slider, and the Synthetic demonstration telemetry label in the station facts.

0:10 to 0:22 - Move Time Travel from 24 January 2027 toward 30 January 2027. The Wind chill, Microgrid reserve, Battery charge and Usable daylight cards update, the Reserve margin gauge falls toward 92.8 hours, and the wind-against-consumption chart marks the selected day.

0:22 to 0:34 - Press Run self-test in Requirements and Self-Test Verification. The output reports 10/10 checks passed and 7 fetched JSON day records verified, proving routes, nesting, components, data count and deterministic telemetry from the running page.

0:34 to 0:45 - Open Station Log and choose a day card such as Severe chill hold. The nested route becomes `#/log/2027-01-27`; the detail page shows wind chill, reserve, battery, daylight, visibility, risk, Work completed and adjacent day navigation.

0:45 to 0:56 - Open Supplies. On Expedition food rations press -5% and watch daily use and days remaining change. On Generator diesel press the +40 reorder button and watch stock, days remaining and the critical, watch and steady summary recalculate.

0:56 to 1:00 - Close on the provenance line in the footer: the browser fetched the bundled first-party endpoint `./data/station.json`, and the telemetry is synthetic demonstration data rather than a live sensor feed.

## Inspiration

Polar stations operate through long periods of isolation where small changes in wind, cold, diesel, battery charge and supplies compound into mission risk. The project was inspired by the need for a console that makes those tradeoffs visible quickly while remaining reliable enough to judge without a remote service.

## What it does

The console presents seven days from 24 January 2027 through 30 January 2027 at the fictional Aurora Icefield Relay in Svalbard. A Time Travel control updates weather, microgrid reserve, battery, daylight, charts and the selected expedition log. Three linked pages cover the overview, supply planning and station log. Nested log routes show day-level work, risk and next plans. The supplies page includes a deterministic rationing and reorder simulator with clamped five percent ration steps and item-specific transfer steps.

## How we built it

The app is static HTML, CSS and JavaScript modules with no external dependencies, packages, fonts, images or API keys. `js/app.mjs` fetches `./data/station.json`, owns state, hash routing and event binding. `js/components.mjs` contains eight reusable string-rendering components, including Shell, StatusCard, SensorList, Nav, SupplyTable, DaySlider, PowerGauge and VerificationPanel. `js/station-model.mjs` holds deterministic validation, wind chill, reserve, routing and supply calculations. Node unit tests validate the model and rendered component structure, and a headless browser audit exercises real clicks, keyboard stepping, routing, responsive layouts, console errors, network failures and overflow.

## Challenges we ran into

The central challenge was making a static submission feel operational without pretending that synthetic telemetry was live. Every stored day had to agree with the wind-chill and microgrid formulas, the nested routes had to stay readable, and the supply controls needed clamped item-specific behavior rather than generic buttons. The browser audit also had to remain reproducible across desktop and mobile viewports.

## Accomplishments that we're proud of

- The visible in-page verification panel reports ten requirement checks and the fetched JSON record count.
- The app has three linked pages plus seven nested expedition day routes.
- Reserve hours, wind chill and supply projections are deterministic and validated against canonical data.
- The interface uses semantic controls, visible focus, high-contrast status colors, responsive table cards and reduced-motion support.
- There are no external runtime dependencies or remote service calls beyond the first-party static files.

## What we learned

Operational clarity depends on honest constraints. Labeling the data as synthetic did not weaken the demo; it made the calculations easier to trust because a judge can reproduce every number. Small nested routes and component manifests also become more valuable when the page itself proves that they work.

## What's next

Add import validation for new telemetry bundles, scenario comparison across two expedition weeks, print-ready incident reports, crew task assignments and a compressed binary data adapter. A future version could connect to a real station feed while keeping the deterministic offline fixture as a fallback.

## Assistance disclosure

Machine intelligence coding assistance helped draft repetitive implementation and documentation text during preparation. Aariv Patel directed the scope, reviewed and edited the output, and verified the final behavior and claims against the repository.

## Local verification

Exact test command:

```sh
nice -n 19 node --test --test-concurrency=1
```

Run the page locally:

```sh
python3 -m http.server 8000
```

Then open `http://127.0.0.1:8000/`.
