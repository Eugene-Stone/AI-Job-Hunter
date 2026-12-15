import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BrowserManager } from './manager';
import {
  BrowserError,
  type BrowserAutomation,
  type BrowserInstallation,
  type BrowserProvider,
  type LaunchOptions,
} from './provider';

class FakeProvider implements BrowserProvider {
  readonly id = 'fake';
  installed = false;
  running = false;
  launchCount = 0;
  lastHeadless: boolean | null = null;
  pages: string[] = [];
  failLaunch = false;
  failNavigation = false;

  getAutomation(): BrowserAutomation {
    const unavailable = async (): Promise<never> => {
      throw new BrowserError('LAUNCH_FAILED', 'not running');
    };
    return {
      waitFor: unavailable,
      isVisible: async () => false,
      isChecked: async () => false,
      exists: async () => false,
      click: unavailable,
      fill: unavailable,
      press: unavailable,
      setInputFiles: unavailable,
      chooseFile: unavailable,
      getSelectOptions: async () => [],
      selectOption: unavailable,
      screenshot: unavailable,
      content: async () => '',
      url: async () => '',
      scrollToBottom: unavailable,
    };
  }

  async getInstallation(): Promise<BrowserInstallation> {
    return {
      installed: this.installed,
      version: this.installed ? '150.0-fake' : null,
      installDir: '/fake/camoufox',
    };
  }

  async install(): Promise<BrowserInstallation> {
    this.installed = true;
    return this.getInstallation();
  }

  async removeInstallation(): Promise<void> {
    this.installed = false;
  }

  async getShortcutTarget(): Promise<string | null> {
    return null;
  }

  async launch(options: LaunchOptions & { profilePath: string }): Promise<void> {
    this.launchCount += 1;
    this.lastHeadless = options.headless;
    if (this.failLaunch) throw new BrowserError('LAUNCH_FAILED', 'launch failed');
    this.running = true;
  }

  async openPage(url: string): Promise<void> {
    if (this.failNavigation) throw new BrowserError('NAVIGATION_FAILED', 'navigation failed');
    this.pages.push(url);
  }

  async getPageHtml(): Promise<{ html: string; url: string }> {
    return { html: '<html></html>', url: 'https://example.com/' };
  }

  async close(): Promise<void> {
    this.running = false;
  }

  isRunning(): boolean {
    return this.running;
  }
}

let directory = '';
let manager: BrowserManager;
let provider: FakeProvider;

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'avh-browser-'));
  provider = new FakeProvider();
  manager = new BrowserManager(provider, join(directory, 'profile'));
});

afterEach(() => {
  rmSync(directory, { recursive: true, force: true });
});

describe('BrowserManager', () => {
  it('reports not-installed before setup', async () => {
    const status = await manager.getStatus();
    expect(status.phase).toBe('not-installed');
    expect(status.installed).toBe(false);
    expect(status.profilePath).toBe(join(directory, 'profile'));
  });

  it('installs the browser and becomes ready', async () => {
    const status = await manager.install();

    expect(status.phase).toBe('ready');
    expect(status.installed).toBe(true);
    expect(status.version).toBe('150.0-fake');
  });

  it('removes the installation and becomes not-installed', async () => {
    await manager.install();
    const status = await manager.remove();

    expect(status.phase).toBe('not-installed');
    expect(status.installed).toBe(false);
    expect(provider.installed).toBe(false);
  });

  it('refuses to open before installation', async () => {
    await expect(manager.open('https://example.com', { headless: false })).rejects.toMatchObject({
      code: 'NOT_INSTALLED',
    });
  });

  it('launches once, opens pages and closes', async () => {
    await manager.install();

    const first = await manager.open('https://djinni.co/', { headless: false });
    expect(first.phase).toBe('running');
    expect(existsSync(join(directory, 'profile'))).toBe(true);

    await manager.open('https://jobs.dou.ua/', { headless: false });
    expect(provider.launchCount).toBe(1);
    expect(provider.pages).toEqual(['https://djinni.co/', 'https://jobs.dou.ua/']);

    const closed = await manager.close();
    expect(closed.phase).toBe('ready');
    expect(closed.running).toBe(false);
  });

  it('serialises concurrent open requests', async () => {
    await manager.install();

    await Promise.all([
      manager.open('https://a.example/', { headless: false }),
      manager.open('https://b.example/', { headless: false }),
    ]);

    expect(provider.launchCount).toBe(1);
    expect(provider.pages).toHaveLength(2);
  });

  it('relaunches when switching between headless and headed mode', async () => {
    await manager.install();

    await manager.open('https://a.example/', { headless: true });
    await manager.open('https://b.example/', { headless: false });

    expect(provider.launchCount).toBe(2);
    expect(provider.lastHeadless).toBe(false);
  });

  it('reports a launch error', async () => {
    await manager.install();
    provider.failLaunch = true;

    await expect(manager.open('https://example.com', { headless: false })).rejects.toThrow();

    const status = await manager.getStatus();
    expect(status.phase).toBe('error');
    expect(status.lastError).toContain('launch failed');
  });

  it('keeps the browser open when navigation fails', async () => {
    await manager.install();
    provider.failNavigation = true;

    const status = await manager.open('https://example.com', { headless: false });

    expect(status.phase).toBe('running');
    expect(status.lastError).toContain('navigation failed');
    expect(status.running).toBe(true);
  });
});
