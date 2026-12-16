#!/usr/bin/env node
/**
 * Снимает скриншоты Production-сборки приложения на демо-данных из seed-demo.mjs.
 *
 * Запуск: node demo/capture-screenshots.mjs (после demo/seed-demo.mjs и сборки приложения)
 * Результат: demo/screenshots/*.png (светлая тема).
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, '..');
const demoData = join(here, 'user-data');
const outDir = join(here, 'screenshots');
const port = 9600 + Math.floor(Math.random() * 300);
function appBinary() {
  if (process.env['AVH_APP_BINARY']) return process.env['AVH_APP_BINARY'];
  const bundle = process.arch === 'arm64' ? 'mac-arm64' : 'mac';
  return join(
    repoRoot,
    `release/production/${bundle}/AI Vacancy Hunter.app/Contents/MacOS/AI Vacancy Hunter`,
  );
}
const appPath = appBinary();

const VIEWPORT = { width: 1600, height: 1000 };
const SCALE = 1;
const DEVICE_SCALE = 2;

const sleep = (ms) => new Promise((resolvePromise) => setTimeout(resolvePromise, ms));

mkdirSync(outDir, { recursive: true });

const spawnEnv = { ...process.env, AVH_USER_DATA_DIR: demoData };
delete spawnEnv['ELECTRON_RUN_AS_NODE'];
const app = spawn(appPath, [`--remote-debugging-port=${port}`], {
  env: spawnEnv,
  stdio: 'ignore',
  // Своя группа процессов, чтобы надёжно гасить Electron и всех его helper-процессов.
  detached: process.platform !== 'win32',
});

function killApp(signal) {
  try {
    if (process.platform !== 'win32' && app.pid) process.kill(-app.pid, signal);
    else app.kill(signal);
  } catch {
    // Процесс уже завершился.
  }
}
process.on('exit', () => killApp('SIGKILL'));
process.on('SIGINT', () => {
  killApp('SIGKILL');
  process.exit(1);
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

// Светлая тема и размер «окна» 1600×1000.
await evaluate(`window.localStorage.setItem('avh.theme', 'light')`);
await cdp.send('Emulation.setDeviceMetricsOverride', {
  width: VIEWPORT.width,
  height: VIEWPORT.height,
  deviceScaleFactor: DEVICE_SCALE,
  mobile: false,
});
await cdp.send('Page.reload', { ignoreCache: false });
await waitFor(() => evaluate(`Boolean(document.querySelector('.page-title'))`));

const MASK_SCRIPT = `(() => {
  const replacements = [
    ['${demoData.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}', '/Users/olena/Library/Application Support/AI Vacancy Hunter'],
  ];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const node of nodes) {
    let text = node.textContent;
    for (const [from, to] of replacements) {
      if (text.includes(from)) text = text.split(from).join(to);
    }
    if (text.includes('/Users/yevhen')) {
      text = text.split('/Users/yevhen').join('/Users/olena');
    }
    if (text !== node.textContent) node.textContent = text;
  }
  return true;
})()`;

async function prepare({ resetScroll = true } = {}) {
  await evaluate(MASK_SCRIPT);
  await evaluate(`(() => {
    document.querySelector('.onboarding-banner')?.remove();
    const toast = document.querySelector('.toast-host, .toast');
    if (toast) toast.remove();
    ${
      resetScroll
        ? `window.scrollTo(0, 0);
    document.querySelector('.workspace__content')?.scrollTo?.(0, 0);`
        : ''
    }
    return true;
  })()`);
  await sleep(250);
}

async function goTo(hash, expectedTitle) {
  await evaluate(`window.location.hash = '#${hash}'`);
  await waitFor(async () =>
    (await evaluate(`document.querySelector('.page-title')?.textContent ?? ''`))
      .trim()
      .includes(expectedTitle),
  );
  await sleep(700);
  await prepare();
}

function pngSize(buffer) {
  return {
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20),
  };
}

async function shot(name) {
  const { data } = await cdp.send('Page.captureScreenshot', {
    format: 'png',
    fromSurface: true,
    captureBeyondViewport: true,
    clip: { x: 0, y: 0, width: VIEWPORT.width, height: VIEWPORT.height, scale: SCALE },
  });
  const buffer = Buffer.from(data, 'base64');
  const size = pngSize(buffer);
  writeFileSync(join(outDir, `${name}@2x.png`), buffer);
  console.log(
    `${name}@2x.png`,
    `${size.width}×${size.height}`,
    `${Math.round(buffer.length / 1024)} КБ`,
  );
}

await goTo('/', 'Огляд');
await shot('overview');

await goTo('/vacancies', 'Вакансії');
await shot('vacancies');

// Карточка вакансии: первая строка списка — Senior React Engineer.
await evaluate(`document.querySelector('.vacancy-row')?.click()`);
await waitFor(() => evaluate(`Boolean(document.querySelector('.vacancy-detail'))`));
await sleep(600);
await prepare();
await shot('vacancy-card');

await evaluate(`document.querySelector('.modal-backdrop button[aria-label]')?.click()`);
await sleep(300);

await goTo('/sources', 'Джерела');
await shot('sources');

await goTo('/profile', 'Профіль');
await shot('profile');

// Нижняя часть профиля: фильтр стека, резюме и базовое сопроводительное письмо.
await evaluate(`(() => {
  const container = document.querySelector('.workspace__content') ?? document.scrollingElement;
  const headings = [...document.querySelectorAll('.panel__title')];
  const stackHeading = headings.find((el) =>
    (el.textContent ?? '').includes('Фільтр технологічного стеку'),
  );
  const target = stackHeading?.closest('.panel');
  if (container && target) {
    container.scrollTop +=
      target.getBoundingClientRect().top - container.getBoundingClientRect().top - 18;
  } else if (container) {
    container.scrollTop = container.scrollHeight;
  }
  return true;
})()`);
await sleep(700);
await prepare({ resetScroll: false });
await shot('profile-documents');

console.log('Готово:', outDir);
cdp.close();
killApp('SIGTERM');
setTimeout(() => {
  killApp('SIGKILL');
  process.exit(0);
}, 400);
