import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  DAY_COUNT,
  addDays,
  adjustedDailyUse,
  buildReserveTransferScenario,
  buildSupplyRow,
  buildSupplyRows,
  clampDayIndex,
  createRequirementReport,
  dateForIndex,
  dayForDate,
  dayForIndex,
  dayIndexForDate,
  dieselEnergyKwh,
  effectiveOnHand,
  formatDateLong,
  formatDateShort,
  hashForDay,
  microgridReserveHours,
  netWindKwh,
  normalizeHash,
  normalizeSupplyPlans,
  parseIsoDate,
  parseRoute,
  sanitizeRationPct,
  sanitizeReorderUnits,
  summarizeDay,
  summarizeSupplyRows,
  supplyDaysRemaining,
  supplyStatusForDays,
  updateSupplyPlan,
  validateStationData,
  windChillC,
  windCoveragePct
} from '../js/station-model.mjs';
import {
  DaySlider,
  EnergyChart,
  JudgeDemoPanel,
  LogDayPage,
  LogListPage,
  Nav,
  OverviewPage,
  PowerGauge,
  SensorList,
  Shell,
  StatusCard,
  SuppliesPage,
  SupplyTable,
  VerificationPanel,
  componentManifest,
  escapeHtml,
  renderPage,
  requirementReport
} from '../js/components.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const data = JSON.parse(fs.readFileSync(path.join(root, 'data/station.json'), 'utf8'));
const appSource = fs.readFileSync(path.join(root, 'js/app.mjs'), 'utf8');

test('station data passes the complete deterministic validator', () => {
  assert.deepEqual(validateStationData(data), []);
});

test('station data contains exactly seven day records', () => {
  assert.equal(data.days.length, DAY_COUNT);
});

test('station data contains seven supply lines', () => {
  assert.equal(data.supplies.length, 7);
});

test('station meta names the synthetic demonstration data honestly', () => {
  assert.equal(data.meta.datasetLabel, 'Synthetic demonstration telemetry');
  assert.match(data.meta.datasetNote, /not a live sensor feed/);
});

test('station meta uses Svalbard Arctic context', () => {
  assert.match(data.meta.location, /Svalbard/);
  assert.match(data.meta.coordinates, /80\.4 N/);
});

test('microgrid constants are positive finite numbers', () => {
  for (const field of ['batteryCapacityKwh', 'criticalLoadKw', 'dieselEnergyKwhPerLitre', 'generatorEfficiency']) {
    assert.equal(typeof data.meta[field], 'number');
    assert.ok(data.meta[field] > 0);
  }
});

test('first and last dates match the expedition week', () => {
  assert.equal(data.meta.firstDate, '2027-01-24');
  assert.equal(data.meta.lastDate, '2027-01-30');
  assert.equal(data.days[0].date, '2027-01-24');
  assert.equal(data.days.at(-1).date, '2027-01-30');
});

test('all expedition dates are unique and contiguous', () => {
  assert.equal(new Set(data.days.map((day) => day.date)).size, DAY_COUNT);
  for (let index = 1; index < data.days.length; index += 1) {
    assert.equal(addDays(data.days[index - 1].date, 1), data.days[index].date);
  }
});

for (const day of data.days) {
  test(`${day.date} wind chill matches the deterministic formula`, () => {
    assert.equal(windChillC(day.temperatureC, day.windSpeedKph), day.windChillC);
  });
  test(`${day.date} reserve hours match the deterministic microgrid formula`, () => {
    assert.equal(microgridReserveHours(day, data.meta), day.microgridReserveHours);
  });
  test(`${day.date} log has required operational content`, () => {
    assert.ok(day.log.title.length > 4);
    assert.ok(day.log.summary.length > 40);
    assert.equal(day.log.work.length, 3);
    assert.ok(day.log.powerNote.length > 20);
    assert.ok(day.log.supplyNote.length > 20);
    assert.ok(day.log.nextPlan.length > 20);
  });
}

test('wind chill known case is exact', () => {
  assert.equal(windChillC(-30, 40), -47.5);
});

test('diesel energy conversion uses density and efficiency', () => {
  assert.ok(Math.abs(dieselEnergyKwh(100, data.meta) - 326.4) < 1e-9);
});

