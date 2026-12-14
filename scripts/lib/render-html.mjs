import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const electronBinary = require('electron');

/** Рендерит HTML-строку в PNG через локальный Electron (без сети). */
export function renderHtmlToPng({ html, out, width = 1280, height = 800 }) {
  const workDir = mkdtempSync(join(tmpdir(), 'avh-html-'));
  const htmlPath = join(workDir, 'page.html');
  writeFileSync(htmlPath, html, 'utf8');

  const result = spawnSync(
    electronBinary,
    [
      resolve(here, '..', 'render-html-main.cjs'),
      '--html',
      htmlPath,
      '--out',
      resolve(out),
      '--width',
      String(width),
      '--height',
      String(height),
    ],
    {
      stdio: ['ignore', 'ignore', 'inherit'],
      env: {
        ...process.env,
        ELECTRON_ENABLE_LOGGING: '0',
        ELECTRON_DISABLE_SECURITY_WARNINGS: 'true',
        // Отдельный профиль Electron, чтобы не конфликтовать с запущенным приложением.
        AVH_RENDER_USER_DATA: join(workDir, 'user-data'),
      },
    },
  );

  rmSync(workDir, { recursive: true, force: true });
  if (result.status !== 0) {
    throw new Error(`renderHtmlToPng failed with code ${result.status}`);
  }
  console.log(`Rendered ${out} (${width}×${height})`);
}
