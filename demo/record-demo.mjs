#!/usr/bin/env node
/**
 * Записывает короткое демо приложения на вымышленных данных из seed-demo.mjs.
 *
 * Требуется:
 *  - `node demo/seed-demo.mjs` (создаёт demo/user-data);
 *  - собранное Production-приложение (release/production/mac* /win-unpacked).
 *
 * Результат:
 *  - demo/video/app.mp4 — сырая запись окна приложения;
 *  - с аргументом `--final` (или после сборки слайдов) — docs/media/demo.mp4 и demo.gif.
 *
 * Реальные данные пользователя не используются.
 */
import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, '..');
const demoData = join(here, 'user-data');
const videoDir = join(here, 'video');
const framesDir = join(videoDir, 'frames');
const rawVideo = join(videoDir, 'app.mp4');
const port = 9400 + Math.floor(Math.random() * 400);

const VIEWPORT = { width: 1280, height: 800 };
const FPS = 15;

const sleep = (ms) => new Promise((resolvePromise) => setTimeout(resolvePromise, ms));

function appBinary() {
  if (process.env['AVH_APP_BINARY']) return process.env['AVH_APP_BINARY'];
  const bundle = process.arch === 'arm64' ? 'mac-arm64' : 'mac';
  return join(
    repoRoot,
    `release/production/${bundle}/AI Vacancy Hunter.app/Contents/MacOS/AI Vacancy Hunter`,
  );
}

if (!existsSync(join(demoData, 'data', 'app.db'))) {
  throw new Error('Нет demo/user-data. Сначала выполните: node demo/seed-demo.mjs');
}
const binary = appBinary();
if (!existsSync(binary)) {
  throw new Error(`Не найдено приложение: ${binary}. Соберите pnpm package:production.`);
}

rmSync(framesDir, { recursive: true, force: true });
mkdirSync(framesDir, { recursive: true });

const spawnEnv = { ...process.env, AVH_USER_DATA_DIR: demoData };
delete spawnEnv['ELECTRON_RUN_AS_NODE'];
const app = spawn(binary, [`--remote-debugging-port=${port}`], {
  env: spawnEnv,
  stdio: 'ignore',
  // Своя группа процессов, чтобы надёжно гасить Electron и всех его helper-процессов.
  detached: process.platform !== 'win32',
});

let appClosed = false;
function killApp(signal) {
  try {
    if (process.platform !== 'win32' && app.pid) process.kill(-app.pid, signal);
    else app.kill(signal);
  } catch {
    // Процесс уже завершился.
  }
}
async function stopApp() {
  if (appClosed) return;
  appClosed = true;
  killApp('SIGTERM');
  await sleep(400);
  killApp('SIGKILL');
}
process.on('exit', () => {
  if (!appClosed) killApp('SIGKILL');
});
process.on('SIGINT', () => {
  if (!appClosed) killApp('SIGKILL');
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
    this.handlers = new Map();
  }
  connect() {
    return new Promise((resolvePromise, reject) => {
      this.ws = new WebSocket(this.url);
      this.ws.addEventListener('open', () => resolvePromise());
      this.ws.addEventListener('error', reject);
      this.ws.addEventListener('message', (event) => {
        const message = JSON.parse(event.data);
        if (message.id) {
          const entry = this.pending.get(message.id);
          if (!entry) return;
          this.pending.delete(message.id);
          if (message.error) entry.reject(new Error(JSON.stringify(message.error)));
          else entry.resolve(message.result);
          return;
        }
        const handler = this.handlers.get(message.method);
        handler?.(message.params);
      });
    });
  }
  on(method, handler) {
    this.handlers.set(method, handler);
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
    await sleep(120);
  }
  throw new Error('Не дождались состояния UI');
}

async function waitTitle(part) {
  await waitFor(async () => {
    const title = await evaluate(`document.querySelector('.page-title')?.textContent ?? ''`);
    return title.trim().includes(part);
  });
}

