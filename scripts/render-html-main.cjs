/* eslint-disable @typescript-eslint/no-require-imports */
/**
 * Electron main-скрипт для рендера локального HTML в PNG.
 * Запускается через scripts/render-html.mjs: electron render-html-main.cjs --html ... --out ...
 */
const { app, BrowserWindow } = require('electron');
const { writeFileSync } = require('node:fs');
const { resolve } = require('node:path');

function arg(name) {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

const htmlPath = resolve(arg('html') ?? '');
const outPath = resolve(arg('out') ?? '');
const width = Number(arg('width') ?? 1280);
const height = Number(arg('height') ?? 800);
if (process.env['AVH_RENDER_USER_DATA']) {
  app.setPath('userData', process.env['AVH_RENDER_USER_DATA']);
}

app.commandLine.appendSwitch('disable-breakpad');
app.disableHardwareAcceleration();

const guard = setTimeout(() => {
  console.error('render-html: timeout');
  app.exit(2);
}, 20_000);

app.whenReady().then(async () => {
  try {
    const window = new BrowserWindow({
      width,
      height,
      show: false,
      frame: false,
      useContentSize: true,
      webPreferences: { offscreen: false, backgroundThrottling: false },
    });
    await window.loadURL(`file://${htmlPath}`);
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 500));
    const image = await window.webContents.capturePage({ x: 0, y: 0, width, height });
    const resized = image.resize({ width, height, quality: 'best' });
    writeFileSync(outPath, resized.toPNG());
    clearTimeout(guard);
    app.exit(0);
  } catch (error) {
    console.error(error);
    clearTimeout(guard);
    app.exit(1);
  }
});
