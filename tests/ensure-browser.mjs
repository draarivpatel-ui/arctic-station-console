import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PINNED_VERSION = '158.0.8127.91';
const LINUX_X64_URL = `https://storage.googleapis.com/chrome-for-testing-public/${PINNED_VERSION}/linux64/chrome-headless-shell-linux64.zip`;
const LINUX_X64_SHA256 = '95fd6e7f5c7244545102abd33ae7a01b58d84e19e646416a5a50f34d13c92a01';

function isExecutable(filePath) {
  try {
    fs.accessSync(filePath, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function which(command) {
  for (const part of (process.env.PATH || '').split(path.delimiter)) {
    if (!part) {
      continue;
    }
    const candidate = path.join(part, command);
    if (isExecutable(candidate)) {
      return candidate;
    }
  }
  return null;
}

function findSystemBrowser() {
  const configured = process.env.CHROME_PATH || process.env.CHROME_BIN;
  if (configured && isExecutable(configured)) {
    return configured;
  }
  const candidates = [];
  if (process.platform === 'darwin') {
    candidates.push('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome');
    candidates.push('/Applications/Chromium.app/Contents/MacOS/Chromium');
  }
  candidates.push('google-chrome', 'chrome', 'chromium', 'chromium-browser', 'chrome-headless-shell');
  for (const candidate of candidates) {
    if (candidate.includes(path.sep) && isExecutable(candidate)) {
      return candidate;
    }
    const found = which(candidate);
    if (found) {
      return found;
    }
  }
  return null;
}

function download(url, destination, redirects = 4) {
  return new Promise((resolve, reject) => {
    const request = https.get(url, (response) => {
      if ([301, 302, 303, 307, 308].includes(response.statusCode) && response.headers.location && redirects > 0) {
        response.resume();
        download(new URL(response.headers.location, url).toString(), destination, redirects - 1).then(resolve, reject);
        return;
      }
      if (response.statusCode !== 200) {
        response.resume();
        reject(new Error(`browser download failed with HTTP ${response.statusCode}`));
        return;
      }
      const file = fs.createWriteStream(destination);
      response.pipe(file);
      file.on('error', reject);
      file.on('finish', () => file.close((error) => error ? reject(error) : resolve()));
    });
    request.setTimeout(30000, () => {
      request.destroy(new Error('browser download timed out'));
    });
    request.on('error', reject);
  });
}

async function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  await new Promise((resolve, reject) => {
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', resolve);
  });
  return hash.digest('hex');
}

function extractZip(zipPath, destination) {
  const python = spawnSync('python3', ['-m', 'zipfile', '-e', zipPath, destination], { encoding: 'utf8' });
  if (python.status === 0) {
    return;
  }
  const unzip = spawnSync('unzip', ['-q', zipPath, '-d', destination], { encoding: 'utf8' });
  if (unzip.status !== 0) {
    throw new Error(`could not extract browser archive: ${python.stderr || unzip.stderr || 'no unzipper available'}`);
  }
}

async function downloadLinuxHeadlessShell(workspace) {
  if (process.arch !== 'x64') {
    throw new Error(`automatic browser download is pinned for linux x64, not linux ${process.arch}`);
  }
  const zipPath = path.join(workspace, 'chrome-headless-shell.zip');
  const extractDir = path.join(workspace, 'extract');
  fs.mkdirSync(extractDir, { recursive: true });
  await download(LINUX_X64_URL, zipPath);
  const digest = await sha256File(zipPath);
  assert.equal(digest, LINUX_X64_SHA256, 'downloaded browser archive digest mismatch');
  extractZip(zipPath, extractDir);
  const binary = path.join(extractDir, 'chrome-headless-shell-linux64', 'chrome-headless-shell');
  if (!isExecutable(binary)) {
    fs.chmodSync(binary, 0o755);
  }
  if (!isExecutable(binary)) {
    throw new Error('downloaded browser binary is not executable');
  }
  const runtimeRoot = path.join(workspace, 'linux-runtime');
  const script = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'linux-browser-deps.sh');
  const deps = spawnSync('bash', [script, runtimeRoot], { encoding: 'utf8', timeout: 8 * 60 * 1000 });
  if (deps.status !== 0) {
    throw new Error(`could not provision browser runtime libraries: ${(deps.stderr || deps.stdout || '').slice(-1200)}`);
  }
  const libraryPath = [
    path.join(runtimeRoot, 'root/usr/lib/x86_64-linux-gnu'),
    path.join(runtimeRoot, 'root/lib/x86_64-linux-gnu'),
    path.join(runtimeRoot, 'root/usr/lib'),
    path.join(runtimeRoot, 'root/lib'),
  ].join(':');
  return { binary, libraryPath };
}

export async function ensureBrowser() {
  const system = findSystemBrowser();
  if (system) {
    return { executable: system, libraryPath: null, temporaryDir: null, downloaded: false };
  }
  if (process.platform !== 'linux') {
    throw new Error('Chrome or Chromium was not found. Set CHROME_BIN to the browser binary.');
  }
  const temporaryDir = fs.mkdtempSync(path.join(os.tmpdir(), 'arctic-browser-'));
  try {
    const browser = await downloadLinuxHeadlessShell(temporaryDir);
    return { executable: browser.binary, libraryPath: browser.libraryPath, temporaryDir, downloaded: true };
  } catch (error) {
    fs.rmSync(temporaryDir, { recursive: true, force: true });
    throw error;
  }
}

export const browserPin = Object.freeze({
  version: PINNED_VERSION,
  linuxX64Url: LINUX_X64_URL,
  linuxX64Sha256: LINUX_X64_SHA256,
});
