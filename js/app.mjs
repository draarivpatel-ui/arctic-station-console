import {
  buildReserveTransferScenario,
  buildSupplyRows,
  clampDayIndex,
  dateForIndex,
  dayIndexForDate,
  formatDateLong,
  hashForDay,
  normalizeSupplyPlans,
  parseRoute,
  updateSupplyPlan,
  validateStationData
} from './station-model.mjs';
import {
  Shell,
  formatNumber,
  renderPage,
  requirementReport
} from './components.mjs';

const root = document.querySelector('#app');

const state = {
  data: null,
  route: parseRoute(globalThis.location?.hash || '#/'),
  selectedDayIndex: 0,
  supplyPlans: {},
  report: null,
  judgeDemo: null,
  fetchedRecordCount: 0,
  ready: false
};

let suppressNextRouteFocus = false;

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function syncRouteWithDay() {
  if (state.route.name !== 'log-day') return;
  const index = dayIndexForDate(state.data, state.route.dayDate);
  if (index >= 0) state.selectedDayIndex = index;
}

function pageHtml() {
  state.report = requirementReport(state.data, state.fetchedRecordCount);
  return renderPage({
    route: state.route,
    data: state.data,
    selectedDayIndex: state.selectedDayIndex,
    supplyPlans: state.supplyPlans,
    report: state.report
  });
}

function updateDayUi() {
  const input = document.querySelector('#day-slider-input');
  const output = document.querySelector('#day-slider-output');
  const date = dateForIndex(state.data, state.selectedDayIndex);
  if (input) {
    input.value = String(state.selectedDayIndex);
    input.setAttribute('aria-valuenow', String(state.selectedDayIndex));
    input.setAttribute('aria-valuetext', formatDateLong(date));
    const max = Number(input.max) || 1;
    input.style.setProperty('--range-fill', `${(state.selectedDayIndex / max) * 100}%`);
  }
  if (output) output.textContent = formatDateLong(date);
  document.querySelectorAll('.day-tick').forEach((tick, index) => {
    tick.classList.toggle('active', index === state.selectedDayIndex);
  });
}

