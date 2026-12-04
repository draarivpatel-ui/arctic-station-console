import {
  ROUTES,
  batteryEnergyKwh,
  buildSupplyRows,
  clampDayIndex,
  coldStatus,
  createRequirementReport,
  daylightStatus,
  formatDateLong,
  formatDateShort,
  hashForDay,
  microgridReserveHours,
  netWindKwh,
  reserveStatus,
  summarizeDay,
  summarizeSupplyRows,
  windCoveragePct
} from './station-model.mjs';

export function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function formatNumber(value, digits = 1) {
  if (!Number.isFinite(value)) return '0';
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits
  }).format(value);
}

export function formatCompactNumber(value) {
  if (!Number.isFinite(value)) return '0';
  const digits = Math.abs(value) < 10 && value % 1 !== 0 ? 1 : 0;
  return formatNumber(value, digits);
}

export const componentManifest = Object.freeze([
  Object.freeze({ name: 'Shell', acceptsChildren: true, acceptsProps: true, purpose: 'Application frame and persistent expedition controls' }),
  Object.freeze({ name: 'StatusCard', acceptsProps: true, purpose: 'Measured station state with nested readings' }),
  Object.freeze({ name: 'SensorList', acceptsProps: true, nestedInside: 'StatusCard', purpose: 'Nested sensor detail rows' }),
  Object.freeze({ name: 'Nav', acceptsProps: true, purpose: 'Linked page navigation' }),
  Object.freeze({ name: 'SupplyTable', acceptsProps: true, purpose: 'Inventory and rationing simulator' }),
  Object.freeze({ name: 'DaySlider', acceptsProps: true, purpose: 'Seven day Time Travel control' }),
  Object.freeze({ name: 'PowerGauge', acceptsProps: true, purpose: 'Microgrid reserve instrument' }),
  Object.freeze({ name: 'VerificationPanel', acceptsProps: true, purpose: 'Requirements and self-test evidence' })
]);

function childrenMarkup(children) {
  if (Array.isArray(children)) return children.join('');
  return String(children ?? '');
}

function toneClass(tone) {
  return ['steady', 'watch', 'critical'].includes(tone) ? tone : 'steady';
}

export function Nav({ activeRoute = 'overview' } = {}) {
  const links = ROUTES.map((route) => {
    const active = route.name === activeRoute || (route.name === 'log' && activeRoute === 'log-day');
    return `<a class="nav-link${active ? ' active' : ''}" href="${route.path}"${active ? ' aria-current="page"' : ''}>${escapeHtml(route.label)}</a>`;
  }).join('');
  return `<nav class="site-nav" aria-label="Station pages" data-component="Nav">${links}</nav>`;
}

export function DaySlider({ days, selectedIndex = 0 } = {}) {
  const selected = clampDayIndex(selectedIndex, { days });
  const day = days[selected];
  const ticks = days.map((entry, index) => {
    const active = index === selected ? ' active' : '';
    return `<span class="day-tick${active}" aria-hidden="true">${escapeHtml(formatDateShort(entry.date).replace(' ', '\u00a0'))}</span>`;
  }).join('');
  return `<div class="day-slider" data-component="DaySlider">
    <label class="day-slider-label" for="day-slider-input">Time Travel</label>
    <input id="day-slider-input" type="range" min="0" max="${days.length - 1}" step="1" value="${selected}" aria-valuemin="0" aria-valuemax="${days.length - 1}" aria-valuenow="${selected}" aria-valuetext="${escapeHtml(formatDateLong(day.date))}">
    <output class="day-slider-output" id="day-slider-output" for="day-slider-input">${escapeHtml(formatDateLong(day.date))}</output>
    <div class="day-ticks">${ticks}</div>
  </div>`;
}

export function SensorList({ sensors = [] } = {}) {
  const rows = sensors.map((sensor) => `<li>
    <span>${escapeHtml(sensor.label)}</span>
    <strong${sensor.tone ? ` class="${toneClass(sensor.tone)}"` : ''}>${escapeHtml(sensor.value)}</strong>
  </li>`).join('');
  return `<ul class="sensor-list" data-component="SensorList" data-nested-inside="StatusCard">${rows}</ul>`;
}

