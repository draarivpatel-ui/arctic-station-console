import http from 'node:http';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { fileURLToPath } from 'node:url';
import { ensureBrowser } from './ensure-browser.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const docsDir = path.join(root, 'docs');
let chromeProfile = null;
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml'
};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      server.close(() => resolve(port));
    });
  });
}

async function randomSafePort() {
  for (;;) {
    const port = await freePort();
    if (port !== 9333 && port !== 9335) return port;
  }
}

function serve(dir) {
  const server = http.createServer((request, response) => {
    try {
      const url = decodeURIComponent(new URL(request.url, 'http://127.0.0.1').pathname);
      const relative = url === '/' ? 'index.html' : url.slice(1);
      const rootPath = path.resolve(dir);
      const file = path.resolve(rootPath, relative);
      const insideRoot = path.relative(rootPath, file);
      if (insideRoot === '..' || insideRoot.startsWith(`..${path.sep}`) || path.isAbsolute(insideRoot) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
        response.writeHead(404).end('not found');
        return;
      }
      response.writeHead(200, { 'content-type': mime[path.extname(file).toLowerCase()] || 'application/octet-stream' });
      fs.createReadStream(file).pipe(response);
    } catch (error) {
      response.writeHead(500).end(String(error));
    }
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

class CDP {
  constructor(url) {
    this.url = url;
    this.nextId = 0;
    this.pending = new Map();
    this.handlers = new Map();
  }
  connect() {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(this.url);
      this.ws.onopen = resolve;
      this.ws.onerror = () => reject(new Error('CDP WebSocket failed'));
      this.ws.onmessage = (event) => {
        const message = JSON.parse(event.data);
        if (message.id !== undefined) {
          const pending = this.pending.get(message.id);
          if (!pending) return;
          this.pending.delete(message.id);
          if (message.error) pending.reject(new Error(JSON.stringify(message.error)));
          else pending.resolve(message.result);
        } else {
          for (const handler of this.handlers.get(message.method) || []) handler(message.params);
        }
      };
    });
  }
  on(method, handler) {
    if (!this.handlers.has(method)) this.handlers.set(method, []);
    this.handlers.get(method).push(handler);
  }
  send(method, params = {}) {
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async evaluate(expression, awaitPromise = false) {
    const result = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise });
    if (result.exceptionDetails) {
      const detail = result.exceptionDetails;
      throw new Error(`evaluation failed: ${detail.text} ${detail.exception?.description || ''}`.slice(0, 700));
    }
    return result.result.value;
  }
}

