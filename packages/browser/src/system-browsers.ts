import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { posix, win32 } from 'node:path';
import { chromium, type BrowserContext } from 'playwright-core';
import {
  closeBrowserContext,
  createContextAutomation,
  openContextPage,
  readContextPageHtml,
} from './playwright-context';
import { resolveMacAppShortcut } from './chromium-provider';
import {
  BrowserError,
  type BrowserAutomation,
  type BrowserInstallation,
  type BrowserProvider,
  type LaunchOptions,
} from './provider';

export type SystemBrowserId =
  'chrome' | 'brave' | 'edge' | 'vivaldi' | 'opera' | 'system-chromium' | 'thorium';

export interface SystemBrowserContext {
  platform: NodeJS.Platform;
  env: Record<string, string | undefined>;
  home: string;
}

export interface SystemBrowserSpec {
  readonly id: SystemBrowserId;
  readonly displayName: string;
  readonly commands: Partial<Record<'linux' | 'darwin' | 'win32', readonly string[]>>;
  readonly paths: (ctx: SystemBrowserContext) => string[];
}

function windowsProgramDirs(env: Record<string, string | undefined>): string[] {
  const dirs = [
    env['PROGRAMFILES'],
    env['ProgramFiles'],
    env['PROGRAMFILES(X86)'],
    env['ProgramFiles(x86)'],
    env['LOCALAPPDATA'],
  ].filter((value): value is string => Boolean(value && value.trim().length > 0));
  return [...new Set(dirs)];
}

function windowsSubpaths(
  env: Record<string, string | undefined>,
  relativePaths: readonly string[],
): string[] {
  const results: string[] = [];
  for (const base of windowsProgramDirs(env)) {
    for (const rel of relativePaths) {
      results.push(win32.join(base, rel));
    }
  }
  return results;
}

function darwinAppPaths(home: string, appName: string, binaryName: string): string[] {
  return [
    posix.join('/Applications', `${appName}.app`, 'Contents', 'MacOS', binaryName),
    posix.join(home, 'Applications', `${appName}.app`, 'Contents', 'MacOS', binaryName),
  ];
}

function flatpakPaths(home: string, appIds: readonly string[]): string[] {
  const paths: string[] = [];
  for (const appId of appIds) {
    paths.push(posix.join('/var/lib/flatpak/exports/bin', appId));
    paths.push(posix.join(home, '.local/share/flatpak/exports/bin', appId));
  }
  return paths;
}