export function JudgeDemoPanel() {
  return `<section class="judge-hero" aria-labelledby="judge-proof-title" data-component="JudgeDemoPanel">
    <div class="judge-copy">
      <p class="problem-statement" id="judge-problem-statement">Isolated polar crews can miss the moment when cold, power and supplies become unsafe, so this console computes wind chill, microgrid reserve hours and supply endurance from deterministic telemetry.</p>
      <button class="button primary judge-demo-button" id="run-judge-demo" type="button" aria-describedby="judge-problem-statement">Run 30s Judge Demo</button>
    </div>
    <div class="judge-proof-card" id="judge-demo-proof" aria-live="polite">
      <h2 id="judge-proof-title">Live proof card</h2>
      <p class="judge-demo-status" data-demo-status>Ready to compute the final-day reserve transfer scenario.</p>
      <dl class="judge-metrics">
        <div><dt>Selected day</dt><dd data-demo-value="date">Pending</dd></div>
        <div><dt>Wind chill</dt><dd data-demo-value="wind-chill">Pending</dd></div>
        <div><dt>Reserve now</dt><dd data-demo-value="baseline">Pending</dd></div>
        <div><dt>With transfer</dt><dd data-demo-value="transfer">Pending</dd></div>
        <div><dt>Verdict</dt><dd data-demo-value="verdict">Awaiting engine run</dd></div>
      </dl>
    </div>
  </section>`;
}

export function StatusCard({ title, value, unit = '', tone = 'steady', detail = '', sensors = [] } = {}) {
  return `<article class="status-card ${toneClass(tone)}" data-component="StatusCard" data-accepts-props="true" data-nested-component="SensorList">
    <h3>${escapeHtml(title)}</h3>
    <p class="status-value"><span>${escapeHtml(value)}</span>${unit ? `<small>${escapeHtml(unit)}</small>` : ''}</p>
    ${detail ? `<p class="status-detail">${escapeHtml(detail)}</p>` : ''}
    ${SensorList({ sensors })}
  </article>`;
}

export function PowerGauge({ label, value, max = 180, unit = 'hours', tone = 'steady', detail = '' } = {}) {
  const ratio = Math.max(0, Math.min(1, value / max));
  const arcLength = Math.PI * 96;
  const angle = Math.PI * (1 - ratio);
  const needleX = 120 + Math.cos(angle) * 76;
  const needleY = 124 - Math.sin(angle) * 76;
  return `<figure class="power-gauge ${toneClass(tone)}" data-component="PowerGauge">
    <svg viewBox="0 0 240 150" role="img" aria-label="${escapeHtml(label)} ${formatNumber(value)} ${escapeHtml(unit)}">
      <path class="gauge-track" d="M 24 124 A 96 96 0 0 1 216 124" pathLength="${arcLength}"></path>
      <path class="gauge-fill" d="M 24 124 A 96 96 0 0 1 216 124" pathLength="${arcLength}" stroke-dasharray="${formatNumber(arcLength * ratio, 2)} ${arcLength}"></path>
      <line class="gauge-needle" x1="120" y1="124" x2="${formatNumber(needleX, 2)}" y2="${formatNumber(needleY, 2)}"></line>
      <circle class="gauge-hub" cx="120" cy="124" r="7"></circle>
      <text class="gauge-value" x="120" y="82" text-anchor="middle">${escapeHtml(formatNumber(value))}</text>
      <text class="gauge-unit" x="120" y="102" text-anchor="middle">${escapeHtml(unit)}</text>
    </svg>
    <figcaption>
      <strong>${escapeHtml(label)}</strong>
      ${detail ? `<span>${escapeHtml(detail)}</span>` : ''}
    </figcaption>
  </figure>`;
}

