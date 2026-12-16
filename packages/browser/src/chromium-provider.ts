import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { basename, dirname, join } from 'node:path';
import { chromium, firefox, type BrowserContext, type BrowserType } from 'playwright-core';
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

const require = createRequire(import.meta.url);

export interface PlaywrightManagedSpec {
  readonly id: 'chromium' | 'firefox';
  readonly displayName: string;
  readonly installTarget: 'chromium' | 'firefox';
  readonly rootPrefix: string;
  readonly browserType: Pick<BrowserType, 'executablePath' | 'launchPersistentContext'>;
  readonly extraRemoveDirs?: (revision: string) => string[];
}

export interface PlaywrightManagedDeps {
  existsSync?: (path: string) => boolean;
  rm?: typeof rm;
  installCli?: (target: string) => Promise<void>;
  platform?: NodeJS.Platform;
  browserType?: Pick<BrowserType, 'executablePath' | 'launchPersistentContext'>;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function extractPlaywrightVersion(
  executablePath: string,
  rootPrefix: string,
  fallback: string,
): string {
  const pattern = new RegExp(`${escapeRegExp(rootPrefix)}([^/\\\\]+)`, 'i');
  return pattern.exec(executablePath)?.[1] ?? fallback;
}

function resolveInstallRoot(executablePath: string, rootPrefix: string): string {
  const prefixPattern = new RegExp(`^${escapeRegExp(rootPrefix)}`, 'i');
  let current = dirname(executablePath);
  for (;;) {
    if (prefixPattern.test(basename(current))) return current;
    const parent = dirname(current);
    if (parent === current) return dirname(executablePath);
    current = parent;
  }
}

export function resolveMacAppShortcut(executablePath: string, platform: NodeJS.Platform): string {
  if (platform !== 'darwin') return executablePath;
  let current = dirname(executablePath);
  for (;;) {
    if (current.endsWith('.app')) return current;
    const parent = dirname(current);
    if (parent === current) return executablePath;
    current = parent;
  }
}

async function runPlaywrightInstallCli(target: string): Promise<void> {
  const cliPath = join(dirname(require.resolve('playwright-core/package.json')), 'cli.js');

  await new Promise<void>((resolve, reject) => {
    const child = spawn(process.execPath, [cliPath, 'install', target], {
      stdio: 'ignore',
      // В Electron process.execPath — это сам Electron. С этой переменной он
      // запускается как Node.js и может выполнить CLI Playwright.
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
    });
    child.on('error', (error) => {
      reject(new Error(`Не удалось запустить установку ${target}: ${error.message}`));
    });
    child.on('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`Установка ${target} завершилась с кодом ${code ?? 'unknown'}`));
    });
  });
}

/**
 * Управляемый браузер из Playwright (официальный Chromium или Playwright Firefox).
 *
 * Движки используются как альтернатива Camoufox: проще по поддержке и
 * обновлениям, но чаще определяются anti-bot защитой. Camoufox остаётся
 * выбором по умолчанию.
 */
export class PlaywrightManagedProvider implements BrowserProvider {
  readonly id: PlaywrightManagedSpec['id'];

  private context: BrowserContext | null = null;
  private readonly spec: PlaywrightManagedSpec;
  private readonly existsFn: (path: string) => boolean;
  private readonly rmFn: typeof rm;
  private readonly installCliFn: (target: string) => Promise<void>;
  private readonly platform: NodeJS.Platform;
  private readonly browserType: Pick<BrowserType, 'executablePath' | 'launchPersistentContext'>;

  constructor(spec: PlaywrightManagedSpec, deps: PlaywrightManagedDeps = {}) {
    this.id = spec.id;
    this.spec = spec;
    this.existsFn = deps.existsSync ?? existsSync;
    this.rmFn = deps.rm ?? rm;
    this.installCliFn = deps.installCli ?? runPlaywrightInstallCli;
    this.platform = deps.platform ?? process.platform;
    this.browserType = deps.browserType ?? spec.browserType;
  }

  async getInstallation(): Promise<BrowserInstallation> {
    const executablePath = this.browserType.executablePath();
    const installed = this.existsFn(executablePath);
    return {
      installed,
      version: installed
        ? `${this.spec.displayName} ${extractPlaywrightVersion(
            executablePath,
            this.spec.rootPrefix,
            this.spec.displayName,
          )}`
        : null,
      installDir: resolveInstallRoot(executablePath, this.spec.rootPrefix),
    };
  }

  async removeInstallation(): Promise<void> {
    const executablePath = this.browserType.executablePath();
    const root = resolveInstallRoot(executablePath, this.spec.rootPrefix);
    await this.rmFn(root, { recursive: true, force: true });

    const revPattern = new RegExp(`^${escapeRegExp(this.spec.rootPrefix)}(.+)$`, 'i');
    const revision = revPattern.exec(basename(root))?.[1];
    if (revision && this.spec.extraRemoveDirs) {
      for (const extraDir of this.spec.extraRemoveDirs(revision)) {
        await this.rmFn(join(dirname(root), extraDir), { recursive: true, force: true });
      }
    }
  }

  async getShortcutTarget(): Promise<string | null> {
    const executablePath = this.browserType.executablePath();
    return this.existsFn(executablePath)
      ? resolveMacAppShortcut(executablePath, this.platform)
      : null;
  }

  async install(): Promise<BrowserInstallation> {
    await this.installCliFn(this.spec.installTarget);

    const installation = await this.getInstallation();
    if (!installation.installed) {
      throw new BrowserError('INSTALL_FAILED', `${this.spec.displayName} не установился`);
    }
    return installation;
  }

  async launch(options: LaunchOptions & { profilePath: string }): Promise<void> {
    if (this.context) return;

    try {
      const context = await this.browserType.launchPersistentContext(options.profilePath, {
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
        `Не удалось запустить ${this.spec.displayName}: ${error instanceof Error ? error.message : String(error)}`,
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
    await closeBrowserContext(context, this.spec.displayName);
  }

  isRunning(): boolean {
    return this.context !== null;
  }
}

export class ChromiumProvider extends PlaywrightManagedProvider {
  constructor(deps: PlaywrightManagedDeps = {}) {
    super(
      {
        id: 'chromium',
        displayName: 'Chromium',
        installTarget: 'chromium',
        rootPrefix: 'chromium-',
        browserType: chromium,
        extraRemoveDirs: (revision) => [`chromium_headless_shell-${revision}`],
      },
      deps,
    );
  }
}

export class FirefoxProvider extends PlaywrightManagedProvider {
  constructor(deps: PlaywrightManagedDeps = {}) {
    super(
      {
        id: 'firefox',
        displayName: 'Firefox',
        installTarget: 'firefox',
        rootPrefix: 'firefox-',
        browserType: firefox,
      },
      deps,
    );
  }
}
