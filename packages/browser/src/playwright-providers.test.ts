import type { rm as rmType } from 'node:fs/promises';
import type { BrowserContext, Page } from 'playwright-core';
import { describe, expect, it, vi } from 'vitest';
import { ChromiumProvider, FirefoxProvider } from './chromium-provider';

function createFakeContext() {
  let currentUrl = 'about:blank';
  const page = {
    url: vi.fn(() => currentUrl),
    goto: vi.fn(async (url: string) => {
      currentUrl = url;
    }),
    bringToFront: vi.fn(async () => undefined),
    content: vi.fn(async () => '<html><body>Playwright</body></html>'),
    close: vi.fn(async () => undefined),
  } as unknown as Page;

  const listeners: Array<() => void> = [];
  const context = {
    pages: vi.fn(() => [page]),
    newPage: vi.fn(async () => page),
    close: vi.fn(async () => {
      for (const listener of listeners) listener();
    }),
    on: vi.fn((event: string, listener: () => void) => {
      if (event === 'close') listeners.push(listener);
    }),
  } as unknown as BrowserContext;

  return { context, page };
}

describe('PlaywrightManagedProvider (Chromium & Firefox)', () => {
  it('detects, installs, launches, and removes Playwright Chromium', async () => {
    let installed = false;
    const execPath = '/cache/ms-playwright/chromium-1200/chrome-linux64/chrome';
    const rm = vi.fn(async () => {
      installed = false;
    });
    const { context } = createFakeContext();
    const launchPersistentContext = vi.fn(async () => context);

    const provider = new ChromiumProvider({
      platform: 'linux',
      existsSync: (path) => installed && path === execPath,
      rm: rm as unknown as typeof rmType,
      installCli: vi.fn(async () => {
        installed = true;
      }),
      browserType: {
        executablePath: () => execPath,
        launchPersistentContext,
      },
    });

    expect(provider.id).toBe('chromium');
    expect((await provider.getInstallation()).installed).toBe(false);

    const installation = await provider.install();
    expect(installation).toEqual({
      installed: true,
      version: 'Chromium 1200',
      installDir: '/cache/ms-playwright/chromium-1200',
    });

    await provider.launch({ profilePath: '/tmp/chromium-profile', headless: true });
    expect(launchPersistentContext).toHaveBeenCalledWith('/tmp/chromium-profile', {
      headless: true,
    });
    expect(provider.isRunning()).toBe(true);

    await provider.openPage('https://work.ua/jobs/');
    expect(await provider.getPageHtml()).toEqual({
      html: '<html><body>Playwright</body></html>',
      url: 'https://work.ua/jobs/',
    });

    await provider.close();
    expect(provider.isRunning()).toBe(false);

    await provider.removeInstallation();
    expect(rm).toHaveBeenCalledWith('/cache/ms-playwright/chromium-1200', {
      recursive: true,
      force: true,
    });
    expect(rm).toHaveBeenCalledWith('/cache/ms-playwright/chromium_headless_shell-1200', {
      recursive: true,
      force: true,
    });
  });

  it('detects, installs, launches, and resolves macOS shortcut for Playwright Firefox', async () => {
    let installed = false;
    const execPath =
      '/Users/test/Library/Caches/ms-playwright/firefox-1495/firefox/Nightly.app/Contents/MacOS/firefox';
    const rm = vi.fn(async () => {
      installed = false;
    });
    const { context } = createFakeContext();
    const launchPersistentContext = vi.fn(async () => context);
    const installCli = vi.fn(async () => {
      installed = true;
    });

    const provider = new FirefoxProvider({
      platform: 'darwin',
      existsSync: (path) => installed && path === execPath,
      rm: rm as unknown as typeof rmType,
      installCli,
      browserType: {
        executablePath: () => execPath,
        launchPersistentContext,
      },
    });

    expect(provider.id).toBe('firefox');
    const installation = await provider.install();
    expect(installCli).toHaveBeenCalledWith('firefox');
    expect(installation).toEqual({
      installed: true,
      version: 'Firefox 1495',
      installDir: '/Users/test/Library/Caches/ms-playwright/firefox-1495',
    });
    expect(await provider.getShortcutTarget()).toBe(
      '/Users/test/Library/Caches/ms-playwright/firefox-1495/firefox/Nightly.app',
    );

    await provider.launch({ profilePath: '/tmp/firefox-profile', headless: false });
    expect(provider.isRunning()).toBe(true);
    await provider.close();
    expect(provider.isRunning()).toBe(false);

    await provider.removeInstallation();
    expect(rm).toHaveBeenCalledTimes(1);
  });

  it('throws INSTALL_FAILED when install CLI completes without creating executable', async () => {
    const provider = new FirefoxProvider({
      platform: 'linux',
      existsSync: () => false,
      installCli: vi.fn(async () => undefined),
      browserType: {
        executablePath: () => '/cache/ms-playwright/firefox-1495/firefox/firefox',
        launchPersistentContext: vi.fn(),
      },
    });

    await expect(provider.install()).rejects.toMatchObject({
      code: 'INSTALL_FAILED',
    });
  });
});