export function EnergyChart({ days, selectedIndex = 0 } = {}) {
  const selected = clampDayIndex(selectedIndex, { days });
  const max = Math.max(...days.flatMap((day) => [day.windGenerationKwh, day.consumptionKwh])) * 1.12;
  const width = 720;
  const height = 220;
  const bottom = 184;
  const top = 24;
  const groupWidth = width / days.length;
  const bars = days.map((day, index) => {
    const x = index * groupWidth + 20;
    const windHeight = (day.windGenerationKwh / max) * (bottom - top);
    const useHeight = (day.consumptionKwh / max) * (bottom - top);
    const active = index === selected ? ' active' : '';
    return `<g class="energy-day${active}">
      <rect class="wind-bar" x="${formatNumber(x, 2)}" y="${formatNumber(bottom - windHeight, 2)}" width="24" height="${formatNumber(windHeight, 2)}" rx="4"></rect>
      <rect class="use-bar" x="${formatNumber(x + 30, 2)}" y="${formatNumber(bottom - useHeight, 2)}" width="24" height="${formatNumber(useHeight, 2)}" rx="4"></rect>
      <text x="${formatNumber(x + 27, 2)}" y="208" text-anchor="middle">${escapeHtml(formatDateShort(day.date))}</text>
    </g>`;
  }).join('');
  return `<div class="energy-chart-wrap">
    <svg class="energy-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="Seven day wind generation and consumption chart">
      <line class="chart-baseline" x1="10" y1="${bottom}" x2="710" y2="${bottom}"></line>
      ${bars}
    </svg>
    <div class="chart-legend" role="group" aria-label="Chart legend">
      <span><i class="wind-swatch"></i>Wind generation</span>
      <span><i class="use-swatch"></i>Consumption</span>
    </div>
  </div>`;
}

export function Shell({ children, activeRoute = 'overview', data, selectedDayIndex = 0 } = {}) {
  const stationName = data?.meta?.stationName || 'Arctic Station Console';
  const location = data?.meta?.location || 'Arctic field station';
  const datasetLabel = data?.meta?.datasetLabel || 'Synthetic demonstration telemetry';
  return `<a class="skip-link" href="#main-content">Skip to station content</a>
  <div class="app-shell" data-component="Shell" data-accepts-children="true">
    <header class="shell-header">
      <div class="shell-topline">
        <h1>${escapeHtml(stationName)}</h1>
        ${Nav({ activeRoute })}
      </div>
      ${JudgeDemoPanel()}
      <div class="expedition-strip">
        ${DaySlider({ days: data.days, selectedIndex: selectedDayIndex })}
        <dl class="station-facts" aria-label="Station facts">
          <div><dt>Location</dt><dd>${escapeHtml(location)}</dd></div>
          <div><dt>Data</dt><dd>${escapeHtml(datasetLabel)}</dd></div>
          <div><dt>Crew</dt><dd>${escapeHtml(data.meta.crewCount)}</dd></div>
        </dl>
      </div>
    </header>
    <main id="main-content" tabindex="-1">
      <div id="page-content">${childrenMarkup(children)}</div>
    </main>
    <footer class="shell-footer">
      <span>Bundled first-party JSON endpoint fetched by the browser from ./data/station.json</span>
      <span>${escapeHtml(data.meta.datasetNote)}</span>
    </footer>
  </div>`;
}

function reserveSensors(day, meta) {
  return [
    { label: 'Diesel reserve', value: `${formatNumber(day.dieselReserveLitres)} L` },
    { label: 'Battery energy', value: `${formatNumber(batteryEnergyKwh(day.batterySocPct, meta))} kWh` },
    { label: 'Critical load', value: `${formatNumber(meta.criticalLoadKw)} kW` }
  ];
}

function weatherSensors(day) {
  return [
    { label: 'Air temperature', value: `${formatNumber(day.temperatureC)} deg C` },
    { label: 'Wind speed', value: `${formatNumber(day.windSpeedKph)} km/h` },
    { label: 'Visibility', value: `${formatNumber(day.visibilityKm)} km` }
  ];
}

function batterySensors(day) {
  return [
    { label: 'Wind generation', value: `${formatNumber(day.windGenerationKwh)} kWh` },
    { label: 'Consumption', value: `${formatNumber(day.consumptionKwh)} kWh` },
    { label: 'Wind coverage', value: `${formatNumber(windCoveragePct(day))} percent` }
  ];
}

function daylightSensors(day) {
  return [
    { label: 'Snowfall', value: `${formatNumber(day.snowfallCm)} cm` },
    { label: 'Log risk', value: day.log.risk, tone: day.log.risk === 'Severe' || day.log.risk === 'High' ? 'critical' : 'steady' },
    { label: 'Diesel burn', value: `${formatNumber(day.dieselBurnLitres)} L` }
  ];
}