test('net wind and wind coverage are deterministic for the first day', () => {
  const day = data.days[0];
  assert.equal(netWindKwh(day), 1.5);
  assert.equal(windCoveragePct(day), 104.3);
});

test('day summary exposes reserve cold and daylight states', () => {
  const summary = summarizeDay(data.days[6], data.meta);
  assert.equal(summary.reserveHours, 92.8);
  assert.equal(summary.reserve.id, 'critical');
  assert.equal(summary.cold.id, 'steady');
  assert.equal(summary.cold.label, 'Managed');
  assert.equal(summary.daylight.id, 'steady');
});

test('parseIsoDate accepts a valid expedition date', () => {
  assert.deepEqual(parseIsoDate('2027-01-24'), { year: 2027, month: 1, day: 24, utc: Date.UTC(2027, 0, 24) });
});

test('parseIsoDate rejects invalid calendar dates', () => {
  assert.equal(parseIsoDate('2027-02-30'), null);
  assert.equal(parseIsoDate('24 January 2027'), null);
});

test('date formatters are deterministic', () => {
  assert.equal(formatDateShort('2027-01-04'), 'Jan 4');
  assert.equal(formatDateLong('2027-01-04'), '4 January 2027');
});

test('addDays crosses month boundaries correctly', () => {
  assert.equal(addDays('2027-01-31', 1), '2027-02-01');
  assert.equal(addDays('2027-01-24', -1), '2027-01-23');
});

test('normalizeHash handles bare hash and trailing slash forms', () => {
  assert.equal(normalizeHash('#/'), '/');
  assert.equal(normalizeHash('/supplies/'), '/supplies');
  assert.equal(normalizeHash('log'), '/log');
});

for (const [hash, name] of [['#/', 'overview'], ['#/supplies', 'supplies'], ['#/log', 'log']]) {
  test(`parseRoute resolves ${hash} to ${name}`, () => {
    assert.equal(parseRoute(hash).name, name);
  });
}

for (const day of data.days) {
  test(`nested route parser accepts ${day.date}`, () => {
    const route = parseRoute(hashForDay(day.date));
    assert.equal(route.name, 'log-day');
    assert.equal(route.dayDate, day.date);
  });
}

for (const bad of ['#/unknown', '#/log/2027-02-01-extra', '#/supplies/1', '#/log/', '']) {
  test(`parseRoute rejects ${bad || 'empty input'} safely`, () => {
    const route = parseRoute(bad);
    assert.equal(typeof route.name, 'string');
  });
}

test('parseRoute marks a truly unknown route as not found', () => {
  assert.equal(parseRoute('#/unknown').name, 'not-found');
});

test('hashForDay produces the nested route format', () => {
  assert.equal(hashForDay('2027-01-30'), '#/log/2027-01-30');
});

test('day index helpers resolve exact records', () => {
  assert.equal(dayIndexForDate(data, '2027-01-27'), 3);
  assert.equal(dayForDate(data, '2027-01-27').temperatureC, -29.5);
  assert.equal(dateForIndex(data, 6), '2027-01-30');
  assert.equal(dayForIndex(data, 6).log.title, 'Reserve threshold review');
});

test('clampDayIndex constrains low high and fractional values', () => {
  assert.equal(clampDayIndex(-2, data), 0);
  assert.equal(clampDayIndex(20, data), 6);
  assert.equal(clampDayIndex(2.6, data), 3);
});

test('sanitizeRationPct rounds to five percent steps', () => {
  assert.equal(sanitizeRationPct(97), 95);
  assert.equal(sanitizeRationPct(98), 100);
});

test('sanitizeRationPct clamps to the simulator range', () => {
  assert.equal(sanitizeRationPct(0), 50);
  assert.equal(sanitizeRationPct(140), 110);
  assert.equal(sanitizeRationPct(Number.NaN), 100);
});

test('sanitizeReorderUnits rounds to item transfer steps', () => {
  const diesel = data.supplies.find((item) => item.id === 'generator-diesel');
  assert.equal(sanitizeReorderUnits(41, diesel), 40);
  assert.equal(sanitizeReorderUnits(-20, diesel), 0);
  assert.equal(sanitizeReorderUnits(9999, diesel), 480);
});

test('normalizeSupplyPlans creates defaults for every item', () => {
  const plans = normalizeSupplyPlans(data, {});
  assert.equal(Object.keys(plans).length, 7);
  for (const item of data.supplies) {
    assert.deepEqual(plans[item.id], { rationPct: 100, reorderUnits: 0 });
  }
});

