import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CamoufoxProvider } from './camoufox-provider';

const enabled = process.env['CAMOUFOX_E2E'] === '1';

/**
 * Реальная интеграция с Camoufox. Не входит в обычный прогон: требует
 * скачанный браузер (~1.3 ГБ загрузки, ~2.7 ГБ на диске). Запуск:
 * CAMOUFOX_E2E=1 pnpm --filter @ai-vacancy-hunter/browser test
 */
describe.skipIf(!enabled)('Camoufox integration', () => {
  it('detects the installation and opens a persistent profile', async () => {
    const provider = new CamoufoxProvider();
    const installation = await provider.getInstallation();

    expect(installation.installed).toBe(true);
    expect(installation.version).toBeTruthy();

    const directory = mkdtempSync(join(tmpdir(), 'avh-camoufox-'));
    try {
      await provider.launch({ profilePath: join(directory, 'profile'), headless: true });
      expect(provider.isRunning()).toBe(true);

      await provider.openPage('https://example.com/');
      expect(provider.getPageCount()).toBe(1);

      await provider.openPage('https://example.org/');
      expect(provider.getPageCount()).toBe(1);

      await provider.close();
      expect(provider.isRunning()).toBe(false);
    } finally {
      await provider.close().catch(() => undefined);
      rmSync(directory, { recursive: true, force: true });
    }
  }, 180_000);

  it('keeps session data across browser restarts', async () => {
    const { Camoufox } = await import('camoufox');
    const directory = mkdtempSync(join(tmpdir(), 'avh-camoufox-session-'));
    const profilePath = join(directory, 'profile');

    try {
      const first = await Camoufox({
        persistent_context: true,
        user_data_dir: profilePath,
        headless: true,
      });
      const firstPage = await first.newPage();
      await firstPage.goto('https://example.com/', { waitUntil: 'domcontentloaded' });
      await firstPage.evaluate(() => window.localStorage.setItem('avh-session', 'persisted'));
      await first.close();

      const second = await Camoufox({
        persistent_context: true,
        user_data_dir: profilePath,
        headless: true,
      });
      const secondPage = await second.newPage();
      await secondPage.goto('https://example.com/', { waitUntil: 'domcontentloaded' });
      const value = await secondPage.evaluate(() => window.localStorage.getItem('avh-session'));
      await second.close();

      expect(value).toBe('persisted');
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  }, 240_000);

  it('supports file selection for CV upload', async () => {
    const { Camoufox } = await import('camoufox');
    const directory = mkdtempSync(join(tmpdir(), 'avh-camoufox-upload-'));
    const file = join(directory, 'cv.pdf');
    writeFileSync(file, '%PDF-1.4 test payload');

    try {
      const browser = await Camoufox({ headless: true });
      try {
        const page = await browser.newPage();
        await page.setContent('<input id="cv" type="file" />');
        await page.setInputFiles('#cv', file);

        const name = await page.evaluate(() => {
          const input = document.querySelector<HTMLInputElement>('#cv');
          return input?.files?.[0]?.name ?? null;
        });

        expect(name).toBe('cv.pdf');
      } finally {
        await browser.close();
      }
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  }, 180_000);
});