export function VerificationPanel({ report } = {}) {
  const rows = report.checks.map((check) => `<li class="${check.pass ? 'pass' : 'fail'}" data-check-id="${escapeHtml(check.id)}">
    <span>${escapeHtml(check.label)}</span>
    <strong>${check.pass ? 'PASS' : 'FAIL'}</strong>
  </li>`).join('');
  return `<section class="verification-panel" aria-labelledby="verification-title" data-component="VerificationPanel">
    <div class="section-heading-row">
      <h2 id="verification-title">Requirements and Self-Test Verification</h2>
      <button class="button secondary" id="run-self-test" type="button">Run self-test</button>
    </div>
    <output class="verification-summary ${report.allPassed ? 'pass' : 'fail'}" id="self-test-output" data-passed="${report.passed}" data-total="${report.total}">${report.passed}/${report.total} checks passed. ${report.fetchedRecordCount} fetched JSON day records verified.</output>
    <ol class="verification-list">${rows}</ol>
  </section>`;
}

export function OverviewPage({ data, selectedDayIndex = 0, report } = {}) {
  const day = data.days[clampDayIndex(selectedDayIndex, data)];
  const summary = summarizeDay(day, data.meta);
  const reserve = reserveStatus(summary.reserveHours);
  const cold = coldStatus(summary.windChill);
  const daylight = daylightStatus(day.daylightHours);
  const logLink = hashForDay(day.date);
  return `<section class="overview-page" aria-labelledby="overview-title">
    <div class="page-title-row">
      <h2 id="overview-title">Overview</h2>
      <a class="text-link" href="${logLink}">Open ${escapeHtml(formatDateShort(day.date))} log</a>
    </div>
    <div class="overview-grid">
      <div class="status-grid">
        ${StatusCard({
          title: 'Wind chill',
          value: formatNumber(summary.windChill),
          unit: 'deg C',
          tone: cold.id,
          detail: cold.label,
          sensors: weatherSensors(day)
        })}
        ${StatusCard({
          title: 'Microgrid reserve',
          value: formatNumber(summary.reserveHours),
          unit: 'hours',
          tone: reserve.id,
          detail: reserve.label,
          sensors: reserveSensors(day, data.meta)
        })}
        ${StatusCard({
          title: 'Battery charge',
          value: formatNumber(day.batterySocPct),
          unit: 'percent',
          tone: day.batterySocPct < 85 ? 'watch' : 'steady',
          detail: `${formatNumber(netWindKwh(day))} kWh net wind`,
          sensors: batterySensors(day)
        })}
        ${StatusCard({
          title: 'Usable daylight',
          value: formatNumber(day.daylightHours),
          unit: 'hours',
          tone: daylight.id,
          detail: daylight.label,
          sensors: daylightSensors(day)
        })}
      </div>
      <div class="instrument-grid">
        ${PowerGauge({
          label: 'Reserve margin',
          value: summary.reserveHours,
          max: 180,
          unit: 'hours',
          tone: reserve.id,
          detail: `${reserve.label} at ${formatNumber(day.dieselReserveLitres)} litres diesel`
        })}
        <section class="panel energy-panel" aria-labelledby="energy-title">
          <h3 id="energy-title">Wind against consumption</h3>
          ${EnergyChart({ days: data.days, selectedIndex: selectedDayIndex })}
        </section>
      </div>
      <aside class="panel expedition-note" aria-labelledby="current-log-title">
        <h3 id="current-log-title">${escapeHtml(day.log.title)}</h3>
        <p>${escapeHtml(day.log.summary)}</p>
        <dl class="note-metrics">
          <div><dt>Power</dt><dd>${escapeHtml(day.log.powerNote)}</dd></div>
          <div><dt>Supplies</dt><dd>${escapeHtml(day.log.supplyNote)}</dd></div>
          <div><dt>Next plan</dt><dd>${escapeHtml(day.log.nextPlan)}</dd></div>
        </dl>
      </aside>
    </div>
    ${VerificationPanel({ report })}
  </section>`;
}

function reorderLabel(row) {
  return `${formatCompactNumber(row.plan.reorderUnits)} ${row.unit}`;
}