test('adjustedDailyUse scales linearly with rationing', () => {
  const food = data.supplies[0];
  assert.equal(adjustedDailyUse(food, 100), 5);
  assert.equal(adjustedDailyUse(food, 50), 2.5);
  assert.equal(adjustedDailyUse(food, 110), 5.5);
});

test('effectiveOnHand adds reorder units exactly', () => {
  const diesel = data.supplies.find((item) => item.id === 'generator-diesel');
  assert.equal(effectiveOnHand(diesel, 40), 158);
});

test('baseline food days remaining are exact', () => {
  const food = data.supplies[0];
  assert.equal(supplyDaysRemaining(food, { rationPct: 100, reorderUnits: 0 }), 11.6);
});

test('rationing food to fifty percent doubles remaining days', () => {
  const food = data.supplies[0];
  assert.equal(supplyDaysRemaining(food, { rationPct: 50, reorderUnits: 0 }), 23.2);
});

test('reordering diesel increases stock and remaining days', () => {
  const diesel = data.supplies.find((item) => item.id === 'generator-diesel');
  const row = buildSupplyRow(diesel, { rationPct: 100, reorderUnits: 40 });
  assert.equal(row.effectiveOnHand, 158);
  assert.equal(row.daysRemaining, 18);
});

test('supply status thresholds are strict and ordered', () => {
  const water = data.supplies.find((item) => item.id === 'potable-water');
  assert.equal(supplyStatusForDays(4.9, water).id, 'critical');
  assert.equal(supplyStatusForDays(8.9, water).id, 'watch');
  assert.equal(supplyStatusForDays(9, water).id, 'steady');
});

test('buildSupplyRows returns one deterministic row per inventory item', () => {
  const rows = buildSupplyRows(data, {});
  assert.equal(rows.length, 7);
  for (const row of rows) {
    assert.equal(typeof row.daysRemaining, 'number');
    assert.ok(['critical', 'watch', 'steady'].includes(row.status.id));
    assert.equal(row.plan.rationPct, 100);
  }
});

test('baseline water is critical and food is watch', () => {
  const rows = buildSupplyRows(data, {});
  assert.equal(rows.find((row) => row.id === 'potable-water').status.id, 'critical');
  assert.equal(rows.find((row) => row.id === 'food-rations').status.id, 'watch');
});

test('updateSupplyPlan increments rationing without mutating the input', () => {
  const before = normalizeSupplyPlans(data, {});
  const after = updateSupplyPlan(data, before, 'food-rations', { rationSteps: 1 });
  assert.equal(before['food-rations'].rationPct, 100);
  assert.equal(after['food-rations'].rationPct, 105);
});

test('updateSupplyPlan decrements rationing at the lower clamp', () => {
  const before = normalizeSupplyPlans(data, { 'food-rations': { rationPct: 50, reorderUnits: 0 } });
  const after = updateSupplyPlan(data, before, 'food-rations', { rationSteps: -1 });
  assert.equal(after['food-rations'].rationPct, 50);
});

test('updateSupplyPlan adds item-specific reorder steps', () => {
  const after = updateSupplyPlan(data, {}, 'generator-diesel', { reorderSteps: 1 });
  assert.equal(after['generator-diesel'].reorderUnits, 40);
});

test('updateSupplyPlan never removes stock below zero reorder units', () => {
  const after = updateSupplyPlan(data, {}, 'generator-diesel', { reorderSteps: -1 });
  assert.equal(after['generator-diesel'].reorderUnits, 0);
});

test('updateSupplyPlan ignores unknown supply ids safely', () => {
  const after = updateSupplyPlan(data, {}, 'not-a-supply', { reorderSteps: 1 });
  assert.equal(Object.keys(after).length, 7);
  assert.equal(after['not-a-supply'], undefined);
});

test('supply summary counts statuses and empty lines', () => {
  const rows = buildSupplyRows(data, {});
  const summary = summarizeSupplyRows(rows);
  assert.equal(summary.critical + summary.watch + summary.steady, 7);
  assert.equal(summary.emptyWithinSevenDays, rows.filter((row) => row.afterSevenDays < 0).length);
});

