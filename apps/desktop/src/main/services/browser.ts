import { join } from 'node:path';
import { app } from 'electron';
import {
  BrowserManager,
  CamoufoxProvider,
  ChromiumProvider,
  type BrowserAutomation,
  type BrowserProvider,
} from '@ai-vacancy-hunter/browser';
import type { BrowserEngine } from '@ai-vacancy-hunter/domain';
import type { BrowserStatus } from '@shared/contracts';
import { HandlerError } from '../errors';
import { getBrowserSettings } from './settings';
import { getSources } from './sources';

let manager: BrowserManager | undefined;
let managerEngine: BrowserEngine | undefined;

function createProvider(engine: BrowserEngine): BrowserProvider {
  return engine === 'chromium' ? new ChromiumProvider() : new CamoufoxProvider();
}

function profilePathFor(engine: BrowserEngine): string {
  // Camoufox сохраняет исторический путь default, чтобы не потерять вход.
  const profileName = engine === 'camoufox' ? 'default' : engine;
  return join(app.getPath('userData'), 'browser-profiles', profileName);
}

async function getBrowserManager(): Promise<BrowserManager> {
  const settings = await getBrowserSettings();
  if (manager && managerEngine === settings.engine) return manager;

  // Смена движка не должна оставлять запущенный старый браузер с тем же
  // профилем: закрываем его и создаём менеджер для нового движка.
  if (manager?.isRunning()) {
    await manager.close().catch(() => undefined);
  }

  manager = new BrowserManager(createProvider(settings.engine), profilePathFor(settings.engine));
  managerEngine = settings.engine;
  return manager;
}

export async function getBrowserStatus(): Promise<BrowserStatus> {
  return (await getBrowserManager()).getStatus();
}

export async function installBrowser(): Promise<BrowserStatus> {
  return (await getBrowserManager()).install();
}

/** HTML страницы из профиля выбранного браузера — с cookies и авторизацией. */
export async function readBrowserPage(
  url: string,
  options?: { headless?: boolean },
): Promise<{ html: string; url: string }> {
  const settings = await getBrowserSettings();
  return (await getBrowserManager()).readPage(url, {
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
  if (!manager) {
    throw new HandlerError('UNAVAILABLE', 'Браузер ещё не запущен');
  }
  return manager.getAutomation();
}

export async function openBrowser(url: string): Promise<BrowserStatus> {
  const settings = await getBrowserSettings();
  return (await getBrowserManager()).open(url, { headless: settings.headless });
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
  return (manager ?? (await getBrowserManager())).close();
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