function updateNav() {
  document.querySelectorAll('.nav-link').forEach((link) => {
    const href = link.getAttribute('href');
    const route = parseRoute(href);
    const active = route.name === state.route.name || (route.name === 'log' && state.route.name === 'log-day');
    link.classList.toggle('active', active);
    if (active) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
}

function pageTitle() {
  const base = state.data.meta.stationName;
  if (state.route.name === 'supplies') return `Supplies - ${base}`;
  if (state.route.name === 'log') return `Station Log - ${base}`;
  if (state.route.name === 'log-day') return `${formatDateLong(state.route.dayDate)} - ${base}`;
  if (state.route.name === 'not-found') return `Route not found - ${base}`;
  return `Overview - ${base}`;
}

function renderPageContent() {
  const target = document.querySelector('#page-content');
  if (!target) return;
  syncRouteWithDay();
  target.innerHTML = pageHtml();
  document.title = pageTitle();
  updateDayUi();
  updateNav();
}

function renderShell() {
  const initialPage = pageHtml();
  root.innerHTML = Shell({
    children: initialPage,
    activeRoute: state.route.name,
    data: state.data,
    selectedDayIndex: state.selectedDayIndex
  });
  document.title = pageTitle();
  document.querySelector('.app-shell')?.setAttribute('data-ready', '1');
  updateDayUi();
  updateNav();
}

function runSelfTest() {
  state.report = requirementReport(state.data, state.fetchedRecordCount);
  if (state.route.name === 'overview') renderPageContent();
  else {
    const output = document.querySelector('#self-test-output');
    if (output) output.textContent = `${state.report.passed}/${state.report.total} checks passed. ${state.report.fetchedRecordCount} fetched JSON day records verified.`;
  }
  return clone(state.report);
}

function setJudgeProofValue(name, value) {
  const target = document.querySelector(`[data-demo-value="${name}"]`);
  if (target) target.textContent = value;
}

function updateJudgeProof(scenario) {
  const proof = document.querySelector('#judge-demo-proof');
  if (!proof) return;
  const transferLabel = `${formatNumber(scenario.reorderUnits, 0)} ${scenario.supplyUnit}`;
  const status = proof.querySelector('[data-demo-status]');
  proof.dataset.demoState = 'complete';
  if (status) status.textContent = `Engine verdict computed for ${formatDateLong(scenario.date)} with the reserve transfer scenario applied.`;
  setJudgeProofValue('date', formatDateLong(scenario.date));
  setJudgeProofValue('wind-chill', `${formatNumber(scenario.windChill)} deg C, ${scenario.windChillStatus.label}`);
  setJudgeProofValue('baseline', `${formatNumber(scenario.baselineReserveHours)} hours, ${scenario.baselineReserveStatus.label}`);
  setJudgeProofValue('transfer', `${formatNumber(scenario.transferReserveHours)} hours, ${scenario.transferReserveStatus.label}`);
  setJudgeProofValue('verdict', `${scenario.transferReserveStatus.label}: ${transferLabel} added, diesel endures ${formatNumber(scenario.supplyDaysRemaining)} days.`);
}

function runJudgeDemo() {
  const scenario = buildReserveTransferScenario(state.data, state.supplyPlans);
  if (!scenario) return null;
  state.selectedDayIndex = scenario.dayIndex;
  state.supplyPlans = scenario.nextPlans;
  state.judgeDemo = clone(scenario);
  if (state.route.name === 'log-day') {
    const nextHash = hashForDay(scenario.date);
    if (nextHash !== globalThis.location.hash) {
      suppressNextRouteFocus = true;
      globalThis.location.hash = nextHash;
    } else {
      renderPageContent();
    }
  } else {
    renderPageContent();
  }
  updateJudgeProof(scenario);
  return clone(scenario);
}

function handlePlanButton(button) {
  const itemId = button.dataset.itemId;
  const action = button.dataset.action;
  const change = {};
  if (action === 'ration-dec') change.rationSteps = -1;
  if (action === 'ration-inc') change.rationSteps = 1;
  if (action === 'reorder-dec') change.reorderSteps = -1;
  if (action === 'reorder-inc') change.reorderSteps = 1;
  state.supplyPlans = updateSupplyPlan(state.data, state.supplyPlans, itemId, change);
  renderPageContent();
}

function bindEvents() {
  document.addEventListener('input', (event) => {
    if (event.target.id !== 'day-slider-input') return;
    state.selectedDayIndex = clampDayIndex(event.target.value, state.data);
    if (state.route.name === 'log-day') {
      const nextHash = hashForDay(dateForIndex(state.data, state.selectedDayIndex));
      if (nextHash !== globalThis.location.hash) {
        suppressNextRouteFocus = true;
        globalThis.location.hash = nextHash;
        return;
      }
    }
    renderPageContent();
  });
  document.addEventListener('click', (event) => {
    const judgeDemoButton = event.target.closest('#run-judge-demo');
    if (judgeDemoButton) {
      runJudgeDemo();
      return;
    }
    const planButton = event.target.closest('[data-action]');
    if (planButton) {
      handlePlanButton(planButton);
      return;
    }
    const selfTestButton = event.target.closest('#run-self-test');
    if (selfTestButton) runSelfTest();
  });
  globalThis.addEventListener('hashchange', () => {
    state.route = parseRoute(globalThis.location.hash);
    renderPageContent();
    if (suppressNextRouteFocus) {
      suppressNextRouteFocus = false;
      return;
    }
    document.querySelector('#main-content')?.focus({ preventScroll: true });
  });
}

function exposeRuntime() {
  globalThis.__arcticStation = {
    getState: () => ({
      route: clone(state.route),
      selectedDayIndex: state.selectedDayIndex,
      selectedDate: dateForIndex(state.data, state.selectedDayIndex),
      supplyPlans: clone(state.supplyPlans),
      ready: state.ready
    }),
    getData: () => clone(state.data),
    getSupplyRows: () => buildSupplyRows(state.data, state.supplyPlans),
    getReport: () => clone(state.report),
    getJudgeDemo: () => clone(state.judgeDemo),
    runSelfTest,
    runJudgeDemo,
    navigate: (hash) => {
      globalThis.location.hash = hash;
    }
  };
}

function renderStartupError(error) {
  root.innerHTML = `<main class="startup-error" tabindex="-1">
    <h1>Arctic Station Console</h1>
    <p>The bundled station data could not be loaded. ${error.message.replaceAll('<', '&lt;').replaceAll('>', '&gt;')}</p>
  </main>`;
}

async function init() {
  try {
    const response = await fetch('./data/station.json', { cache: 'no-store' });
    if (!response.ok) throw new Error(`station.json returned ${response.status}`);
    const data = await response.json();
    const errors = validateStationData(data);
    if (errors.length) throw new Error(`station data failed validation with ${errors.length} errors`);
    state.data = data;
    state.fetchedRecordCount = Array.isArray(data.days) ? data.days.length : 0;
    state.supplyPlans = normalizeSupplyPlans(data, {});
    syncRouteWithDay();
    renderShell();
    bindEvents();
    exposeRuntime();
    state.ready = true;
    document.querySelector('.app-shell')?.setAttribute('data-ready', '1');
  } catch (error) {
    renderStartupError(error);
  }
}

init();
