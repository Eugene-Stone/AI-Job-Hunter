#!/usr/bin/env node
/**
 * Снимает экран первого запуска Production-приложения на чистом каталоге данных.
 *
 * Запуск: node demo/capture-onboarding.mjs (после pnpm package:production)
 * Результат: docs/images/install/macos/06-first-launch.png
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, '..');
const outFile = join(repoRoot, 'docs/images/install/macos/06-first-launch.png');
const tempData = mkdtempSync(join(tmpdir(), 'avh-onboarding-'));
const port = 9500 + Math.floor(Math.random() * 300);
const VIEWPORT = { width: 1600, height: 1000 };
const DEVICE_SCALE = 2;
const sleep = (ms) => new Promise((resolvePromise) => setTimeout(resolvePromise, ms));

function appBinary() {
  if (process.env['AVH_APP_BINARY']) return process.env['AVH_APP_BINARY'];
  const bundle = process.arch === 'arm64' ? 'mac-arm64' : 'mac';
  return join(
    repoRoot,
    `release/production/${bundle}/AI Vacancy Hunter.app/Contents/MacOS/AI Vacancy Hunter`,
  );
}

const binary = appBinary();
if (!existsSync(binary)) {
  throw new Error(`Не найдено приложение: ${binary}. Соберите pnpm package:production.`);
}

mkdirSync(dirname(outFile), { recursive: true });

const tempHome = join(tempData, 'home');
mkdirSync(tempHome, { recursive: true });
const spawnEnv = { ...process.env, HOME: tempHome, AVH_USER_DATA_DIR: tempData };
delete spawnEnv['ELECTRON_RUN_AS_NODE'];
const app = spawn(binary, [`--remote-debugging-port=${port}`], {
  env: spawnEnv,
  stdio: 'ignore',
  detached: process.platform !== 'win32',
});

function killApp() {
  try {
    if (process.platform !== 'win32' && app.pid) process.kill(-app.pid, 'SIGKILL');
    else app.kill('SIGKILL');
  } catch {
    // Процесс уже завершился.
  }
}
process.on('exit', () => {
  killApp();
  rmSync(tempData, { recursive: true, force: true });
});

async function findPageTarget() {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    try {
      const targets = await fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json());
      const page = targets.find((target) => target.type === 'page');
      if (page?.webSocketDebuggerUrl) return page;
    } catch {
      // Приложение ещё поднимается.
    }
    await sleep(300);
  }
  throw new Error('Не дождались remote debugging порта');
}

class Cdp {
  constructor(url) {
    this.url = url;
    this.nextId = 1;
    this.pending = new Map();
  }
  connect() {
    return new Promise((resolvePromise, reject) => {
      this.ws = new WebSocket(this.url);
      this.ws.addEventListener('open', () => resolvePromise());
      this.ws.addEventListener('error', reject);
      this.ws.addEventListener('message', (event) => {
        const message = JSON.parse(event.data);
        if (!message.id) return;
        const entry = this.pending.get(message.id);
        if (!entry) return;
        this.pending.delete(message.id);
        if (message.error) entry.reject(new Error(JSON.stringify(message.error)));
        else entry.resolve(message.result);
      });
    });
  }
  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolvePromise, reject) => {
      this.pending.set(id, { resolve: resolvePromise, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  close() {
    this.ws?.close();
  }
}

const target = await findPageTarget();
const cdp = new Cdp(target.webSocketDebuggerUrl);
await cdp.connect();
await cdp.send('Page.enable');
await cdp.send('Runtime.enable');

async function evaluate(expression) {
  const result = await cdp.send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
  });
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.text ?? 'Ошибка в renderer');
  }
  return result.result.value;
}

async function waitFor(predicate, timeout = 20_000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await predicate()) return;
    await sleep(150);
  }
  throw new Error('Не дождались состояния UI');
}

await evaluate(`window.localStorage.setItem('avh.theme', 'light')`);
await cdp.send('Emulation.setDeviceMetricsOverride', {
  width: VIEWPORT.width,
  height: VIEWPORT.height,
  deviceScaleFactor: DEVICE_SCALE,
  mobile: false,
});
await cdp.send('Page.reload', { ignoreCache: false });
await waitFor(() => evaluate(`Boolean(document.querySelector('.onboarding-checklist'))`));
await sleep(700);
await evaluate(`(() => {
  document.querySelector('.toast-host, .toast')?.remove();
  return true;
})()`);
await sleep(200);

const { data } = await cdp.send('Page.captureScreenshot', {
  format: 'png',
  fromSurface: true,
  captureBeyondViewport: true,
  clip: { x: 0, y: 0, width: VIEWPORT.width, height: VIEWPORT.height, scale: 1 },
});
const buffer = Buffer.from(data, 'base64');
writeFileSync(outFile, buffer);
console.log(
  '06-first-launch.png',
  `${buffer.readUInt32BE(16)}×${buffer.readUInt32BE(20)}`,
  `${Math.round(buffer.length / 1024)} КБ`,
);

cdp.close();
killApp();
setTimeout(() => process.exit(0), 400);
