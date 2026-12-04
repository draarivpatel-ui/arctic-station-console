export const DAY_COUNT = 7;
export const MIN_RATION_PCT = 50;
export const MAX_RATION_PCT = 110;
export const RATION_STEP_PCT = 5;
export const MAX_REORDER_STEPS = 12;

export const ROUTES = Object.freeze([
  Object.freeze({ name: 'overview', path: '#/', label: 'Overview' }),
  Object.freeze({ name: 'supplies', path: '#/supplies', label: 'Supplies' }),
  Object.freeze({ name: 'log', path: '#/log', label: 'Station Log' })
]);

const MONTHS = Object.freeze([
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
]);

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function roundTo(value, digits = 1) {
  const factor = 10 ** digits;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

export function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

export function normalizeHash(hash = '') {
  const raw = String(hash || '#/').trim();
  const withoutHash = raw.startsWith('#') ? raw.slice(1) : raw;
  const path = withoutHash.startsWith('/') ? withoutHash : `/${withoutHash}`;
  return path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path;
}

export function parseRoute(hash = '') {
  const path = normalizeHash(hash);
  if (path === '/') return { name: 'overview', path, href: '#/', label: 'Overview' };
  if (path === '/supplies') return { name: 'supplies', path, href: '#/supplies', label: 'Supplies' };
  if (path === '/log') return { name: 'log', path, href: '#/log', label: 'Station Log' };
  const dayMatch = path.match(/^\/log\/(\d{4}-\d{2}-\d{2})$/);
  if (dayMatch) {
    return { name: 'log-day', path, href: `#${path}`, label: 'Station Log Day', dayDate: dayMatch[1] };
  }
  return { name: 'not-found', path, href: `#${path}`, label: 'Not found' };
}

export function hashForDay(date) {
  return `#/log/${date}`;
}

export function dayIndexForDate(data, date) {
  return data.days.findIndex((day) => day.date === date);
}

export function dayForDate(data, date) {
  return data.days.find((day) => day.date === date) || null;
}

export function clampDayIndex(index, data) {
  return clamp(Math.round(Number(index) || 0), 0, data.days.length - 1);
}

export function dateForIndex(data, index) {
  return data.days[clampDayIndex(index, data)]?.date || '';
}

export function dayForIndex(data, index) {
  return data.days[clampDayIndex(index, data)] || null;
}

export function parseIsoDate(date) {
  const match = String(date).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utc = Date.UTC(year, month - 1, day);
  const check = new Date(utc);
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return null;
  return { year, month, day, utc };
}

export function formatDateShort(date) {
  const parsed = parseIsoDate(date);
  if (!parsed) return String(date);
  return `${MONTHS[parsed.month - 1].slice(0, 3)} ${parsed.day}`;
}

export function formatDateLong(date) {
  const parsed = parseIsoDate(date);
  if (!parsed) return String(date);
  return `${parsed.day} ${MONTHS[parsed.month - 1]} ${parsed.year}`;
}

export function addDays(date, count) {
  const parsed = parseIsoDate(date);
  if (!parsed) return '';
  const next = new Date(parsed.utc + count * 86400000);
  const year = next.getUTCFullYear();
  const month = String(next.getUTCMonth() + 1).padStart(2, '0');
  const day = String(next.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function windChillC(temperatureC, windSpeedKph) {
  const factor = windSpeedKph ** 0.16;
  return roundTo(13.12 + 0.6215 * temperatureC - 11.37 * factor + 0.3965 * temperatureC * factor, 1);
}

export function dieselEnergyKwh(litres, meta) {
  return litres * meta.dieselEnergyKwhPerLitre * meta.generatorEfficiency;
}

export function batteryEnergyKwh(socPct, meta) {
  return clamp(socPct, 0, 100) / 100 * meta.batteryCapacityKwh;
}

export function microgridReserveHours(day, meta) {
  return roundTo((dieselEnergyKwh(day.dieselReserveLitres, meta) + batteryEnergyKwh(day.batterySocPct, meta)) / meta.criticalLoadKw, 1);
}

export function netWindKwh(day) {
  return roundTo(day.windGenerationKwh - day.consumptionKwh, 1);
}

export function windCoveragePct(day) {
  return roundTo(day.windGenerationKwh / day.consumptionKwh * 100, 1);
}

export function reserveStatus(hours) {
  if (hours < 100) return { id: 'critical', label: 'Critical' };
  if (hours < 130) return { id: 'watch', label: 'Watch' };
  return { id: 'steady', label: 'Steady' };
}

export function coldStatus(windChill) {
  if (windChill <= -45) return { id: 'critical', label: 'Severe' };
  if (windChill <= -38) return { id: 'watch', label: 'Harsh' };
  return { id: 'steady', label: 'Managed' };
}

export function daylightStatus(hours) {
  if (hours <= 0.1) return { id: 'watch', label: 'Polar night' };
  if (hours < 1) return { id: 'steady', label: 'Twilight' };
  return { id: 'steady', label: 'Returning light' };
}

export function summarizeDay(day, meta) {
  const reserveHours = microgridReserveHours(day, meta);
  return {
    date: day.date,
    windChill: windChillC(day.temperatureC, day.windSpeedKph),
    netWindKwh: netWindKwh(day),
    windCoveragePct: windCoveragePct(day),
    reserveHours,
    reserve: reserveStatus(reserveHours),
    cold: coldStatus(windChillC(day.temperatureC, day.windSpeedKph)),
    daylight: daylightStatus(day.daylightHours)
  };
}

export function sanitizeRationPct(value) {
  const numeric = Number.isFinite(Number(value)) ? Number(value) : 100;
  return clamp(Math.round(numeric / RATION_STEP_PCT) * RATION_STEP_PCT, MIN_RATION_PCT, MAX_RATION_PCT);
}

export function sanitizeReorderUnits(value, item) {
  const numeric = Number.isFinite(Number(value)) ? Number(value) : 0;
  const step = item.reorderStep || 1;
  const units = Math.round(numeric / step) * step;
  return roundTo(clamp(units, 0, step * MAX_REORDER_STEPS), 2);
}

export function normalizeSupplyPlans(data, plans = {}) {
  const normalized = {};
  for (const item of data.supplies) {
    const raw = plans[item.id] || {};
    normalized[item.id] = {
      rationPct: sanitizeRationPct(raw.rationPct ?? 100),
      reorderUnits: sanitizeReorderUnits(raw.reorderUnits ?? 0, item)
    };
  }
  return normalized;
}

export function adjustedDailyUse(item, rationPct = 100) {
  return roundTo(item.dailyUse * sanitizeRationPct(rationPct) / 100, 2);
}

export function effectiveOnHand(item, reorderUnits = 0) {
  return roundTo(item.onHand + sanitizeReorderUnits(reorderUnits, item), 2);
}

export function supplyDaysRemaining(item, plan = {}) {
  const use = adjustedDailyUse(item, plan.rationPct ?? 100);
  if (use <= 0) return Infinity;
  return roundTo(effectiveOnHand(item, plan.reorderUnits ?? 0) / use, 1);
}

export function supplyStatusForDays(days, item) {
  if (days < item.criticalDays) return { id: 'critical', label: 'Critical' };
  if (days < item.watchDays) return { id: 'watch', label: 'Watch' };
  return { id: 'steady', label: 'Steady' };
}

export function buildSupplyRow(item, plan = {}) {
  const normalizedPlan = {
    rationPct: sanitizeRationPct(plan.rationPct ?? 100),
    reorderUnits: sanitizeReorderUnits(plan.reorderUnits ?? 0, item)
  };
  const adjustedUse = adjustedDailyUse(item, normalizedPlan.rationPct);
  const stock = effectiveOnHand(item, normalizedPlan.reorderUnits);
  const days = supplyDaysRemaining(item, normalizedPlan);
  const status = supplyStatusForDays(days, item);
  const sevenDayUse = roundTo(adjustedUse * DAY_COUNT, 2);
  const afterSevenDays = roundTo(stock - sevenDayUse, 2);
  return {
    ...item,
    plan: normalizedPlan,
    adjustedDailyUse: adjustedUse,
    effectiveOnHand: stock,
    daysRemaining: days,
    status,
    sevenDayUse,
    afterSevenDays
  };
}

export function buildSupplyRows(data, plans = {}) {
  const normalized = normalizeSupplyPlans(data, plans);
  return data.supplies.map((item) => buildSupplyRow(item, normalized[item.id]));
}

export function updateSupplyPlan(data, plans, itemId, change = {}) {
  const normalized = normalizeSupplyPlans(data, plans);
  const item = data.supplies.find((entry) => entry.id === itemId);
  if (!item) return normalized;
  const current = normalized[itemId];
  if (change.rationSteps) {
    current.rationPct = sanitizeRationPct(current.rationPct + change.rationSteps * RATION_STEP_PCT);
  }
  if (change.reorderSteps) {
    current.reorderUnits = sanitizeReorderUnits(current.reorderUnits + change.reorderSteps * item.reorderStep, item);
  }
  if (Object.prototype.hasOwnProperty.call(change, 'rationPct')) {
    current.rationPct = sanitizeRationPct(change.rationPct);
  }
  if (Object.prototype.hasOwnProperty.call(change, 'reorderUnits')) {
    current.reorderUnits = sanitizeReorderUnits(change.reorderUnits, item);
  }
  return normalized;
}

export function summarizeSupplyRows(rows) {
  return rows.reduce((summary, row) => {
    summary[row.status.id] += 1;
    if (row.afterSevenDays < 0) summary.emptyWithinSevenDays += 1;
    summary.totalReorderUnits += row.plan.reorderUnits;
    return summary;
  }, { critical: 0, watch: 0, steady: 0, emptyWithinSevenDays: 0, totalReorderUnits: 0 });
}

export function buildReserveTransferScenario(data, plans = {}, itemId = 'generator-diesel') {
  const item = data.supplies.find((entry) => entry.id === itemId);
  const dayIndex = data.days.length - 1;
  const day = dayForIndex(data, dayIndex);
  if (!item || !day) return null;
  const reorderUnits = sanitizeReorderUnits(item.reorderStep, item);
  const nextPlans = updateSupplyPlan(data, plans, itemId, { reorderUnits });
  const baselineReserveHours = microgridReserveHours(day, data.meta);
  const transferDay = {
    ...day,
    dieselReserveLitres: roundTo(day.dieselReserveLitres + reorderUnits, 2)
  };
  const transferReserveHours = microgridReserveHours(transferDay, data.meta);
  const supplyRow = buildSupplyRows(data, nextPlans).find((row) => row.id === itemId);
  const windChill = windChillC(day.temperatureC, day.windSpeedKph);
  return {
    itemId,
    dayIndex,
    date: day.date,
    reorderUnits,
    windChill,
    windChillStatus: coldStatus(windChill),
    batterySocPct: day.batterySocPct,
    baselineReserveHours,
    baselineReserveStatus: reserveStatus(baselineReserveHours),
    transferReserveHours,
    transferReserveStatus: reserveStatus(transferReserveHours),
    supplyStock: supplyRow?.effectiveOnHand ?? 0,
    supplyDaysRemaining: supplyRow?.daysRemaining ?? 0,
    supplyUnit: item.unit,
    nextPlans
  };
}

export function validateStationData(data) {
  const errors = [];
  if (!data || typeof data !== 'object') return ['data must be an object'];
  if (!data.meta || typeof data.meta !== 'object') errors.push('meta missing');
  if (!Array.isArray(data.days)) errors.push('days must be an array');
  if (!Array.isArray(data.supplies)) errors.push('supplies must be an array');
  if (errors.length) return errors;
  if (data.days.length !== DAY_COUNT) errors.push(`expected ${DAY_COUNT} days`);
  const seenDates = new Set();
  data.days.forEach((day, index) => {
    if (!parseIsoDate(day.date)) errors.push(`day ${index} has invalid date`);
    if (seenDates.has(day.date)) errors.push(`duplicate date ${day.date}`);
    seenDates.add(day.date);
    if (index > 0 && addDays(data.days[index - 1].date, 1) !== day.date) errors.push(`date sequence breaks at ${day.date}`);
    for (const field of [
      'daylightHours', 'temperatureC', 'windSpeedKph', 'windChillC', 'snowfallCm', 'visibilityKm',
      'dieselReserveLitres', 'dieselBurnLitres', 'windGenerationKwh', 'consumptionKwh',
      'batterySocPct', 'microgridReserveHours'
    ]) {
      if (!isFiniteNumber(day[field])) errors.push(`${day.date} missing finite ${field}`);
    }
    if (roundTo(windChillC(day.temperatureC, day.windSpeedKph), 1) !== roundTo(day.windChillC, 1)) {
      errors.push(`${day.date} wind chill is not deterministic`);
    }
    if (roundTo(microgridReserveHours(day, data.meta), 1) !== roundTo(day.microgridReserveHours, 1)) {
      errors.push(`${day.date} reserve hours are not deterministic`);
    }
    if (!day.log || typeof day.log !== 'object') errors.push(`${day.date} log missing`);
  });
  const seenSupplies = new Set();
  for (const item of data.supplies) {
    if (!item.id || seenSupplies.has(item.id)) errors.push(`invalid or duplicate supply id ${item.id}`);
    seenSupplies.add(item.id);
    for (const field of ['onHand', 'dailyUse', 'reorderStep', 'criticalDays', 'watchDays']) {
      if (!isFiniteNumber(item[field])) errors.push(`${item.id} missing finite ${field}`);
    }
    if (item.dailyUse <= 0) errors.push(`${item.id} dailyUse must be positive`);
    if (item.criticalDays >= item.watchDays) errors.push(`${item.id} thresholds inverted`);
  }
  return errors;
}

export function createRequirementReport(data, componentManifest, fetchedRecordCount = data.days.length) {
  const names = new Set(componentManifest.map((component) => component.name));
  const nestedDates = data.days.map((day) => day.date);
  const requiredRoutes = ['#/', '#/supplies', '#/log'];
  const checks = [
    {
      id: 'three-pages',
      label: 'Overview, Supplies and Station Log routes are linked',
      pass: requiredRoutes.every((route) => parseRoute(route).name !== 'not-found')
    },
    {
      id: 'nested-route',
      label: 'Every expedition day has a nested log route',
      pass: nestedDates.length === DAY_COUNT && nestedDates.every((date) => parseRoute(hashForDay(date)).dayDate === date)
    },
    {
      id: 'five-components',
      label: 'At least five reusable components are registered',
      pass: componentManifest.length >= 5 && ['Shell', 'StatusCard', 'SensorList', 'Nav', 'SupplyTable'].every((name) => names.has(name))
    },
    {
      id: 'children-prop',
      label: 'Shell accepts children',
      pass: componentManifest.some((component) => component.name === 'Shell' && component.acceptsChildren === true)
    },
    {
      id: 'props-prop',
      label: 'StatusCard accepts props',
      pass: componentManifest.some((component) => component.name === 'StatusCard' && component.acceptsProps === true)
    },
    {
      id: 'nested-component',
      label: 'SensorList is nested inside StatusCard',
      pass: componentManifest.some((component) => component.name === 'SensorList' && component.nestedInside === 'StatusCard')
    },
    {
      id: 'json-records',
      label: 'First-party JSON returned seven day records',
      pass: fetchedRecordCount === DAY_COUNT && data.days.length === DAY_COUNT
    },
    {
      id: 'supply-records',
      label: 'Supply inventory is available for the simulator',
      pass: data.supplies.length >= 6
    },
    {
      id: 'deterministic-data',
      label: 'Stored telemetry matches deterministic calculations',
      pass: validateStationData(data).length === 0
    },
    {
      id: 'time-travel-range',
      label: 'Time Travel slider covers all seven days',
      pass: clampDayIndex(0, data) === 0 && clampDayIndex(DAY_COUNT - 1, data) === DAY_COUNT - 1 && dateForIndex(data, DAY_COUNT - 1) === nestedDates[DAY_COUNT - 1]
    }
  ];
  const passed = checks.filter((check) => check.pass).length;
  return {
    checks,
    passed,
    total: checks.length,
    allPassed: passed === checks.length,
    fetchedRecordCount
  };
}
