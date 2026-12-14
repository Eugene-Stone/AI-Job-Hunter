#!/usr/bin/env node
/**
 * Рендерит локальный HTML-файл в PNG заданного размера через Electron.
 *
 * Использование:
 *   node scripts/render-html.mjs --html page.html --out image.png --width 1280 --height 640
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { renderHtmlToPng } from './lib/render-html.mjs';

const args = process.argv.slice(2);
const html = args.includes('--html') ? args[args.indexOf('--html') + 1] : undefined;
const out = args.includes('--out') ? args[args.indexOf('--out') + 1] : undefined;
const width = args.includes('--width') ? Number(args[args.indexOf('--width') + 1]) : 1280;
const height = args.includes('--height') ? Number(args[args.indexOf('--height') + 1]) : 800;

if (!html || !out) {
  console.error('usage: node scripts/render-html.mjs --html page.html --out image.png');
  process.exit(1);
}

const htmlPath = resolve(html);
if (!existsSync(htmlPath)) {
  console.error(`HTML not found: ${htmlPath}`);
  process.exit(1);
}

renderHtmlToPng({ html: readFileSync(htmlPath, 'utf8'), out: resolve(out), width, height });