export function SupplyTable({ rows } = {}) {
  const body = rows.map((row) => `<tr data-item-id="${escapeHtml(row.id)}">
    <td data-label="Item">
      <strong>${escapeHtml(row.item)}</strong>
      <span class="table-note">${escapeHtml(row.note)}</span>
    </td>
    <td data-label="Stock"><strong>${formatCompactNumber(row.effectiveOnHand)}</strong><span>${escapeHtml(row.unit)}</span></td>
    <td data-label="Daily use"><strong>${formatNumber(row.adjustedDailyUse, 2)}</strong><span>${escapeHtml(row.unit)} per day</span></td>
    <td data-label="Days remaining"><strong>${formatNumber(row.daysRemaining)}</strong><span>days</span></td>
    <td data-label="Rationing and reorder">
      <div class="plan-controls" role="group" aria-label="Rationing and reorder controls for ${escapeHtml(row.item)}">
        <div class="control-cluster">
          <button type="button" class="plan-button" data-action="ration-dec" data-item-id="${escapeHtml(row.id)}" aria-label="Reduce ${escapeHtml(row.item)} rationing by five percent">-5%</button>
          <output id="ration-${escapeHtml(row.id)}" data-output="ration">${row.plan.rationPct}%</output>
          <button type="button" class="plan-button" data-action="ration-inc" data-item-id="${escapeHtml(row.id)}" aria-label="Increase ${escapeHtml(row.item)} rationing by five percent">+5%</button>
        </div>
        <div class="control-cluster">
          <button type="button" class="plan-button" data-action="reorder-dec" data-item-id="${escapeHtml(row.id)}" aria-label="Remove one reorder step for ${escapeHtml(row.item)}">-${formatCompactNumber(row.reorderStep)}</button>
          <output id="reorder-${escapeHtml(row.id)}" data-output="reorder">${escapeHtml(reorderLabel(row))}</output>
          <button type="button" class="plan-button" data-action="reorder-inc" data-item-id="${escapeHtml(row.id)}" aria-label="Add one reorder step for ${escapeHtml(row.item)}">+${formatCompactNumber(row.reorderStep)}</button>
        </div>
      </div>
    </td>
    <td data-label="Status"><span class="status-pill ${row.status.id}" data-status="${row.status.id}">${escapeHtml(row.status.label)}</span></td>
  </tr>`).join('');
  return `<div class="supply-table-wrap" data-component="SupplyTable">
    <table class="supply-table">
      <caption>Seven item Arctic supply inventory with deterministic reorder and rationing calculations</caption>
      <thead>
        <tr>
          <th scope="col">Item</th>
          <th scope="col">Stock</th>
          <th scope="col">Daily use</th>
          <th scope="col">Days remaining</th>
          <th scope="col">Rationing and reorder</th>
          <th scope="col">Status</th>
        </tr>
      </thead>
      <tbody>${body}</tbody>
    </table>
  </div>`;
}

export function SuppliesPage({ data, supplyPlans = {} } = {}) {
  const rows = buildSupplyRows(data, supplyPlans);
  const summary = summarizeSupplyRows(rows);
  return `<section class="supplies-page" aria-labelledby="supplies-title">
    <div class="page-title-row">
      <h2 id="supplies-title">Supplies</h2>
      <span class="page-count">${rows.length} inventory lines</span>
    </div>
    <div class="supply-summary" role="group" aria-label="Supply risk summary">
      <div><strong>${summary.critical}</strong><span>critical</span></div>
      <div><strong>${summary.watch}</strong><span>watch</span></div>
      <div><strong>${summary.steady}</strong><span>steady</span></div>
      <div><strong>${summary.emptyWithinSevenDays}</strong><span>empty within seven days</span></div>
    </div>
    ${SupplyTable({ rows })}
    <section class="panel simulator-note" aria-labelledby="simulator-title">
      <h3 id="simulator-title">Simulator method</h3>
      <p>Rationing changes daily consumption in five percent steps from fifty to one hundred ten percent. Reorder buttons add or remove one item-specific transfer unit. All changes are local planning values and no real order is sent.</p>
    </section>
  </section>`;
}

