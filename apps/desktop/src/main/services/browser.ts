import { join } from 'node:path';
import { app } from 'electron';
import { BrowserManager, CamoufoxProvider, type BrowserAutomation } from '@ai-job-hunter/browser';
import type { BrowserStatus } from '@shared/contracts';
import { HandlerError } from '../errors';
import { getBrowserSettings } from './settings';
import { getSources } from './sources';

let manager: BrowserManager | undefined;

function getBrowserManager(): BrowserManager {
  manager ??= new BrowserManager(
    new CamoufoxProvider(),
    // Профиль браузера — только в userData, никогда в репозитории.
    join(app.getPath('userData'), 'browser-profiles', 'default'),
  );
  return manager;
}

export async function getBrowserStatus(): Promise<BrowserStatus> {
  return getBrowserManager().getStatus();
}

export async function installBrowser(): Promise<BrowserStatus> {
  return getBrowserManager().install();
}

/** HTML страницы из профиля Camoufox — с cookies и авторизацией пользователя. */
export async function readBrowserPage(
  url: string,
  options?: { headless?: boolean },
): Promise<{ html: string; url: string }> {
  const settings = await getBrowserSettings();
  return getBrowserManager().readPage(url, {
    headless: options?.headless ?? settings.headless,
  });
}

/**
 * Фоновые проверки по умолчанию headless. В режиме отладки пользователь может
 * включить видимое окно, чтобы наблюдать за работой адаптера.
 */
export async function backgroundHeadless(): Promise<boolean> {
  const settings = await getBrowserSettings();
  return !settings.showBackgroundWindow;
}

export function getBrowserAutomation(): BrowserAutomation {
  return getBrowserManager().getAutomation();
}

export async function openBrowser(url: string): Promise<BrowserStatus> {
  const settings = await getBrowserSettings();
  return getBrowserManager().open(url, { headless: settings.headless });
}

/** Открывает первый включённый источник — удобная точка входа для логина. */
export async function openFirstSourceInBrowser(): Promise<BrowserStatus> {
  const sources = await getSources();
  const first = sources.find((source) => source.enabled);

  if (!first) {
    throw new HandlerError('NOT_FOUND', 'Нет включённых источников для входа');
  }

  const origin = new URL(first.searchUrl).origin;
  return openBrowser(`${origin}/`);
}

export async function closeBrowser(): Promise<BrowserStatus> {
  return getBrowserManager().close();
}

export function isBrowserRunning(): boolean {
  return manager?.isRunning() ?? false;
}

/** Вызывается при выходе: закрывает Firefox и освобождает профиль. */
export async function closeBrowserOnQuit(): Promise<void> {
  if (manager?.isRunning()) {
    await manager.close();
  }
}
