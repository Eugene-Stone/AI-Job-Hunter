import type { BrowserContext, Page } from 'playwright-core';
import { describe, expect, it, vi } from 'vitest';
import { BrowserManager } from './manager';
import { BrowserError } from './provider';
import {
  resolveSystemBrowserExecutable,
  SYSTEM_BROWSER_SPECS,
  SystemChromiumProvider,
  type SystemBrowserId,
} from './system-browsers';

const ALL_SYSTEM_BROWSERS: SystemBrowserId[] = [
  'chrome',
  'brave',
  'edge',
  'vivaldi',
  'opera',
  'system-chromium',
  'thorium',
];

function createFakePage(initialUrl = 'about:blank', html = '<html><body>ok</body></html>') {
  let currentUrl = initialUrl;
  const page = {
    url: vi.fn(() => currentUrl),
    goto: vi.fn(async (url: string) => {
      currentUrl = url;
    }),
    bringToFront: vi.fn(async () => undefined),
    content: vi.fn(async () => html),
    close: vi.fn(async () => undefined),
  };
  return page as unknown as Page & {
    goto: ReturnType<typeof vi.fn>;
    bringToFront: ReturnType<typeof vi.fn>;
    close: ReturnType<typeof vi.fn>;
  };
}

function createFakeContext(pages: Page[]) {
  const listeners = new Map<string, Array<() => void>>();
  const context = {
    pages: vi.fn(() => pages),
    newPage: vi.fn(async () => {
      const next = createFakePage();
      pages.push(next);
      return next;
    }),
    close: vi.fn(async () => {
      for (const listener of listeners.get('close') ?? []) {
        listener();
      }
    }),
    on: vi.fn((event: string, listener: () => void) => {
      const existing = listeners.get(event) ?? [];
      existing.push(listener);
      listeners.set(event, existing);
    }),
    emitClose() {
      for (const listener of listeners.get('close') ?? []) {
        listener();
      }
    },
  };
  return context as unknown as BrowserContext & {
    close: ReturnType<typeof vi.fn>;
    emitClose: () => void;
  };
}