const maskPath = demoData.replaceAll('\\', '\\\\').replaceAll("'", "\\'");
const PREPARE_SCRIPT = `(() => {
  const mask = () => {
    const replacements = [['${maskPath}', '/Users/olena/Library/Application Support/AI Vacancy Hunter']];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      let text = node.textContent;
      for (const [from, to] of replacements) {
        if (text.includes(from)) text = text.split(from).join(to);
      }
      if (text.includes('/Users/yevhen')) text = text.split('/Users/yevhen').join('/Users/olena');
      if (text !== node.textContent) node.textContent = text;
    }
  };
  if (!document.getElementById('demo-style')) {
    const style = document.createElement('style');
    style.id = 'demo-style';
    style.textContent = '.onboarding-banner,.toast-host,.toast{display:none!important}';
    document.head.appendChild(style);
  }
  if (!window.__demoObserver) {
    window.__demoObserver = new MutationObserver(mask);
    window.__demoObserver.observe(document.body, { childList: true, subtree: true, characterData: true });
  }
  mask();
  return true;
})()`;

// Светлая тема, размер кадра 1280×800.
await evaluate(`window.localStorage.setItem('avh.theme', 'light')`);
await cdp.send('Emulation.setDeviceMetricsOverride', {
  width: VIEWPORT.width,
  height: VIEWPORT.height,
  deviceScaleFactor: 1,
  mobile: false,
});
await cdp.send('Page.reload', { ignoreCache: false });
await waitFor(() => evaluate(`Boolean(document.querySelector('.page-title'))`));
await evaluate(PREPARE_SCRIPT);
await sleep(600);

// --- Покадровая запись ровно 1280×800 через Page.captureScreenshot -----------
// Emulation.setDeviceMetricsOverride меняет layout viewport, но не размер
// реального окна, поэтому screencast захватывает окно целиком с пустыми полями.
// captureScreenshot с явным clip даёт чистый кадр 1280×800 без полей.
const frames = [];
const recordStart = Date.now();
let capturing = true;
let captureError;
const captureIntervalMs = 70;
const captureLoop = (async () => {
  while (capturing) {
    const startedAt = Date.now();
    try {
      const { data } = await cdp.send('Page.captureScreenshot', {
        format: 'jpeg',
        quality: 88,
        fromSurface: true,
        clip: { x: 0, y: 0, width: VIEWPORT.width, height: VIEWPORT.height, scale: 1 },
      });
      frames.push({ t: Date.now() - recordStart, data });
    } catch (error) {
      captureError = error;
      break;
    }
    const elapsed = Date.now() - startedAt;
    if (captureIntervalMs > elapsed) await sleep(captureIntervalMs - elapsed);
  }
})();

async function clickNav(hash, title) {
  await evaluate(`document.querySelector('.nav-link[href="#${hash}"]')?.click()`);
  await waitTitle(title);
  await sleep(500);
  await evaluate(PREPARE_SCRIPT);
}

async function smoothScroll(selector, delta) {
  await evaluate(`(() => {
    const el = document.querySelector('${selector}');
    if (el) el.scrollTo({ top: el.scrollTop + ${delta}, behavior: 'smooth' });
    return true;
  })()`);
}

// 1. Обзор.
await sleep(3200);

// 2. Список вакансий.
await clickNav('/vacancies', 'Вакансії');
await sleep(2600);

// 3. Карточка вакансии с AI-оценкой и готовым письмом.
await evaluate(`document.querySelector('.vacancy-row')?.click()`);
await waitFor(() => evaluate(`Boolean(document.querySelector('.vacancy-detail'))`));
await sleep(2800);
await smoothScroll('.modal__body', 380);
await sleep(3600);
await smoothScroll('.modal__body', -400);
await sleep(900);
await evaluate(`document.querySelector('.modal-backdrop button[aria-label]')?.click()`);
await sleep(800);

// 4. Профиль и документы.
await clickNav('/profile', 'Профіль');
await sleep(2600);
await evaluate(`(() => {
  const container = document.querySelector('.workspace__content') ?? document.scrollingElement;
  container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' });
  return true;
})()`);
await sleep(2600);

// 5. Источники.
await clickNav('/sources', 'Джерела');
await sleep(3000);

// 6. Возврат на обзор.
await clickNav('/', 'Огляд');
await sleep(2200);