test('seven-day use projection is exact for food', () => {
  const rows = buildSupplyRows(data, {});
  const food = rows.find((row) => row.id === 'food-rations');
  assert.equal(food.sevenDayUse, 35);
  assert.equal(food.afterSevenDays, 23);
});

test('reserve transfer scenario computes final-day engine metrics from real data', () => {
  const scenario = buildReserveTransferScenario(data, {});
  assert.equal(scenario.date, '2027-01-30');
  assert.equal(scenario.reorderUnits, 40);
  assert.equal(scenario.windChill, -34.8);
  assert.equal(scenario.baselineReserveHours, 92.8);
  assert.equal(scenario.baselineReserveStatus.id, 'critical');
  assert.equal(scenario.transferReserveHours, 147.2);
  assert.equal(scenario.transferReserveStatus.id, 'steady');
  assert.equal(scenario.supplyStock, 158);
  assert.equal(scenario.supplyDaysRemaining, 18);
  assert.equal(scenario.nextPlans['generator-diesel'].reorderUnits, 40);
});

test('reserve transfer scenario is idempotent for repeated judge demo runs', () => {
  const first = buildReserveTransferScenario(data, {});
  const second = buildReserveTransferScenario(data, first.nextPlans);
  assert.equal(second.reorderUnits, 40);
  assert.equal(second.supplyStock, 158);
  assert.equal(second.transferReserveHours, 147.2);
});

test('validator catches duplicate day dates', () => {
  const copy = JSON.parse(JSON.stringify(data));
  copy.days[1].date = copy.days[0].date;
  assert.ok(validateStationData(copy).some((error) => error.includes('duplicate date')));
});

test('validator catches inverted supply thresholds', () => {
  const copy = JSON.parse(JSON.stringify(data));
  copy.supplies[0].criticalDays = 20;
  assert.ok(validateStationData(copy).some((error) => error.includes('thresholds inverted')));
});

test('validator catches a broken deterministic reserve field', () => {
  const copy = JSON.parse(JSON.stringify(data));
  copy.days[0].microgridReserveHours += 1;
  assert.ok(validateStationData(copy).some((error) => error.includes('reserve hours')));
});

test('requirement report passes ten checks for the real data and manifest', () => {
  const report = createRequirementReport(data, componentManifest, 7);
  assert.equal(report.total, 10);
  assert.equal(report.passed, 10);
  assert.equal(report.allPassed, true);
});

test('requirement report fails when fetched record count is wrong', () => {
  const report = createRequirementReport(data, componentManifest, 6);
  assert.equal(report.allPassed, false);
  assert.equal(report.checks.find((check) => check.id === 'json-records').pass, false);
});

