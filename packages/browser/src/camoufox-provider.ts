import type * as CamoufoxNamespace from 'camoufox';
import type { BrowserContext } from 'playwright-core';
import {
  BrowserError,
  type BrowserInstallation,
  type BrowserProvider,
  type LaunchOptions,
} from './provider';

type CamoufoxModule = typeof CamoufoxNamespace;

const NAVIGATION_TIMEOUT_MS = 45_000;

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

  async launch(options: LaunchOptions & { profilePath: string }): Promise<void> {
    if (this.context) return;

    const module = await this.loadModule();

    try {
      const context = await module.Camoufox({
        persistent_context: true,
        user_data_dir: options.profilePath,
        headless: options.headless,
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
    const context = this.context;
    if (!context) {
      throw new BrowserError('LAUNCH_FAILED', 'Браузер не запущен');
    }

    const page = await context.newPage();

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

  async close(): Promise<void> {
    const context = this.context;
    this.context = null;
    if (!context) return;

    try {
      await context.close();
    } catch (error) {
      throw new BrowserError(
        'CLOSE_FAILED',
        `Не удалось закрыть браузер: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  isRunning(): boolean {
    return this.context !== null;
  }
}