capturing = false;
await captureLoop;
await stopApp();
cdp.close();

if (captureError) throw captureError;
if (frames.length === 0) throw new Error('Запись не получила ни одного кадра');

// --- Сборка равномерной последовательности кадров ----------------------------
const totalMs = frames[frames.length - 1].t + 1000;
const count = Math.ceil((totalMs / 1000) * FPS);
let frameCursor = 0;
for (let i = 0; i < count; i += 1) {
  const t = (i * 1000) / FPS;
  while (frameCursor + 1 < frames.length && frames[frameCursor + 1].t <= t) frameCursor += 1;
  const file = join(framesDir, `f-${String(i + 1).padStart(5, '0')}.jpg`);
  writeFileSync(file, Buffer.from(frames[frameCursor].data, 'base64'));
}

console.log(`Кадров: ${frames.length}, длительность: ${(totalMs / 1000).toFixed(1)} с`);

const ffmpeg = spawnSync(
  'ffmpeg',
  [
    '-y',
    '-framerate',
    String(FPS),
    '-i',
    join(framesDir, 'f-%05d.jpg'),
    '-vf',
    'scale=1280:800',
    '-c:v',
    'libx264',
    '-preset',
    'slow',
    '-crf',
    '20',
    '-pix_fmt',
    'yuv420p',
    '-movflags',
    '+faststart',
    rawVideo,
  ],
  { stdio: ['ignore', 'ignore', 'pipe'] },
);
if (ffmpeg.status !== 0) {
  console.error(ffmpeg.stderr?.toString() ?? '');
  throw new Error('ffmpeg не смог собрать демо-видео');
}

console.log('Готово:', rawVideo);
if (process.argv.includes('--keep-frames')) {
  // Оставляем кадры для отладки.
} else {
  rmSync(framesDir, { recursive: true, force: true });
}

// Опционально: если рядом есть готовые слайды intro.png / outro.png, склеиваем всё.
const mediaDir = join(repoRoot, 'docs', 'media');
const intro = join(videoDir, 'intro.png');
const outro = join(videoDir, 'outro.png');
if (process.argv.includes('--final') && existsSync(intro) && existsSync(outro)) {
  mkdirSync(mediaDir, { recursive: true });
  const finalVideo = join(mediaDir, 'demo.mp4');
  const concat = spawnSync(
    'ffmpeg',
    [
      '-y',
      '-loop',
      '1',
      '-t',
      '2.5',
      '-i',
      intro,
      '-i',
      rawVideo,
      '-loop',
      '1',
      '-t',
      '2.5',
      '-i',
      outro,
      '-filter_complex',
      '[0:v]fps=15,scale=1280:800,format=yuv420p,setsar=1[v0];' +
        '[1:v]fps=15,scale=1280:800,format=yuv420p,setsar=1[v1];' +
        '[2:v]fps=15,scale=1280:800,format=yuv420p,setsar=1[v2];' +
        '[v0][v1][v2]concat=n=3:v=1:a=0[outv]',
      '-map',
      '[outv]',
      '-c:v',
      'libx264',
      '-preset',
      'slow',
      '-crf',
      '21',
      '-movflags',
      '+faststart',
      finalVideo,
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  );
  if (concat.status !== 0) {
    console.error(concat.stderr?.toString() ?? '');
    throw new Error('ffmpeg не смог склеить финальное видео');
  }
  // GIF для README и соцсетей (лёгкая версия).
  const finalGif = join(mediaDir, 'demo.gif');
  const gif = spawnSync(
    'ffmpeg',
    [
      '-y',
      '-i',
      finalVideo,
      '-vf',
      'fps=12,scale=960:-1:flags=lanczos,split[s0][s1];[s0]palettegen=max_colors=128[p];[s1][p]paletteuse=dither=bayer:bayer_scale=4',
      finalGif,
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  );
  if (gif.status !== 0) {
    console.error(gif.stderr?.toString() ?? '');
    throw new Error('ffmpeg не смог собрать GIF');
  }
  copyFileSync(finalVideo, join(videoDir, 'demo.mp4'));
  console.log('Финальное видео:', finalVideo);
}
process.exit(0);
