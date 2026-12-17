import { existsSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import type * as CamoufoxNamespace from 'camoufox';
import type { BrowserContext } from 'playwright-core';
import {
  closeBrowserContext,
  createContextAutomation,
  openContextPage,
  readContextPageHtml,
} from './playwright-context';
import {
  BrowserError,
  type BrowserAutomation,
  type BrowserInstallation,
  type BrowserProvider,
  type LaunchOptions,
} from './provider';

type CamoufoxModule = typeof CamoufoxNamespace;

/**
 * Camoufox по умолчанию может «представляться» другой ОС. Тогда браузер ожидает
 * набор шрифтов той ОС, которых на хосте нет, и некоторые сайты отрисовываются
 * иконными/случайными глифами. Привязка к реальной ОС — не маскировка ради обхода
 * защит, а совместимость: шрифты и платформа соответствуют хосту.
 */
function hostOs(): 'macos' | 'windows' | 'linux' {
  if (process.platform === 'darwin') return 'macos';
  if (process.platform === 'win32') return 'windows';
  return 'linux';
}

/**
 * Camoufox-провайдер.
 *
 * Сознательно не передаём опции маскировки/обхода: geoip, proxy, fingerprint_preset,
 * os, humanize, disable_coop. Используем только persistent profile и режим окна.
 * Пакет camoufox — ESM-only, поэтому загружается динамическим import().
 */
export class CamoufoxProvider implements BrowserProvider {
  readonly id = 'camoufox';

  private context: BrowserContext | null = null;
  private modulePromise: Promise<CamoufoxModule> | null = null;

  private loadModule(): Promise<CamoufoxModule> {
    this.modulePromise ??= import('camoufox');
    return this.modulePromise;
  }

  async getInstallation(): Promise<BrowserInstallation> {
    const module = await this.loadModule();

    try {
      const version = module.installedVerStr() || null;
      return {
        installed: Boolean(version),
        version,
        installDir: module.INSTALL_DIR,
      };
    } catch {
      return { installed: false, version: null, installDir: module.INSTALL_DIR };
    }
  }

  async install(): Promise<BrowserInstallation> {
    const module = await this.loadModule();

    try {
      const fetcher = await new module.CamoufoxFetcher().init();
      await fetcher.install(false);
    } catch (error) {
      throw new BrowserError(
        'INSTALL_FAILED',
        `Не удалось установить браузер: ${error instanceof Error ? error.message : String(error)}`,
      );
    }

    const installation = await this.getInstallation();
    if (!installation.installed) {
      throw new BrowserError('INSTALL_FAILED', 'Браузер не установлен после завершения загрузки');
    }

    return installation;
  }

  async removeInstallation(): Promise<void> {
    const module = await this.loadModule();
    await rm(module.INSTALL_DIR, { recursive: true, force: true });
  }

  async getShortcutTarget(): Promise<string | null> {
    const module = await this.loadModule();
    try {
      const installed = module.listInstalled();
      const active = installed.find((version) => version.isActive) ?? installed[0];
      if (!active) return null;
      if (process.platform === 'darwin') {
        const appPath = join(active.path, 'Camoufox.app');
        return existsSync(appPath) ? appPath : null;
      }
      const executable = join(
        active.path,
        process.platform === 'win32' ? 'camoufox.exe' : 'camoufox-bin',
      );
      return existsSync(executable) ? executable : null;
    } catch {
      return null;
    }
  }

  async launch(options: LaunchOptions & { profilePath: string }): Promise<void> {
    if (this.context) return;

    const module = await this.loadModule();

    try {
      const context = await module.Camoufox({
        persistent_context: true,
        user_data_dir: options.profilePath,
        headless: options.headless,
        os: hostOs(),
      });
      this.context = context;
      // Если пользователь закрыл окно вручную, контекст должен считаться закрытым.
      context.on('close', () => {
        if (this.context === context) {
          this.context = null;
        }
      });
    } catch (error) {
      this.context = null;
      throw new BrowserError(
        'LAUNCH_FAILED',
        `Не удалось запустить браузер: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  async openPage(url: string): Promise<void> {
    await openContextPage(this.context, url);
  }

  async getPageHtml(): Promise<{ html: string; url: string }> {
    return readContextPageHtml(this.context);
  }

  getAutomation(): BrowserAutomation {
    return createContextAutomation(() => this.context);
  }

  async close(): Promise<void> {
    const context = this.context;
    this.context = null;
    await closeBrowserContext(context, 'браузер');
  }

  isRunning(): boolean {
    return this.context !== null;
  }

  /** Для диагностики и интеграционных тестов: сколько страниц открыто в одном окне. */
  getPageCount(): number {
    return this.context?.pages().length ?? 0;
  }
}