async function main() {
  chromeProfile = fs.mkdtempSync(path.join(os.tmpdir(), 'arctic-station-console-chrome-'));
  fs.mkdirSync(docsDir, { recursive: true });
  const server = await serve(root);
  const httpPort = server.address().port;
  const cdpPort = await randomSafePort();
  const report = {
    httpPort,
    cdpPort,
    chromeProfile,
    profileDeleted: false,
    viewports: {},
    consoleErrors: [],
    pageExceptions: [],
    externalRequests: [],
    failedRequests: [],
    badResponses: []
  };
  let chrome = null;
  let cdp = null;
  let browserSetup = null;
  let failureCount = null;
  try {
    browserSetup = await ensureBrowser();
    report.browser = {
      executable: browserSetup.executable,
      downloaded: browserSetup.downloaded
    };
    const browserEnv = { ...process.env };
    if (browserSetup.libraryPath) {
      browserEnv.LD_LIBRARY_PATH = process.env.LD_LIBRARY_PATH ? `${browserSetup.libraryPath}:${process.env.LD_LIBRARY_PATH}` : browserSetup.libraryPath;
    }
    chrome = spawn(browserSetup.executable, [
      '--headless', '--mute-audio', '--no-first-run', '--no-default-browser-check',
      ...(process.platform === 'linux' ? ['--no-sandbox', '--disable-dev-shm-usage'] : []),
      `--user-data-dir=${chromeProfile}`, `--remote-debugging-port=${cdpPort}`,
      '--disable-component-update', '--disable-sync', '--disable-background-networking',
      '--disable-default-apps', '--metrics-recording-only', '--disable-blink-features=AutomationControlled', 'about:blank'
    ], { stdio: ['ignore', 'ignore', 'ignore'], env: browserEnv });
    chrome.on('error', () => {});

    let pageTarget = null;
    for (let attempt = 0; attempt < 100 && !pageTarget; attempt += 1) {
      try {
        const targets = await fetch(`http://127.0.0.1:${cdpPort}/json/list`).then((response) => response.json());
        pageTarget = targets.find((target) => target.type === 'page');
      } catch {
        await sleep(180);
      }
    }
    if (!pageTarget) throw new Error('Chrome DevTools endpoint did not start');
    cdp = new CDP(pageTarget.webSocketDebuggerUrl);
    await cdp.connect();

    cdp.on('Runtime.consoleAPICalled', (params) => {
      if (params.type === 'error') report.consoleErrors.push(params.args.map((arg) => arg.value ?? arg.description ?? '').join(' '));
    });
    cdp.on('Runtime.exceptionThrown', (params) => {
      report.pageExceptions.push(params.exceptionDetails.exception?.description || params.exceptionDetails.text);
    });
    cdp.on('Network.requestWillBeSent', (params) => {
      const url = params.request.url;
      if (!url.startsWith(`http://127.0.0.1:${httpPort}/`) && !url.startsWith('data:') && !url.startsWith('blob:')) {
        report.externalRequests.push(url);
      }
    });
    cdp.on('Network.loadingFailed', (params) => {
      if (!params.canceled) report.failedRequests.push(`${params.errorText}: ${params.requestId}`);
    });
    cdp.on('Network.responseReceived', (params) => {
      if (params.response.status >= 400) report.badResponses.push(`${params.response.status}: ${params.response.url}`);
    });

    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Network.enable');
    await cdp.send('Log.enable');

    const evaluate = (expression, awaitPromise = false) => cdp.evaluate(expression, awaitPromise);
    let innerWidthSafe = 0;
    let innerHeightSafe = 0;
    const clickPoint = async (x, y) => {
      await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
      await sleep(100);
    };
    const clickSelector = async (selector) => {
      const found = await evaluate(`(() => {
        const el = document.querySelector(${JSON.stringify(selector)});
        if (!el) return false;
        el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
        return true;
      })()`);
      if (!found) return { ok: false, reason: `missing ${selector}` };
      await sleep(170);
      const rect = await evaluate(`(() => {
        const el = document.querySelector(${JSON.stringify(selector)});
        const box = el.getBoundingClientRect();
        return { x: box.left + box.width / 2, y: box.top + box.height / 2, width: box.width, height: box.height };
      })()`);
      if (!rect || rect.x < 0 || rect.y < 0 || rect.x > innerWidthSafe || rect.y > innerHeightSafe) {
        return { ok: false, reason: 'outside viewport', rect };
      }
      await clickPoint(rect.x, rect.y);
      return { ok: true, rect };
    };
    const keyPress = async (key, code, windowsVirtualKeyCode) => {
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode });
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode });
      await sleep(130);
    };
    const waitFor = async (expression, timeout = 7000) => {
      const started = Date.now();
      while (Date.now() - started < timeout) {
        if (await evaluate(expression).catch(() => false)) return true;
        await sleep(130);
      }
      return false;
    };
    const overflowReport = () => evaluate(`(() => {
      const clipped = (el) => {
        for (let node = el; node && node !== document.body; node = node.parentElement) {
          const overflow = getComputedStyle(node).overflowX;
          if (overflow === 'auto' || overflow === 'scroll' || overflow === 'hidden' || overflow === 'clip') return true;
        }
        return false;
      };
      const offenders = [];
      for (const el of document.querySelectorAll('body *')) {
        const box = el.getBoundingClientRect();
        if (box.width && box.right > innerWidth + 0.5 && !clipped(el)) {
          offenders.push(el.tagName + '.' + String(el.className).split(' ')[0] + ':' + Math.round(box.right));
        }
      }
      return { scrollWidth: document.documentElement.scrollWidth, innerWidth, offenders: offenders.slice(0, 12) };
    })()`);

    for (const viewport of [
      { tag: '1440x900', width: 1440, height: 900, mobile: false, scale: 1, shot: 'arctic-console-desktop.png' },
      { tag: '390x844', width: 390, height: 844, mobile: true, scale: 3, shot: 'arctic-console-mobile.png' }
    ]) {
      innerWidthSafe = viewport.width;
      innerHeightSafe = viewport.height;
      const view = report.viewports[viewport.tag] = { interactions: {}, failures: [] };
      const fail = (name, detail) => view.failures.push({ name, detail: String(detail).slice(0, 700) });
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width: viewport.width,
        height: viewport.height,
        deviceScaleFactor: viewport.scale,
        mobile: viewport.mobile
      });
      const loaded = new Promise((resolve) => cdp.on('Page.loadEventFired', resolve));
      await cdp.send('Page.navigate', { url: `http://127.0.0.1:${httpPort}/index.html?viewport=${viewport.tag}#/` });
      await Promise.race([loaded, sleep(10000)]);
      view.ready = await waitFor(`document.querySelector('.app-shell')?.dataset.ready === '1' && window.__arcticStation?.getState().ready === true`, 12000);
      await sleep(300);
      if (!view.ready) fail('ready', 'console did not report ready');

      const initial = await evaluate(`({
        title: document.title,
        recordText: document.querySelector('#self-test-output')?.textContent || '',
        statusCards: document.querySelectorAll('[data-component="StatusCard"]').length,
        nestedSensorLists: document.querySelectorAll('[data-component="StatusCard"] [data-component="SensorList"]').length,
        shellChildren: document.querySelector('[data-component="Shell"]')?.dataset.acceptsChildren,
        fetchedDays: window.__arcticStation?.getData().days.length,
        route: window.__arcticStation?.getState().route.name
      })`).catch((error) => ({ error: String(error) }));
      view.interactions.initial = initial;
      if (initial.route !== 'overview') fail('overview initial route', initial.route);
      if (initial.fetchedDays !== 7 || !initial.recordText.includes('7 fetched JSON day records')) fail('fetched JSON record count', JSON.stringify(initial));
      if (initial.statusCards !== 4 || initial.nestedSensorLists !== 4 || initial.shellChildren !== 'true') fail('component structure', JSON.stringify(initial));

      const initialShot = await cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true });
      fs.writeFileSync(path.join(docsDir, `initial-${viewport.shot}`), Buffer.from(initialShot.data, 'base64'));
      view.initialScreenshot = `docs/initial-${viewport.shot}`;
      view.overflow = await overflowReport();
      if (view.overflow.scrollWidth > viewport.width || view.overflow.offenders.length) fail('initial overflow', JSON.stringify(view.overflow));

      const suppliesClick = await clickSelector('.nav-link[href="#/supplies"]');
      view.interactions.suppliesClick = suppliesClick;
      if (!suppliesClick.ok) fail('supplies nav click', suppliesClick.reason);
      if (!await waitFor(`window.__arcticStation?.getState().route.name === 'supplies'`)) fail('supplies route', 'route did not update');
      const supplyState = await evaluate(`({
        rows: document.querySelectorAll('.supply-table tbody tr').length,
        dieselStock: document.querySelector('tr[data-item-id="generator-diesel"] td[data-label="Stock"] strong')?.textContent,
        waterStatus: document.querySelector('tr[data-item-id="potable-water"] [data-status]')?.dataset.status
      })`);
      view.interactions.supplyState = supplyState;
      const suppliesShot = await cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true });
      fs.writeFileSync(path.join(docsDir, `supplies-${viewport.shot}`), Buffer.from(suppliesShot.data, 'base64'));
      if (supplyState.rows !== 7) fail('supply row count', supplyState.rows);
      if (supplyState.waterStatus !== 'critical') fail('baseline critical supply state', supplyState.waterStatus);

      const reorderClick = await clickSelector('[data-action="reorder-inc"][data-item-id="generator-diesel"]');
      view.interactions.reorderClick = reorderClick;
      if (!reorderClick.ok) fail('reorder click', reorderClick.reason);
      await sleep(180);
      const reorderState = await evaluate(`({
        diesel: window.__arcticStation?.getSupplyRows().find((row) => row.id === 'generator-diesel'),
        output: document.querySelector('#reorder-generator-diesel')?.textContent
      })`);
      view.interactions.reorderState = { stock: reorderState?.diesel?.effectiveOnHand, days: reorderState?.diesel?.daysRemaining, output: reorderState?.output };
      if (reorderState?.diesel?.effectiveOnHand !== 158 || reorderState?.diesel?.daysRemaining !== 18) {
        fail('deterministic reorder simulator', JSON.stringify(view.interactions.reorderState));
      }

      const rationClick = await clickSelector('[data-action="ration-dec"][data-item-id="potable-water"]');
      view.interactions.rationClick = rationClick;
      if (!rationClick.ok) fail('ration click', rationClick.reason);
      await sleep(180);
      const rationState = await evaluate(`({
        water: window.__arcticStation?.getSupplyRows().find((row) => row.id === 'potable-water'),
        output: document.querySelector('#ration-potable-water')?.textContent
      })`);
      view.interactions.rationState = { ration: rationState?.water?.plan?.rationPct, dailyUse: rationState?.water?.adjustedDailyUse, output: rationState?.output };
      if (rationState?.water?.plan?.rationPct !== 95 || rationState?.water?.adjustedDailyUse !== 13.3) {
        fail('deterministic rationing simulator', JSON.stringify(view.interactions.rationState));
      }

      const logClick = await clickSelector('.nav-link[href="#/log"]');
      view.interactions.logClick = logClick;
      if (!logClick.ok) fail('log nav click', logClick.reason);
      if (!await waitFor(`window.__arcticStation?.getState().route.name === 'log'`)) fail('log route', 'route did not update');
      const logCount = await evaluate(`document.querySelectorAll('.log-card a[href^="#/log/2027-01-"]').length`);
      view.interactions.logCount = logCount;
      const logShot = await cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true });
      fs.writeFileSync(path.join(docsDir, `log-${viewport.shot}`), Buffer.from(logShot.data, 'base64'));
      if (logCount !== 7) fail('nested log link count', logCount);

      const dayClick = await clickSelector('a[href="#/log/2027-01-30"]');
      view.interactions.dayClick = dayClick;
      if (!dayClick.ok) fail('nested day click', dayClick.reason);
      if (!await waitFor(`window.__arcticStation?.getState().route.name === 'log-day' && window.__arcticStation?.getState().route.dayDate === '2027-01-30'`)) {
        fail('nested day route', 'route did not update');
      }
      const detail = await evaluate(`({
        date: document.querySelector('.log-day-page')?.dataset.logDate,
        reserve: document.querySelector('.detail-metrics div:nth-child(2) dd')?.textContent,
        title: document.querySelector('.log-detail h3')?.textContent
      })`);
      view.interactions.detail = detail;
      const detailShot = await cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true });
      fs.writeFileSync(path.join(docsDir, `detail-${viewport.shot}`), Buffer.from(detailShot.data, 'base64'));
      if (detail.date !== '2027-01-30' || !detail.reserve?.includes('92.8')) fail('nested day detail', JSON.stringify(detail));

      const sliderClick = await clickSelector('#day-slider-input');
      view.interactions.sliderClick = sliderClick;
      if (!sliderClick.ok) fail('slider click', sliderClick.reason);
      const sliderTrack = await evaluate(`(() => {
        const box = document.querySelector('#day-slider-input').getBoundingClientRect();
        return { left: box.left, width: box.width, y: box.top + box.height / 2 };
      })()`);
      const sliderDates = [];
      for (let step = 0; step < 7; step += 1) {
        await clickPoint(sliderTrack.left + sliderTrack.width * ((step + 0.5) / 7), sliderTrack.y);
        await waitFor(`window.__arcticStation?.getState().selectedDayIndex === ${step}`, 1600);
        sliderDates.push(await evaluate(`window.__arcticStation?.getState().selectedDate`));
      }
      view.interactions.sliderDates = sliderDates;
      if (new Set(sliderDates).size !== 7 || sliderDates[0] !== '2027-01-24' || sliderDates[6] !== '2027-01-30') {
        fail('time travel slider sequence', sliderDates.join(','));
      }
      await evaluate(`document.querySelector('#day-slider-input')?.focus()`);
      await keyPress('ArrowLeft', 'ArrowLeft', 37);
      const keyboardLeftIndex = await evaluate(`window.__arcticStation?.getState().selectedDayIndex`);
      await keyPress('ArrowRight', 'ArrowRight', 39);
      const keyboardRightIndex = await evaluate(`window.__arcticStation?.getState().selectedDayIndex`);
      view.interactions.sliderKeyboard = { keyboardLeftIndex, keyboardRightIndex };
      if (keyboardLeftIndex !== 5 || keyboardRightIndex !== 6) {
        fail('time travel keyboard stepping', JSON.stringify(view.interactions.sliderKeyboard));
      }
      const sliderDetailDate = await evaluate(`window.__arcticStation?.getState().route.dayDate`);
      view.interactions.sliderDetailDate = sliderDetailDate;
      if (sliderDetailDate !== '2027-01-30') fail('slider synchronized nested route', sliderDetailDate);

      const overviewClick = await clickSelector('.nav-link[href="#/"]');
      view.interactions.overviewClick = overviewClick;
      if (!overviewClick.ok) fail('overview nav click', overviewClick.reason);
      if (!await waitFor(`window.__arcticStation?.getState().route.name === 'overview'`)) fail('overview return route', 'route did not update');
      const selfTestClick = await clickSelector('#run-self-test');
      view.interactions.selfTestClick = selfTestClick;
      if (!selfTestClick.ok) fail('self-test click', selfTestClick.reason);
      await sleep(220);
      const finalState = await evaluate(`({
        text: document.querySelector('#self-test-output')?.textContent,
        report: window.__arcticStation?.getReport(),
        components: {
          shell: document.querySelectorAll('[data-component="Shell"]').length,
          nav: document.querySelectorAll('[data-component="Nav"]').length,
          daySlider: document.querySelectorAll('[data-component="DaySlider"]').length,
          statusCard: document.querySelectorAll('[data-component="StatusCard"]').length,
          sensorList: document.querySelectorAll('[data-component="SensorList"]').length,
          powerGauge: document.querySelectorAll('[data-component="PowerGauge"]').length,
          verificationPanel: document.querySelectorAll('[data-component="VerificationPanel"]').length
        },
        focusRule: Array.from(document.styleSheets).flatMap((sheet) => Array.from(sheet.cssRules || [])).some((rule) => rule.selectorText === ':focus-visible'),
        reducedMotionIndex: Array.from(document.styleSheets).flatMap((sheet) => Array.from(sheet.cssRules || [])).findLastIndex((rule) => rule.conditionText === '(prefers-reduced-motion: reduce)')
      })`).catch((error) => ({ error: String(error) }));
      view.interactions.finalState = {
        text: finalState.text,
        passed: finalState.report?.passed,
        total: finalState.report?.total,
        components: finalState.components,
        focusRule: finalState.focusRule,
        reducedMotionIndex: finalState.reducedMotionIndex
      };
      if (!finalState.text?.startsWith('10/10 checks passed.')) fail('browser self-test', finalState.text);
      if (finalState.report?.passed !== 10 || finalState.report?.total !== 10) fail('browser self-test report', JSON.stringify(finalState.report));
      const componentTotal = Object.values(finalState.components || {}).reduce((sum, count) => sum + count, 0);
      if (componentTotal < 5 || finalState.components?.statusCard !== 4 || finalState.components?.sensorList !== 4) {
        fail('live component counts', JSON.stringify(finalState.components));
      }
      if (!finalState.focusRule || finalState.reducedMotionIndex < 0) fail('accessibility css evidence', JSON.stringify({ focusRule: finalState.focusRule, reducedMotionIndex: finalState.reducedMotionIndex }));

      const screenshot = await cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true });
      fs.writeFileSync(path.join(docsDir, viewport.shot), Buffer.from(screenshot.data, 'base64'));
      view.screenshot = `docs/${viewport.shot}`;
      view.finalOverflow = await overflowReport();
      if (view.finalOverflow.scrollWidth > viewport.width || view.finalOverflow.offenders.length) fail('final overflow', JSON.stringify(view.finalOverflow));
    }

    failureCount = Object.values(report.viewports).reduce((sum, view) => sum + view.failures.length, 0) +
      report.consoleErrors.length + report.pageExceptions.length + report.externalRequests.length +
      report.failedRequests.length + report.badResponses.length;
  } finally {
    try {
      if (cdp) await cdp.send('Browser.close').catch(() => {});
    } catch {}
    if (chrome && !chrome.killed) chrome.kill('SIGTERM');
    server.close();
    await sleep(250);
    fs.rmSync(chromeProfile, { recursive: true, force: true });
    report.profileDeleted = !fs.existsSync(chromeProfile);
    if (browserSetup?.temporaryDir) fs.rmSync(browserSetup.temporaryDir, { recursive: true, force: true });
  }
  if (failureCount !== null) {
    report.cleanupFailures = report.profileDeleted ? [] : ['chrome profile still exists'];
    failureCount += report.cleanupFailures.length;
    report.pass = failureCount === 0;
    report.failureCount = failureCount;
    console.log(JSON.stringify(report, null, 2));
    if (!report.pass) process.exitCode = 1;
  }
}

main().catch((error) => {
  if (chromeProfile) fs.rmSync(chromeProfile, { recursive: true, force: true });
  console.error(error.stack || error);
  process.exit(1);
});