export const SYSTEM_BROWSER_SPECS: Record<SystemBrowserId, SystemBrowserSpec> = {
  chrome: {
    id: 'chrome',
    displayName: 'Google Chrome',
    commands: {
      linux: ['google-chrome', 'google-chrome-stable'],
      win32: ['chrome.exe'],
    },
    paths: ({ platform, env, home }) => {
      if (platform === 'darwin') return darwinAppPaths(home, 'Google Chrome', 'Google Chrome');
      if (platform === 'win32') {
        return windowsSubpaths(env, [
          'Google\\Chrome\\Application\\chrome.exe',
          'Google\\Chrome SxS\\Application\\chrome.exe',
        ]);
      }
      return [
        '/usr/bin/google-chrome',
        '/usr/bin/google-chrome-stable',
        '/opt/google/chrome/chrome',
        ...flatpakPaths(home, ['com.google.Chrome']),
      ];
    },
  },
  brave: {
    id: 'brave',
    displayName: 'Brave',
    commands: {
      linux: ['brave-browser', 'brave-browser-stable', 'brave'],
      win32: ['brave.exe'],
    },
    paths: ({ platform, env, home }) => {
      if (platform === 'darwin') return darwinAppPaths(home, 'Brave Browser', 'Brave Browser');
      if (platform === 'win32') {
        return windowsSubpaths(env, ['BraveSoftware\\Brave-Browser\\Application\\brave.exe']);
      }
      return [
        '/usr/bin/brave-browser',
        '/usr/bin/brave-browser-stable',
        '/usr/bin/brave',
        '/opt/brave.com/brave/brave-browser',
        '/opt/brave.com/brave/brave',
        '/snap/bin/brave',
        ...flatpakPaths(home, ['com.brave.Browser']),
      ];
    },
  },
  edge: {
    id: 'edge',
    displayName: 'Microsoft Edge',
    commands: {
      linux: ['microsoft-edge', 'microsoft-edge-stable'],
      win32: ['msedge.exe'],
    },
    paths: ({ platform, env, home }) => {
      if (platform === 'darwin') return darwinAppPaths(home, 'Microsoft Edge', 'Microsoft Edge');
      if (platform === 'win32') {
        return windowsSubpaths(env, ['Microsoft\\Edge\\Application\\msedge.exe']);
      }
      return [
        '/usr/bin/microsoft-edge',
        '/usr/bin/microsoft-edge-stable',
        '/opt/microsoft/msedge/msedge',
        ...flatpakPaths(home, ['com.microsoft.Edge']),
      ];
    },
  },
  vivaldi: {
    id: 'vivaldi',
    displayName: 'Vivaldi',
    commands: {
      linux: ['vivaldi', 'vivaldi-stable'],
      win32: ['vivaldi.exe'],
    },
    paths: ({ platform, env, home }) => {
      if (platform === 'darwin') return darwinAppPaths(home, 'Vivaldi', 'Vivaldi');
      if (platform === 'win32') {
        return windowsSubpaths(env, ['Vivaldi\\Application\\vivaldi.exe']);
      }
      return [
        '/usr/bin/vivaldi',
        '/usr/bin/vivaldi-stable',
        '/opt/vivaldi/vivaldi',
        ...flatpakPaths(home, ['com.vivaldi.Vivaldi']),
      ];
    },
  },
  opera: {
    id: 'opera',
    displayName: 'Opera',
    commands: {
      linux: ['opera'],
      win32: ['opera.exe'],
    },
    paths: ({ platform, env, home }) => {
      if (platform === 'darwin') return darwinAppPaths(home, 'Opera', 'Opera');
      if (platform === 'win32') {
        return windowsSubpaths(env, ['Opera\\opera.exe', 'Programs\\Opera\\opera.exe']);
      }
      return [
        '/usr/bin/opera',
        '/usr/lib64/opera/opera',
        '/usr/lib/x86_64-linux-gnu/opera/opera',
        '/snap/bin/opera',
      ];
    },
  },
  'system-chromium': {
    id: 'system-chromium',
    displayName: 'Chromium',
    commands: {
      linux: ['chromium', 'chromium-browser', 'ungoogled-chromium'],
      win32: ['chromium.exe', 'chrome.exe'],
    },
    paths: ({ platform, env, home }) => {
      if (platform === 'darwin') return darwinAppPaths(home, 'Chromium', 'Chromium');
      if (platform === 'win32') {
        return windowsSubpaths(env, [
          'Chromium\\Application\\chrome.exe',
          'Ungoogled Chromium\\Application\\chrome.exe',
        ]);
      }
      return [
        '/usr/bin/chromium',
        '/usr/bin/chromium-browser',
        '/usr/bin/ungoogled-chromium',
        '/snap/bin/chromium',
        ...flatpakPaths(home, [
          'org.chromium.Chromium',
          'io.github.ungoogled_software.ungoogled_chromium',
        ]),
      ];
    },
  },
  thorium: {
    id: 'thorium',
    displayName: 'Thorium',
    commands: {
      linux: ['thorium-browser', 'thorium'],
      win32: ['thorium.exe'],
    },
    paths: ({ platform, env, home }) => {
      if (platform === 'darwin') return darwinAppPaths(home, 'Thorium', 'Thorium');
      if (platform === 'win32') {
        return windowsSubpaths(env, ['Thorium\\Application\\thorium.exe']);
      }
      return [
        '/usr/bin/thorium-browser',
        '/opt/chromium.org/thorium/thorium-browser',
        '/opt/thorium/thorium-browser',
      ];
    },
  },
};

export interface SystemBrowserDeps {
  platform?: NodeJS.Platform;
  env?: Record<string, string | undefined>;
  home?: string;
  existsSync?: (path: string) => boolean;
  launchPersistentContext?: typeof chromium.launchPersistentContext;
}

