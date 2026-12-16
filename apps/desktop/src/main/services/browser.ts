import { existsSync } from 'node:fs';
import { lstat, mkdir, readdir, readlink, rm, symlink, unlink } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { app, shell } from 'electron';
import {
  BrowserManager,
  CamoufoxProvider,
  ChromiumProvider,
  FirefoxProvider,
  SystemChromiumProvider,
  type BrowserAutomation,
  type BrowserProvider,
} from '@ai-vacancy-hunter/browser';
import { clearBrowserNotRunningErrors } from '@ai-vacancy-hunter/database';
import {
  isSystemChromiumEngine,
  type BrowserEngine,
  type ManagedBrowserEngine,
} from '@ai-vacancy-hunter/domain';
import type { BrowserStatus } from '@shared/contracts';
import { HandlerError } from '../errors';
import { logger } from '../logger';
import { getBrowserSettings } from './settings';
import { getDatabase } from './database';
import { getSources } from './sources';

const BROWSER_SHORTCUT_NAME = 'AI Vacancy Hunter Browser';

function macShortcutDirs(): string[] {
  return [join('/', 'Applications'), join(app.getPath('home'), 'Applications')];
}

function macShortcutPath(directory: string): string {
  return join(directory, `${BROWSER_SHORTCUT_NAME}.app`);
}

function windowsShortcutPath(): string {
  return join(
    app.getPath('appData'),
    'Microsoft',
    'Windows',
    'Start Menu',
    'Programs',
    `${BROWSER_SHORTCUT_NAME}.lnk`,
  );
}

async function removeMacShortcutLink(directory: string): Promise<void> {
  const link = macShortcutPath(directory);
  try {
    const info = await lstat(link);
    if (info.isSymbolicLink()) await unlink(link);
  } catch {
    // Ссылки нет — ничего удалять не нужно.
  }
}

async function createMacShortcutIn(directory: string, target: string): Promise<boolean> {
  try {
    await mkdir(directory, { recursive: true });
    const link = macShortcutPath(directory);
    try {
      const info = await lstat(link);
      if (!info.isSymbolicLink()) return false;
      if ((await readlink(link)) === target) return true;
      await unlink(link);
    } catch {
      // Ссылки ещё нет — создадим новую.
    }
    await symlink(target, link, 'dir');
    return true;
  } catch {
    // Нет прав на запись в эту папку — пробуем следующий вариант.
    return false;
  }
}

async function ensureBrowserShortcut(target: string): Promise<void> {
  if (process.platform === 'darwin') {
    const directories = macShortcutDirs();
    for (const [index, directory] of directories.entries()) {
      if (await createMacShortcutIn(directory, target)) {
        // Убираем старую ссылку из менее приоритетной папки, чтобы не было дублей.
        for (const extra of directories.slice(index + 1)) {
          await removeMacShortcutLink(extra);
        }
        return;
      }
    }
    throw new Error('Не удалось создать ярлык браузера в Applications');
  }
  if (process.platform === 'win32') {
    const link = windowsShortcutPath();
    await mkdir(dirname(link), { recursive: true });
    const created = shell.writeShortcutLink(link, 'replace', {
      target,
      description: BROWSER_SHORTCUT_NAME,
    });
    if (!created) throw new Error('Не удалось создать ярлык в меню «Пуск»');
  }
}

async function removeBrowserShortcut(): Promise<void> {
  try {
    if (process.platform === 'darwin') {
      for (const directory of macShortcutDirs()) {
        await removeMacShortcutLink(directory);
      }
    } else if (process.platform === 'win32') {
      await rm(windowsShortcutPath(), { force: true });
    }
  } catch {
    // Ярлыка нет — ничего удалять не нужно.
  }
}

export async function syncBrowserShortcut(): Promise<void> {
  try {
    const status = await getBrowserStatus();
    if (!status.installed) {
      await removeBrowserShortcut();
      return;
    }
    const target = await (await getBrowserManager()).getShortcutTarget();
    if (target) await ensureBrowserShortcut(target);
  } catch (error) {
    logger.warn('browser shortcut sync failed', {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

async function directorySize(directory: string): Promise<number> {
  try {
    const entries = await readdir(directory, { withFileTypes: true });
    let total = 0;
    for (const entry of entries) {
      const fullPath = join(directory, entry.name);
      if (entry.isDirectory()) {
        total += await directorySize(fullPath);
      } else if (entry.isFile()) {
        try {
          total += (await lstat(fullPath)).size;
        } catch {
          // Файл мог исчезнуть во время подсчёта.
        }
      }
    }
    return total;
  } catch {
    return 0;
  }
}

let manager: BrowserManager | undefined;
let managerEngine: BrowserEngine | undefined;

const MANAGED_PROVIDER_FACTORIES: Record<ManagedBrowserEngine, () => BrowserProvider> = {
  camoufox: () => new CamoufoxProvider(),
  chromium: () => new ChromiumProvider(),
  firefox: () => new FirefoxProvider(),
};

function createProvider(engine: BrowserEngine): BrowserProvider {
  if (isSystemChromiumEngine(engine)) {
    return new SystemChromiumProvider(engine);
  }
  return MANAGED_PROVIDER_FACTORIES[engine]();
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
  const status = await (await getBrowserManager()).install();
  await syncBrowserShortcut();
  return status;
}

export async function openBrowserFolder(): Promise<{ opened: boolean; message?: string }> {
  const status = await getBrowserStatus();
  if (!status.installDir || !existsSync(status.installDir)) {
    return { opened: false, message: 'Каталог браузера не найден' };
  }
  const error = await shell.openPath(status.installDir);
  return error ? { opened: false, message: error } : { opened: true };
}

export async function getBrowserStorageInfo(): Promise<{
  installDir: string;
  sizeBytes: number;
}> {
  const settings = await getBrowserSettings();
  const status = await getBrowserStatus();
  if (
    isSystemChromiumEngine(settings.engine) ||
    !status.installed ||
    !status.installDir ||
    !existsSync(status.installDir)
  ) {
    return { installDir: status.installDir, sizeBytes: 0 };
  }
  return { installDir: status.installDir, sizeBytes: await directorySize(status.installDir) };
}

export async function removeBrowser(deleteProfile: boolean): Promise<BrowserStatus> {
  const manager = await getBrowserManager();
  await manager.remove();
  await removeBrowserShortcut();
  if (deleteProfile) {
    await rm(join(app.getPath('userData'), 'browser-profiles'), {
      recursive: true,
      force: true,
    });
  }
  return manager.getStatus();
}

/** HTML страницы из профиля выбранного браузера — с cookies и авторизацией. */
export async function readBrowserPage(
  url: string,
  options?: { headless?: boolean },
): Promise<{ html: string; url: string }> {
  const settings = await getBrowserSettings();
  const page = await (
    await getBrowserManager()
  ).readPage(url, {
    headless: options?.headless ?? settings.headless,
  });
  await clearBrowserNotRunningErrors(getDatabase().db);
  return page;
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
  const status = await (await getBrowserManager()).open(url, { headless: settings.headless });
  await clearBrowserNotRunningErrors(getDatabase().db);
  return status;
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