test('app source fetches the first-party station JSON endpoint', () => {
  assert.match(appSource, /fetch\('\.\/data\/station\.json'/);
});

test('app source never references an external http API', () => {
  assert.equal(appSource.includes('https://'), false);
  assert.equal(appSource.includes('http://'), false);
});

test('escapeHtml escapes markup and quotes', () => {
  assert.equal(escapeHtml('<b>"x"</b>'), '&lt;b&gt;&quot;x&quot;&lt;/b&gt;');
});

test('component manifest has at least five reusable components', () => {
  assert.ok(componentManifest.length >= 5);
});

test('component manifest names every required component', () => {
  const names = new Set(componentManifest.map((component) => component.name));
  for (const name of ['Shell', 'StatusCard', 'SensorList', 'Nav', 'SupplyTable', 'DaySlider', 'PowerGauge']) {
    assert.ok(names.has(name));
  }
});

test('Shell manifest declares children support', () => {
  assert.equal(componentManifest.find((component) => component.name === 'Shell').acceptsChildren, true);
});

test('StatusCard manifest declares props support', () => {
  assert.equal(componentManifest.find((component) => component.name === 'StatusCard').acceptsProps, true);
});

test('SensorList manifest declares nesting inside StatusCard', () => {
  assert.equal(componentManifest.find((component) => component.name === 'SensorList').nestedInside, 'StatusCard');
});

test('Nav renders all three linked pages', () => {
  const html = Nav({ activeRoute: 'overview' });
  assert.match(html, /href="#\/"/);
  assert.match(html, /href="#\/supplies"/);
  assert.match(html, /href="#\/log"/);
});

test('Nav marks the active page with aria-current', () => {
  const html = Nav({ activeRoute: 'supplies' });
  assert.match(html, /class="nav-link active" href="#\/supplies" aria-current="page"/);
});

test('Nav treats a nested log day as part of Station Log', () => {
  const html = Nav({ activeRoute: 'log-day' });
  assert.match(html, /class="nav-link active" href="#\/log" aria-current="page"/);
});

test('DaySlider renders seven steps and the selected date', () => {
  const html = DaySlider({ days: data.days, selectedIndex: 6 });
  assert.match(html, /type="range"/);
  assert.match(html, /max="6"/);
  assert.match(html, /30 January 2027/);
  assert.equal((html.match(/<span class="day-tick/g) || []).length, 7);
});

test('JudgeDemoPanel exposes the problem statement button and live proof card', () => {
  const html = JudgeDemoPanel();
  assert.match(html, /Isolated polar crews can miss the moment/);
  assert.match(html, /<button[^>]*id="run-judge-demo"[^>]*type="button"/);
  assert.match(html, /Run 30s Judge Demo/);
  assert.match(html, /id="judge-demo-proof" aria-live="polite"/);
  assert.match(html, /data-demo-value="verdict"/);
});

test('SensorList renders sensor labels and values', () => {
  const html = SensorList({ sensors: [{ label: 'Wind', value: '32 km/h' }] });
  assert.match(html, /data-component="SensorList"/);
  assert.match(html, /Wind/);
  assert.match(html, /32 km\/h/);
});

test('StatusCard nests SensorList inside its own markup', () => {
  const html = StatusCard({ title: 'Power', value: '92.8', sensors: [{ label: 'Load', value: '2.4 kW' }] });
  assert.ok(html.indexOf('data-component="StatusCard"') < html.indexOf('data-component="SensorList"'));
  assert.match(html, /data-nested-component="SensorList"/);
});

test('StatusCard escapes untrusted props', () => {
  const html = StatusCard({ title: '<script>', value: '1', sensors: [] });
  assert.equal(html.includes('<script>'), false);
});

test('PowerGauge renders an accessible value and unit', () => {
  const html = PowerGauge({ label: 'Reserve margin', value: 92.8, unit: 'hours', tone: 'critical' });
  assert.match(html, /aria-label="Reserve margin 92.8 hours"/);
  assert.match(html, /power-gauge critical/);
});

test('EnergyChart renders paired bars for every day', () => {
  const html = EnergyChart({ days: data.days, selectedIndex: 2 });
  assert.equal((html.match(/class="wind-bar"/g) || []).length, 7);
  assert.equal((html.match(/class="use-bar"/g) || []).length, 7);
});

test('EnergyChart marks the Time Travel selected day', () => {
  const html = EnergyChart({ days: data.days, selectedIndex: 2 });
  assert.match(html, /class="energy-day active"/);
});

test('Shell places children inside the main page content', () => {
  const html = Shell({ children: '<div id="child-proof">child</div>', data, activeRoute: 'overview' });
  assert.ok(html.indexOf('id="page-content"') < html.indexOf('id="child-proof"'));
  assert.match(html, /data-accepts-children="true"/);
});

test('Shell includes the first-party JSON provenance line', () => {
  const html = Shell({ children: '', data, activeRoute: 'overview' });
  assert.match(html, /\.\/data\/station\.json/);
});

test('VerificationPanel renders the passing count and check list', () => {
  const report = requirementReport(data, 7);
  const html = VerificationPanel({ report });
  assert.match(html, /10\/10 checks passed/);
  assert.equal((html.match(/data-check-id=/g) || []).length, 10);
});

test('OverviewPage renders four StatusCard components', () => {
  const html = OverviewPage({ data, selectedDayIndex: 0, report: requirementReport(data) });
  assert.equal((html.match(/data-component="StatusCard"/g) || []).length, 4);
});

test('OverviewPage renders the PowerGauge and verification panel', () => {
  const html = OverviewPage({ data, selectedDayIndex: 0, report: requirementReport(data) });
  assert.match(html, /data-component="PowerGauge"/);
  assert.match(html, /data-component="VerificationPanel"/);
});

test('OverviewPage reflects Time Travel day selection', () => {
  const html = OverviewPage({ data, selectedDayIndex: 6, report: requirementReport(data) });
  assert.match(html, /Reserve threshold review/);
  assert.match(html, /92\.8/);
});

test('SupplyTable renders every inventory row', () => {
  const rows = buildSupplyRows(data, {});
  const html = SupplyTable({ rows });
  assert.equal((html.match(/<tr data-item-id=/g) || []).length, 7);
});

test('SupplyTable renders four simulator controls per row', () => {
  const rows = buildSupplyRows(data, {});
  const html = SupplyTable({ rows });
  assert.equal((html.match(/data-action=/g) || []).length, 28);
});

test('SupplyTable exposes ration and reorder output ids', () => {
  const rows = buildSupplyRows(data, {});
  const html = SupplyTable({ rows });
  assert.match(html, /id="ration-generator-diesel"/);
  assert.match(html, /id="reorder-generator-diesel"/);
});

test('SuppliesPage baseline has visible critical and watch states', () => {
  const html = SuppliesPage({ data, supplyPlans: {} });
  assert.match(html, /status-pill critical/);
  assert.match(html, /status-pill watch/);
});

test('SuppliesPage reflects a deterministic reorder plan', () => {
  const plans = updateSupplyPlan(data, {}, 'generator-diesel', { reorderSteps: 1 });
  const html = SuppliesPage({ data, supplyPlans: plans });
  assert.match(html, />158</);
  assert.match(html, />18.0<\/strong><span>days<\/span>/);
});

test('LogListPage links every nested day route', () => {
  const html = LogListPage({ data, selectedDayIndex: 0 });
  for (const day of data.days) {
    assert.match(html, new RegExp(`href="#/log/${day.date}"`));
  }
});

test('LogDayPage renders the nested date detail', () => {
  const html = LogDayPage({ data, date: '2027-01-30' });
  assert.match(html, /data-log-date="2027-01-30"/);
  assert.match(html, /Reserve threshold review/);
  assert.match(html, /92\.8 hours/);
});

test('LogDayPage links adjacent days when they exist', () => {
  const html = LogDayPage({ data, date: '2027-01-27' });
  assert.match(html, /#\/log\/2027-01-26/);
  assert.match(html, /#\/log\/2027-01-28/);
});

test('LogDayPage returns not found for an unknown date', () => {
  const html = LogDayPage({ data, date: '2027-02-01' });
  assert.match(html, /Route not found/);
});

test('renderPage dispatches overview supplies log and nested log routes', () => {
  for (const [hash, marker] of [
    ['#/', 'overview-page'],
    ['#/supplies', 'supplies-page'],
    ['#/log', 'log-page'],
    ['#/log/2027-01-30', 'log-day-page']
  ]) {
    assert.match(renderPage({ route: parseRoute(hash), data }), new RegExp(marker));
  }
});

test('renderPage dispatches unknown routes to the recovery page', () => {
  assert.match(renderPage({ route: parseRoute('#/missing'), data }), /Route not found/);
});

test('all rendered core pages are substantial HTML documents fragments', () => {
  for (const hash of ['#/', '#/supplies', '#/log', '#/log/2027-01-30']) {
    assert.ok(renderPage({ route: parseRoute(hash), data }).length > 1000);
  }
});

function rolelessLabelledDivs(html) {
  return [...html.matchAll(/<div\b[^>]*>/g)]
    .map((match) => match[0])
    .filter((tag) => /\baria-label=|\baria-labelledby=/.test(tag))
    .filter((tag) => !/\brole=/.test(tag));
}

test('every labelled div in rendered pages carries a group role', () => {
  for (const hash of ['#/', '#/supplies', '#/log', '#/log/2027-01-30']) {
    const html = renderPage({ route: parseRoute(hash), data });
    assert.deepEqual(rolelessLabelledDivs(html), [], `${hash} has an unnamed generic container`);
  }
});

test('labelled legend, plan controls and supply summary expose role=group', () => {
  const overview = renderPage({ route: parseRoute('#/'), data });
  assert.match(overview, /<div class="chart-legend" role="group" aria-label="Chart legend">/);
  const supplies = renderPage({ route: parseRoute('#/supplies'), data });
  assert.match(supplies, /<div class="plan-controls" role="group" aria-label="Rationing and reorder controls for /);
  assert.match(supplies, /<div class="supply-summary" role="group" aria-label="Supply risk summary">/);
});
