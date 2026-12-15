import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { basename, dirname, join } from 'node:path';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { createPlaywrightAutomation } from './playwright-automation';
import {
  BrowserError,
  type BrowserAutomation,
  type BrowserInstallation,
  type BrowserProvider,
  type LaunchOptions,
} from './provider';

const require = createRequire(import.meta.url);
const NAVIGATION_TIMEOUT_MS = 45_000;

function chromiumVersion(executablePath: string): string {
  return /chromium-([^/\\]+)/i.exec(executablePath)?.[1] ?? 'Chromium';
}

function chromiumRoot(executablePath: string): string {
  let current = dirname(executablePath);
  for (;;) {
    if (/^chromium-/i.test(basename(current))) return current;
    const parent = dirname(current);
    if (parent === current) return dirname(executablePath);
    current = parent;
  }
}

function shortcutTarget(executablePath: string): string {
  if (process.platform !== 'darwin') return executablePath;
  let current = dirname(executablePath);
  for (;;) {
    if (current.endsWith('.app')) return current;
    const parent = dirname(current);
    if (parent === current) return executablePath;
    current = parent;
  }
}

/**
 * Официальный Chromium из Playwright.
 *
 * Движок используется как альтернатива Camoufox: он проще по поддержке и
 * обновлениям, но чаще определяется anti-bot защитой. Camoufox остаётся
 * выбором по умолчанию.
 */
export class ChromiumProvider implements BrowserProvider {
  readonly id = 'chromium';

  private context: BrowserContext | null = null;

  async getInstallation(): Promise<BrowserInstallation> {
    const executablePath = chromium.executablePath();
    const installed = existsSync(executablePath);
    return {
      installed,
      version: installed ? `Chromium ${chromiumVersion(executablePath)}` : null,
      installDir: chromiumRoot(executablePath),
    };
  }

  async removeInstallation(): Promise<void> {
    const executablePath = chromium.executablePath();
    const root = chromiumRoot(executablePath);
    await rm(root, { recursive: true, force: true });
    const revision = /^chromium-(.+)$/i.exec(basename(root))?.[1];
    if (revision) {
      await rm(join(dirname(root), `chromium_headless_shell-${revision}`), {
        recursive: true,
        force: true,
      });
    }
  }

  async getShortcutTarget(): Promise<string | null> {
    const executablePath = chromium.executablePath();
    return existsSync(executablePath) ? shortcutTarget(executablePath) : null;
  }

  async install(): Promise<BrowserInstallation> {
    const cliPath = join(dirname(require.resolve('playwright-core/package.json')), 'cli.js');

    await new Promise<void>((resolve, reject) => {
      const child = spawn(process.execPath, [cliPath, 'install', 'chromium'], {
        stdio: 'ignore',
        // В Electron process.execPath — это сам Electron. С этой переменной он
        // запускается как Node.js и может выполнить CLI Playwright.
        env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
      });
      child.on('error', (error) => {
        reject(new Error(`Не удалось запустить установку Chromium: ${error.message}`));
      });
      child.on('exit', (code) => {
        if (code === 0) resolve();
        else reject(new Error(`Установка Chromium завершилась с кодом ${code ?? 'unknown'}`));
      });
    });

    const installation = await this.getInstallation();
    if (!installation.installed) {
      throw new BrowserError('INSTALL_FAILED', 'Chromium не установился');
    }
    return installation;
  }

  async launch(options: LaunchOptions & { profilePath: string }): Promise<void> {
    if (this.context) return;

    try {
      const context = await chromium.launchPersistentContext(options.profilePath, {
        headless: options.headless,
      });
      this.context = context;
      context.on('close', () => {
        if (this.context === context) this.context = null;
      });
    } catch (error) {
      this.context = null;
      throw new BrowserError(
        'LAUNCH_FAILED',
        `Не удалось запустить Chromium: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  async openPage(url: string): Promise<void> {
    const context = this.context;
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

  async getPageHtml(): Promise<{ html: string; url: string }> {
    const page = this.requirePage();
    return { html: await page.content(), url: page.url() };
  }

  getAutomation(): BrowserAutomation {
    return createPlaywrightAutomation(() => this.requirePage());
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
        `Не удалось закрыть Chromium: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  isRunning(): boolean {
    return this.context !== null;
  }
}