describe('cross-platform system browser resolution', () => {
  const linuxPaths: Record<SystemBrowserId, string> = {
    chrome: '/usr/bin/google-chrome',
    brave: '/usr/bin/brave-browser',
    edge: '/usr/bin/microsoft-edge',
    vivaldi: '/usr/bin/vivaldi',
    opera: '/usr/bin/opera',
    'system-chromium': '/usr/bin/chromium',
    thorium: '/usr/bin/thorium-browser',
  };

  const macPaths: Record<SystemBrowserId, string> = {
    chrome: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    brave: '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
    edge: '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    vivaldi: '/Applications/Vivaldi.app/Contents/MacOS/Vivaldi',
    opera: '/Applications/Opera.app/Contents/MacOS/Opera',
    'system-chromium': '/Applications/Chromium.app/Contents/MacOS/Chromium',
    thorium: '/Applications/Thorium.app/Contents/MacOS/Thorium',
  };

  const windowsPaths: Record<SystemBrowserId, string> = {
    chrome: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    brave: 'C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe',
    edge: 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    vivaldi: 'C:\\Users\\vlad\\AppData\\Local\\Vivaldi\\Application\\vivaldi.exe',
    opera: 'C:\\Users\\vlad\\AppData\\Local\\Programs\\Opera\\opera.exe',
    'system-chromium': 'C:\\Users\\vlad\\AppData\\Local\\Chromium\\Application\\chrome.exe',
    thorium: 'C:\\Users\\vlad\\AppData\\Local\\Thorium\\Application\\thorium.exe',
  };

  it.each(ALL_SYSTEM_BROWSERS)('detects %s on Linux', (browserId) => {
    const expected = linuxPaths[browserId];
    const resolved = resolveSystemBrowserExecutable(browserId, {
      platform: 'linux',
      home: '/home/test',
      env: {},
      existsSync: (path) => path === expected,
    });
    expect(resolved).toBe(expected);
  });

  it.each(ALL_SYSTEM_BROWSERS)('detects %s on macOS', (browserId) => {
    const expected = macPaths[browserId];
    const resolved = resolveSystemBrowserExecutable(browserId, {
      platform: 'darwin',
      home: '/Users/test',
      env: {},
      existsSync: (path) => path === expected,
    });
    expect(resolved).toBe(expected);
  });

  it.each(ALL_SYSTEM_BROWSERS)('detects %s on Windows', (browserId) => {
    const expected = windowsPaths[browserId];
    const resolved = resolveSystemBrowserExecutable(browserId, {
      platform: 'win32',
      home: 'C:\\Users\\vlad',
      env: {
        PROGRAMFILES: 'C:\\Program Files',
        'PROGRAMFILES(X86)': 'C:\\Program Files (x86)',
        LOCALAPPDATA: 'C:\\Users\\vlad\\AppData\\Local',
      },
      existsSync: (path) => path === expected,
    });
    expect(resolved).toBe(expected);
  });

  it('detects Flatpak and Snap paths on Linux', () => {
    const flatpakBrave = '/home/test/.local/share/flatpak/exports/bin/com.brave.Browser';
    expect(
      resolveSystemBrowserExecutable('brave', {
        platform: 'linux',
        home: '/home/test',
        env: {},
        existsSync: (path) => path === flatpakBrave,
      }),
    ).toBe(flatpakBrave);

    const snapOpera = '/snap/bin/opera';
    expect(
      resolveSystemBrowserExecutable('opera', {
        platform: 'linux',
        home: '/home/test',
        env: {},
        existsSync: (path) => path === snapOpera,
      }),
    ).toBe(snapOpera);
  });

  it('falls back to PATH lookup when standard locations are absent', () => {
    const customVivaldi = '/custom/bin/vivaldi-stable';
    const resolved = resolveSystemBrowserExecutable('vivaldi', {
      platform: 'linux',
      home: '/home/test',
      env: { PATH: '/usr/local/bin:/custom/bin' },
      existsSync: (path) => path === customVivaldi,
    });
    expect(resolved).toBe(customVivaldi);
  });

  it('returns null when the browser is not installed', () => {
    expect(
      resolveSystemBrowserExecutable('chrome', {
        platform: 'linux',
        home: '/home/test',
        env: { PATH: '/usr/bin' },
        existsSync: () => false,
      }),
    ).toBeNull();
  });
});

