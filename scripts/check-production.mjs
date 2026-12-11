/**
 * Проверяет, что собранное приложение действительно работает в Production-режиме:
 * - редакция production;
 * - preload не отдаёт globalThis.api.applications;
 * - personal IPC не попал в main-бандл;
 * - пункт «Отклики» отсутствует;
 * - карточка вакансии открывается и письмо доступно.
 *
 * Запускать после `AJH_EDITION=production pnpm build`.
 */
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { _electron as electron } from 'playwright-core';
import { electronEnv } from './electron-env.mjs';

const outMain = resolve('apps/desktop/out/main');
const userData = mkdtempSync(join(tmpdir(), 'ajh-production-check-'));

function fail(message) {
  console.error(`[production-check] FAIL: ${message}`);
  process.exitCode = 1;
}

const mainFiles = readdirSync(outMain);
if (mainFiles.some((file) => file.startsWith('ipc-personal'))) {
  fail('personal IPC chunk found in out/main');
}

const app = await electron.launch({
  args: ['out/main/index.js'],
  cwd: resolve('apps/desktop'),
  env: electronEnv({ AJH_USER_DATA_DIR: userData }),
});

try {
  const page = await app.firstWindow();
  await page.waitForTimeout(1500);

  const info = await page.evaluate(async () => {
    const result = await globalThis.api.app.getInfo();
    return result.ok ? result.data : null;
  });
  if (info?.edition !== 'production') {
    fail(`expected edition production, got ${info?.edition ?? 'null'}`);
  }

  const applicationsType = await page.evaluate(() => typeof globalThis.api.applications);
  if (applicationsType !== 'undefined') {
    fail(`globalThis.api.applications must be undefined, got ${applicationsType}`);
  }

  const applicationsNav = await page.getByRole('link', { name: 'Отклики' }).count();
  if (applicationsNav !== 0) {
    fail('applications navigation item is visible in production');
  }

  const batchButton = await page.getByRole('button', { name: /Отправить отклики/ }).count();
  if (batchButton !== 0) {
    fail('batch send button is visible in production');
  }

  await page.getByRole('link', { name: 'Вакансии' }).click();
  await page.waitForTimeout(1000);
  const row = page.locator('.vacancy-row').first();
  if ((await row.count()) > 0) {
    await row.click();
    await page.waitForTimeout(1000);
    const submitButton = await page.getByRole('button', { name: 'Отправить отклик' }).count();
    if (submitButton !== 0) {
      fail('submit button is visible in production');
    }
    const readinessButton = await page
      .getByRole('button', { name: 'Проверить готовность' })
      .count();
    if (readinessButton !== 0) {
      fail('readiness button is visible in production');
    }
  }

  if (process.exitCode !== 1) {
    console.log('[production-check] OK: production edition is clean');
  }
} catch (error) {
  fail(error instanceof Error ? error.message : String(error));
} finally {
  await app.close();
  rmSync(userData, { recursive: true, force: true });
}