function pathLookupCandidates(
  spec: SystemBrowserSpec,
  platform: NodeJS.Platform,
  env: Record<string, string | undefined>,
): string[] {
  const osKey = platform === 'darwin' ? 'darwin' : platform === 'win32' ? 'win32' : 'linux';
  const commands = spec.commands[osKey] ?? [];
  const rawPath = env['PATH'] ?? env['Path'] ?? '';
  if (!rawPath || commands.length === 0) return [];

  const delimiter = platform === 'win32' ? ';' : ':';
  const pathApi = platform === 'win32' ? win32 : posix;
  const entries = rawPath.split(delimiter).filter((item) => item.trim().length > 0);
  const candidates: string[] = [];

  for (const dir of entries) {
    for (const command of commands) {
      candidates.push(pathApi.join(dir, command));
    }
  }
  return candidates;
}

export function resolveSystemBrowserExecutable(
  id: SystemBrowserId,
  deps: SystemBrowserDeps = {},
): string | null {
  const spec = SYSTEM_BROWSER_SPECS[id];
  const platform = deps.platform ?? process.platform;
  const env = deps.env ?? process.env;
  const home = deps.home ?? homedir();
  const exists = deps.existsSync ?? existsSync;

  const candidates = [
    ...spec.paths({ platform, env, home }),
    ...pathLookupCandidates(spec, platform, env),
  ];

  for (const candidate of candidates) {
    if (exists(candidate)) return candidate;
  }
  return null;
}

function installDirForExecutable(executablePath: string, platform: NodeJS.Platform): string {
  if (platform === 'darwin') {
    const bundle = resolveMacAppShortcut(executablePath, platform);
    return bundle.endsWith('.app') ? posix.dirname(bundle) : posix.dirname(executablePath);
  }
  const pathApi = platform === 'win32' ? win32 : posix;
  return pathApi.dirname(executablePath);
}

/**
 * Провайдер системного браузера на базе Chromium (Chrome, Brave, Edge, Vivaldi,
 * Opera, системный Chromium, Thorium). Не требует скачивания отдельного движка.
 */
export class SystemChromiumProvider implements BrowserProvider {
  readonly id: SystemBrowserId;

  private context: BrowserContext | null = null;
  private readonly spec: SystemBrowserSpec;
  private readonly deps: SystemBrowserDeps;
  private readonly platform: NodeJS.Platform;
  private readonly launchFn: typeof chromium.launchPersistentContext;

  constructor(id: SystemBrowserId, deps: SystemBrowserDeps = {}) {
    this.id = id;
    this.spec = SYSTEM_BROWSER_SPECS[id];
    this.deps = deps;
    this.platform = deps.platform ?? process.platform;
    this.launchFn = deps.launchPersistentContext ?? chromium.launchPersistentContext.bind(chromium);
  }

  async getInstallation(): Promise<BrowserInstallation> {
    const executablePath = resolveSystemBrowserExecutable(this.id, this.deps);
    if (!executablePath) {
      return { installed: false, version: null, installDir: '' };
    }

    return {
      installed: true,
      version: this.spec.displayName,
      installDir: installDirForExecutable(executablePath, this.platform),
    };
  }

  async install(): Promise<BrowserInstallation> {
    const installation = await this.getInstallation();
    if (!installation.installed) {
      throw new BrowserError(
        'INSTALL_FAILED',
        `${this.spec.displayName} не найден в системе. Установите ${this.spec.displayName} и повторите проверку.`,
      );
    }
    return installation;
  }

  async removeInstallation(): Promise<void> {
    throw new BrowserError(
      'REMOVE_FAILED',
      'Системный браузер нельзя удалить из приложения — удалите его средствами ОС',
    );
  }

  async getShortcutTarget(): Promise<string | null> {
    const executablePath = resolveSystemBrowserExecutable(this.id, this.deps);
    if (!executablePath) return null;
    return resolveMacAppShortcut(executablePath, this.platform);
  }

  async launch(options: LaunchOptions & { profilePath: string }): Promise<void> {
    if (this.context) return;

    const executablePath = resolveSystemBrowserExecutable(this.id, this.deps);
    if (!executablePath) {
      throw new BrowserError('NOT_INSTALLED', `${this.spec.displayName} не найден в системе`);
    }

    try {
      const context = await this.launchFn(options.profilePath, {
        executablePath,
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
