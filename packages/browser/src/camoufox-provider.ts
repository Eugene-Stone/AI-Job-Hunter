import type * as CamoufoxNamespace from 'camoufox';
import type { BrowserContext, Page } from 'playwright-core';
import {
  BrowserError,
  type BrowserAutomation,
  type BrowserFilePayload,
  type BrowserInstallation,
  type BrowserProvider,
  type BrowserSelectOption,
  type LaunchOptions,
} from './provider';

type CamoufoxModule = typeof CamoufoxNamespace;

const NAVIGATION_TIMEOUT_MS = 45_000;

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
    const context = this.context;
    if (!context) {
      throw new BrowserError('LAUNCH_FAILED', 'Браузер не запущен');
    }

    // Persistent context от Camoufox уже содержит стартовую пустую страницу.
    // Переиспользуем её, иначе Firefox показывает второе окно на каждый open.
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

  async getPageHtml(): Promise<{ html: string; url: string }> {
    const context = this.context;
    if (!context) {
      throw new BrowserError('LAUNCH_FAILED', 'Браузер не запущен');
    }

    const pages = context.pages();
    const page = pages[0];
    if (!page) {
      throw new BrowserError('LAUNCH_FAILED', 'В браузере нет открытой страницы');
    }

    return { html: await page.content(), url: page.url() };
  }

  getAutomation(): BrowserAutomation {
    const page = (): ReturnType<typeof this.requirePage> => this.requirePage();

    return {
      waitFor: async (selector: string, timeoutMs = 15_000): Promise<void> => {
        await page().waitForSelector(selector, { state: 'visible', timeout: timeoutMs });
      },
      isVisible: async (selector: string): Promise<boolean> => {
        const element = await page().$(selector);
        return element ? element.isVisible() : false;
      },
      isChecked: async (selector: string): Promise<boolean> => {
        return page().isChecked(selector);
      },
      click: async (selector: string): Promise<void> => {
        await page().click(selector);
      },
      fill: async (selector: string, value: string): Promise<void> => {
        await page().fill(selector, value);
      },
      press: async (selector: string, key: string): Promise<void> => {
        await page().press(selector, key);
      },
      setInputFiles: async (
        selector: string,
        files: string | string[] | BrowserFilePayload | BrowserFilePayload[],
      ): Promise<void> => {
        await page().setInputFiles(selector, files);
      },
      getSelectOptions: async (selector: string): Promise<BrowserSelectOption[]> => {
        return page().$$eval(`${selector} option`, (options) =>
          options.map((option) => ({
            value: (option as unknown as { value: string }).value,
            label: ((option as unknown as { textContent: string | null }).textContent ?? '').trim(),
          })),
        );
      },
      selectOption: async (selector: string, value: string): Promise<void> => {
        await page().selectOption(selector, value);
      },
      screenshot: async (path: string): Promise<void> => {
        // JPEG заметно меньше PNG: для отладочных снимков качества 70 достаточно.
        if (/\.jpe?g$/i.test(path)) {
          await page().screenshot({ path, type: 'jpeg', quality: 70, fullPage: true });
        } else {
          await page().screenshot({ path, fullPage: true });
        }
      },
      content: async () => page().content(),
      url: async () => page().url(),
      scrollToBottom: async (): Promise<void> => {
        // Прокручиваем по шагам, а не прыгаем в конец: Robota.ua (и другие
        // сайты с intersection observer) рендерят ленивые карточки только
        // когда те проходят через видимую область. Прыжок вниз пропускает
        // промежуточные карточки, и в HTML попадает лишь часть списка.
        for (let step = 0; step < 400; step += 1) {
          const metrics = (await page().evaluate(
            '({ y: window.scrollY, height: document.body.scrollHeight, viewport: window.innerHeight })',
          )) as { y: number; height: number; viewport: number };
          if (metrics.y + metrics.viewport >= metrics.height - 2) break;
          await page().evaluate('window.scrollBy(0, 600)');
          await new Promise((resolve) => setTimeout(resolve, 120));
        }
      },
    };
  }

  private requirePage(): Page {
    const context = this.context;
    if (!context) {
      throw new BrowserError('LAUNCH_FAILED', 'Браузер не запущен');
    }
    const page = context.pages()[0];
    if (!page) {
      throw new BrowserError('LAUNCH_FAILED', 'В браузере нет открытой страницы');
    }
    return page;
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

  /** Для диагностики и интеграционных тестов: сколько страниц открыто в одном окне. */
  getPageCount(): number {
    return this.context?.pages().length ?? 0;
  }
}
