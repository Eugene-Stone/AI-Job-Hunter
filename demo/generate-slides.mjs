#!/usr/bin/env node
/**
 * Создаёт intro/outro слайды для демо-видео (1280×800).
 * Результат: demo/video/intro.png, demo/video/outro.png.
 *
 * Используются только вымышленные данные и брендинг проекта.
 */
import { mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { renderHtmlToPng } from '../scripts/lib/render-html.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, '..');
const outDir = join(here, 'video');
const icon = pathToFileURL(join(repoRoot, 'apps/desktop/resources/icon.png')).href;
mkdirSync(outDir, { recursive: true });

const baseCss = `
  * { box-sizing: border-box; }
  html, body { margin: 0; width: 1280px; height: 800px; overflow: hidden; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "Helvetica Neue", Arial, sans-serif;
    color: #f4f6f9;
    background:
      radial-gradient(900px 600px at 50% 18%, rgba(47, 111, 237, 0.42), transparent 65%),
      radial-gradient(700px 500px at 90% 100%, rgba(47, 111, 237, 0.2), transparent 70%),
      #0f1115;
    display: flex; align-items: center; justify-content: center;
  }
  .wrap { text-align: center; padding: 0 80px; }
  .logo { width: 132px; height: 132px; border-radius: 32px; box-shadow: 0 28px 60px rgba(0,0,0,0.5); }
  h1 { margin: 34px 0 0; font-size: 68px; letter-spacing: -1.8px; line-height: 1.03; font-weight: 700; }
  .sub { margin-top: 24px; font-size: 29px; line-height: 1.4; color: #c2cddf; font-weight: 500; }
  .note { margin-top: 38px; font-size: 19px; color: #8390a4; letter-spacing: 0.2px; }
  .pill { display: inline-block; margin-top: 34px; padding: 13px 24px; border-radius: 999px; font-size: 22px; font-weight: 600; background: rgba(47, 111, 237, 0.24); border: 1px solid rgba(107, 155, 255, 0.5); color: #dbe8ff; }
  .links { margin-top: 34px; font-size: 23px; color: #aab6c8; line-height: 1.6; }
  .links strong { color: #eef3fb; font-weight: 600; }
`;

const introHtml = `<!doctype html><html lang="uk"><head><meta charset="utf-8" /><style>${baseCss}</style></head>
<body><div class="wrap">
  <img class="logo" src="${icon}" alt="" />
  <h1>AI Vacancy Hunter</h1>
  <div class="sub">Пошук роботи — це робота.<br />Беремо рутину на себе.</div>
  <div class="note">Демо на вигаданих даних</div>
</div></body></html>`;

const outroHtml = `<!doctype html><html lang="uk"><head><meta charset="utf-8" /><style>${baseCss}</style></head>
<body><div class="wrap">
  <img class="logo" src="${icon}" style="width:96px;height:96px;border-radius:24px" alt="" />
  <h1 style="font-size:56px;margin-top:26px">AI Vacancy Hunter</h1>
  <div class="sub" style="font-size:25px">Збір вакансій · AI-оцінка · Листи під вакансію</div>
  <div class="pill">Безкоштовно · macOS і Windows · MIT</div>
  <div class="links"><strong>ai-vacancy-hunter.vercel.app</strong><br />github.com/Eugene-Stone/AI-Vacancy-Hunter</div>
</div></body></html>`;

renderHtmlToPng({ html: introHtml, out: join(outDir, 'intro.png'), width: 1280, height: 800 });
renderHtmlToPng({ html: outroHtml, out: join(outDir, 'outro.png'), width: 1280, height: 800 });