export function LogListPage({ data, selectedDayIndex = 0 } = {}) {
  const selectedDate = data.days[clampDayIndex(selectedDayIndex, data)].date;
  const cards = data.days.map((day) => {
    const summary = summarizeDay(day, data.meta);
    const active = day.date === selectedDate;
    return `<article class="log-card${active ? ' active' : ''}">
      <a href="${hashForDay(day.date)}" aria-label="Open log for ${escapeHtml(formatDateLong(day.date))}">
        <span class="log-date">${escapeHtml(formatDateShort(day.date))}</span>
        <strong>${escapeHtml(day.log.title)}</strong>
        <span>${escapeHtml(day.log.summary)}</span>
        <small>${formatNumber(summary.reserveHours)} reserve hours, ${formatNumber(summary.windChill)} deg C wind chill</small>
      </a>
    </article>`;
  }).join('');
  return `<section class="log-page" aria-labelledby="log-title">
    <div class="page-title-row">
      <h2 id="log-title">Station Log</h2>
      <span class="page-count">${data.days.length} expedition days</span>
    </div>
    <div class="log-grid">${cards}</div>
  </section>`;
}

export function LogDayPage({ data, date } = {}) {
  const day = data.days.find((entry) => entry.date === date);
  if (!day) return NotFoundPage({ path: `#/log/${date}` });
  const index = data.days.findIndex((entry) => entry.date === date);
  const previous = data.days[index - 1];
  const next = data.days[index + 1];
  const summary = summarizeDay(day, data.meta);
  const work = day.log.work.map((item) => `<li>${escapeHtml(item)}</li>`).join('');
  return `<section class="log-day-page" aria-labelledby="log-day-title" data-log-date="${escapeHtml(day.date)}">
    <div class="page-title-row">
      <h2 id="log-day-title">${escapeHtml(formatDateLong(day.date))}</h2>
      <a class="text-link" href="#/log">All log days</a>
    </div>
    <article class="panel log-detail">
      <h3>${escapeHtml(day.log.title)}</h3>
      <p class="log-summary">${escapeHtml(day.log.summary)}</p>
      <dl class="detail-metrics">
        <div><dt>Wind chill</dt><dd>${formatNumber(summary.windChill)} deg C</dd></div>
        <div><dt>Reserve</dt><dd>${formatNumber(summary.reserveHours)} hours</dd></div>
        <div><dt>Battery</dt><dd>${formatNumber(day.batterySocPct)} percent</dd></div>
        <div><dt>Daylight</dt><dd>${formatNumber(day.daylightHours)} hours</dd></div>
        <div><dt>Visibility</dt><dd>${formatNumber(day.visibilityKm)} km</dd></div>
        <div><dt>Risk</dt><dd>${escapeHtml(day.log.risk)}</dd></div>
      </dl>
      <h4>Work completed</h4>
      <ul class="work-list">${work}</ul>
      <dl class="note-metrics">
        <div><dt>Power</dt><dd>${escapeHtml(day.log.powerNote)}</dd></div>
        <div><dt>Supplies</dt><dd>${escapeHtml(day.log.supplyNote)}</dd></div>
        <div><dt>Next plan</dt><dd>${escapeHtml(day.log.nextPlan)}</dd></div>
      </dl>
    </article>
    <nav class="day-pager" aria-label="Adjacent expedition days">
      ${previous ? `<a class="button secondary" href="${hashForDay(previous.date)}">Previous day</a>` : '<span></span>'}
      ${next ? `<a class="button secondary" href="${hashForDay(next.date)}">Next day</a>` : '<span></span>'}
    </nav>
  </section>`;
}

export function NotFoundPage({ path = '' } = {}) {
  return `<section class="not-found-page" aria-labelledby="not-found-title">
    <h2 id="not-found-title">Route not found</h2>
    <p>The console does not have a station page at ${escapeHtml(path)}.</p>
    <a class="button primary" href="#/">Return to Overview</a>
  </section>`;
}

export function requirementReport(data, fetchedRecordCount = data.days.length) {
  return createRequirementReport(data, componentManifest, fetchedRecordCount);
}

export function renderPage({ route, data, selectedDayIndex = 0, supplyPlans = {}, report = requirementReport(data) } = {}) {
  if (route.name === 'supplies') return SuppliesPage({ data, supplyPlans });
  if (route.name === 'log') return LogListPage({ data, selectedDayIndex });
  if (route.name === 'log-day') return LogDayPage({ data, date: route.dayDate });
  if (route.name === 'not-found') return NotFoundPage({ path: route.href });
  return OverviewPage({ data, selectedDayIndex, report });
}
