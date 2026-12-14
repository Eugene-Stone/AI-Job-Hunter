#!/usr/bin/env node
/**
 * Генерирует Social Preview для GitHub (1280×640) из реального скриншота и иконки.
 * Результат: docs/images/social-preview.png.
 *
 * Запуск: node scripts/generate-social-preview.mjs
 */
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { renderHtmlToPng } from './lib/render-html.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, '..');
const icon = pathToFileURL(join(repoRoot, 'apps/desktop/resources/icon.png')).href;
const screenshot = pathToFileURL(join(repoRoot, 'docs/images/app/overview-light.png')).href;
const out = join(repoRoot, 'docs/images/social-preview.png');
mkdirSync(dirname(out), { recursive: true });

if (!existsSync(join(repoRoot, 'docs/images/app/overview-light.png'))) {
  console.error('Не найден скриншот docs/images/app/overview-light.png');
  process.exit(1);
}

const html = `<!doctype html>
<html lang="uk">
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; }
  html, body { margin: 0; width: 1280px; height: 640px; overflow: hidden; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "Helvetica Neue", Arial, sans-serif;
    color: #f4f6f9;
    background:
      radial-gradient(900px 520px at 92% 8%, rgba(47, 111, 237, 0.42), transparent 65%),
      radial-gradient(700px 500px at 6% 100%, rgba(47, 111, 237, 0.18), transparent 70%),
      #0f1115;
    position: relative;
  }
  .noise { position: absolute; inset: 0; background-image: radial-gradient(rgba(255,255,255,0.06) 1px, transparent 1px); background-size: 22px 22px; opacity: 0.35; }
  .content { position: absolute; left: 72px; top: 72px; width: 520px; }
  .brand { display: flex; align-items: center; gap: 20px; }
  .brand img { width: 84px; height: 84px; border-radius: 20px; box-shadow: 0 18px 40px rgba(0,0,0,0.45); }
  .title { font-size: 56px; line-height: 1.02; font-weight: 700; letter-spacing: -1.5px; }
  .tagline { margin-top: 30px; font-size: 28px; line-height: 1.34; color: #c9d3e3; font-weight: 500; max-width: 470px; }
  .chips { display: flex; flex-wrap: wrap; gap: 12px; margin-top: 34px; max-width: 420px; }
  .chip { padding: 11px 18px; border-radius: 999px; font-size: 20px; font-weight: 600; background: rgba(255,255,255,0.09); border: 1px solid rgba(255,255,255,0.14); color: #e8eef8; }
  .chip--accent { background: rgba(47, 111, 237, 0.24); border-color: rgba(107, 155, 255, 0.5); color: #dbe8ff; }
  .footer { position: absolute; left: 72px; bottom: 46px; font-size: 20px; color: #8b97a8; letter-spacing: 0.2px; }
  .shot-wrap {
    position: absolute; right: -72px; top: 92px; width: 790px;
    transform: rotate(-2.2deg);
    border-radius: 20px;
    box-shadow: 0 40px 90px rgba(0,0,0,0.55), 0 0 0 1px rgba(255,255,255,0.12);
    overflow: hidden;
    background: #fff;
  }
  .shot-wrap img { display: block; width: 100%; height: auto; }
  .glow { position: absolute; right: 90px; top: 60px; width: 520px; height: 320px; background: #2f6fed; filter: blur(120px); opacity: 0.4; }
</style>
</head>
<body>
  <div class="noise"></div>
  <div class="glow"></div>
  <div class="content">
    <div class="brand">
      <img src="${icon}" alt="" />
      <div class="title">AI Vacancy<br />Hunter</div>
    </div>
    <div class="tagline">Збирає вакансії. Оцінює AI.<br />Готує лист під кожну.</div>
    <div class="chips">
      <span class="chip chip--accent">macOS &amp; Windows</span>
      <span class="chip">Безкоштовно</span>
      <span class="chip">MIT</span>
      <span class="chip">Локальні дані</span>
    </div>
  </div>
  <div class="footer">github.com/Eugene-Stone/AI-Vacancy-Hunter</div>
  <div class="shot-wrap"><img src="${screenshot}" alt="" /></div>
</body>
</html>`;

renderHtmlToPng({ html, out, width: 1280, height: 640 });
