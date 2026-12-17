import type { BrowserContext, Page } from 'playwright-core';
import { createPlaywrightAutomation } from './playwright-automation';
import { BrowserError, type BrowserAutomation } from './provider';

export const NAVIGATION_TIMEOUT_MS = 45_000;

export function requireContextPage(context: BrowserContext | null): Page {
  if (!context) {
    throw new BrowserError('LAUNCH_FAILED', 'Браузер не запущен');
  }
  const page = context.pages()[0];
  if (!page) {
    throw new BrowserError('LAUNCH_FAILED', 'В браузере нет открытой страницы');
  }
  return page;
}

export async function openContextPage(context: BrowserContext | null, url: string): Promise<void> {
  if (!context) {
    throw new BrowserError('LAUNCH_FAILED', 'Браузер не запущен');
  }

  const pages = context.pages();
  const page = pages[0] ?? (await context.newPage());

  for (const extra of pages.slice(1)) {
    if (extra.url() === 'about:blank') {
      await extra.close().catch(() => undefined);
    }
  }

  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: NAVIGATION_TIMEOUT_MS });
    await page.bringToFront();
  } catch (error) {
    throw new BrowserError(
      'NAVIGATION_FAILED',
      `Страница не загрузилась: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

export async function readContextPageHtml(
  context: BrowserContext | null,
): Promise<{ html: string; url: string }> {
  const page = requireContextPage(context);
  return { html: await page.content(), url: page.url() };
}

export function createContextAutomation(
  getContext: () => BrowserContext | null,
): BrowserAutomation {
  return createPlaywrightAutomation(() => requireContextPage(getContext()));
}

export async function closeBrowserContext(
  context: BrowserContext | null,
  browserLabel: string,
): Promise<void> {
  if (!context) return;

  try {
    await context.close();
  } catch (error) {
    throw new BrowserError(
      'CLOSE_FAILED',
      `Не удалось закрыть ${browserLabel}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}