describe('SystemChromiumProvider', () => {
  it('reports installed status, directory, and shortcut across OSes', async () => {
    const linuxBrave = new SystemChromiumProvider('brave', {
      platform: 'linux',
      existsSync: (path) => path === '/usr/bin/brave-browser',
    });
    expect(await linuxBrave.getInstallation()).toEqual({
      installed: true,
      version: 'Brave',
      installDir: '/usr/bin',
    });
    expect(await linuxBrave.getShortcutTarget()).toBe('/usr/bin/brave-browser');

    const macChrome = new SystemChromiumProvider('chrome', {
      platform: 'darwin',
      existsSync: (path) => path === '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    });
    expect(await macChrome.getInstallation()).toEqual({
      installed: true,
      version: 'Google Chrome',
      installDir: '/Applications',
    });
    expect(await macChrome.getShortcutTarget()).toBe('/Applications/Google Chrome.app');
  });

  it('install() validates presence and errors cleanly when missing', async () => {
    const present = new SystemChromiumProvider('edge', {
      platform: 'linux',
      existsSync: (path) => path === '/usr/bin/microsoft-edge',
    });
    expect(await present.install()).toEqual({
      installed: true,
      version: 'Microsoft Edge',
      installDir: '/usr/bin',
    });

    const missing = new SystemChromiumProvider('edge', {
      platform: 'linux',
      env: {},
      existsSync: () => false,
    });
    await expect(missing.install()).rejects.toMatchObject({
      code: 'INSTALL_FAILED',
    });
  });

  it('refuses to delete OS-managed browser binaries on removeInstallation()', async () => {
    const provider = new SystemChromiumProvider('brave', {
      platform: 'linux',
      existsSync: (path) => path === '/usr/bin/brave-browser',
    });

    await expect(provider.removeInstallation()).rejects.toBeInstanceOf(BrowserError);
    await expect(provider.removeInstallation()).rejects.toMatchObject({
      code: 'REMOVE_FAILED',
    });
  });

  it('launches with executablePath, opens pages, reads HTML, and closes cleanly', async () => {
    const primaryPage = createFakePage('about:blank', '<html><body>Jobs</body></html>');
    const extraBlank = createFakePage('about:blank');
    const fakeContext = createFakeContext([primaryPage, extraBlank]);
    const launchPersistentContext = vi.fn(async () => fakeContext);

    const provider = new SystemChromiumProvider('brave', {
      platform: 'linux',
      existsSync: (path) => path === '/usr/bin/brave-browser',
      launchPersistentContext,
    });

    await provider.launch({ profilePath: '/tmp/profile-brave', headless: true });
    expect(launchPersistentContext).toHaveBeenCalledWith('/tmp/profile-brave', {
      executablePath: '/usr/bin/brave-browser',
      headless: true,
    });
    expect(provider.isRunning()).toBe(true);

    await provider.openPage('https://djinni.co/jobs/');
    expect(extraBlank.close).toHaveBeenCalledTimes(1);
    expect(primaryPage.goto).toHaveBeenCalledWith('https://djinni.co/jobs/', {
      waitUntil: 'domcontentloaded',
      timeout: 45_000,
    });
    expect(primaryPage.bringToFront).toHaveBeenCalledTimes(1);

    const snapshot = await provider.getPageHtml();
    expect(snapshot).toEqual({
      html: '<html><body>Jobs</body></html>',
      url: 'https://djinni.co/jobs/',
    });

    expect(await provider.getAutomation().url()).toBe('https://djinni.co/jobs/');

    await provider.close();
    expect(fakeContext.close).toHaveBeenCalledTimes(1);
    expect(provider.isRunning()).toBe(false);
  });

  it('resets running state if the user closes the browser window externally', async () => {
    const fakeContext = createFakeContext([createFakePage()]);
    const provider = new SystemChromiumProvider('vivaldi', {
      platform: 'linux',
      existsSync: (path) => path === '/usr/bin/vivaldi',
      launchPersistentContext: vi.fn(async () => fakeContext),
    });

    await provider.launch({ profilePath: '/tmp/profile-vivaldi', headless: false });
    expect(provider.isRunning()).toBe(true);

    fakeContext.emitClose();
    expect(provider.isRunning()).toBe(false);
  });

  it('works end-to-end with BrowserManager', async () => {
    const page = createFakePage('about:blank', '<html>DOU</html>');
    const fakeContext = createFakeContext([page]);
    const provider = new SystemChromiumProvider('chrome', {
      platform: 'linux',
      existsSync: (path) => path === '/usr/bin/google-chrome',
      launchPersistentContext: vi.fn(async () => fakeContext),
    });

    const manager = new BrowserManager(provider, '/tmp/avh-test-chrome-profile');
    const status = await manager.getStatus();
    expect(status.provider).toBe('chrome');
    expect(status.installed).toBe(true);
    expect(status.phase).toBe('ready');

    const opened = await manager.open('https://jobs.dou.ua/', { headless: false });
    expect(opened.phase).toBe('running');
    expect(opened.running).toBe(true);

    const closed = await manager.close();
    expect(closed.phase).toBe('ready');
    expect(closed.running).toBe(false);
  });

  it('defines display names for every system browser specification', () => {
    for (const id of ALL_SYSTEM_BROWSERS) {
      expect(SYSTEM_BROWSER_SPECS[id].displayName.length).toBeGreaterThan(0);
    }
  });
});
