import { mkdir } from 'node:fs/promises';
import {
  BrowserError,
  type BrowserAutomation,
  type BrowserInstallation,
  type BrowserPhase,
  type BrowserProvider,
  type BrowserStatusSnapshot,
} from './provider';

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Управляет единственным persistent-профилем и одним браузером.
 *
 * Все операции install/open/close сериализуются очередью, поэтому два
 * одновременных запроса не могут запустить два процесса на одном профиле.
 */
export class BrowserManager {
  private phase: BrowserPhase = 'not-installed';
  private lastError: string | null = null;
  private headlessMode: boolean | null = null;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly provider: BrowserProvider,
    private readonly profilePath: string,
  ) {}

  isRunning(): boolean {
    return this.provider.isRunning();
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task, task);
    this.queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  private async readInstallation(): Promise<BrowserInstallation> {
    try {
      return await this.provider.getInstallation();
    } catch {
      return { installed: false, version: null, installDir: '' };
    }
  }

  async getStatus(): Promise<BrowserStatusSnapshot> {
    const installation = await this.readInstallation();
    const running = this.provider.isRunning();

    let phase = this.phase;
    if (phase !== 'error' && phase !== 'installing' && phase !== 'starting') {
      phase = running ? 'running' : installation.installed ? 'ready' : 'not-installed';
    }

    return {
      provider: this.provider.id,
      phase,
      installed: installation.installed,
      version: installation.version,
      installDir: installation.installDir,
      profilePath: this.profilePath,
      running,
      lastError: this.lastError,
    };
  }

  install(): Promise<BrowserStatusSnapshot> {
    return this.enqueue(async () => {
      this.phase = 'installing';
      this.lastError = null;

      try {
        const installation = await this.provider.install();
        this.phase = installation.installed ? 'ready' : 'error';
        if (!installation.installed) {
          this.lastError = 'Браузер не установлен';
        }
      } catch (error) {
        this.phase = 'error';
        this.lastError = messageOf(error);
        throw error instanceof BrowserError
          ? error
          : new BrowserError('INSTALL_FAILED', this.lastError);
      }

      return this.getStatus();
    });
  }

  remove(): Promise<BrowserStatusSnapshot> {
    return this.enqueue(async () => {
      if (this.provider.isRunning()) {
        throw new BrowserError('REMOVE_FAILED', 'Сначала закройте браузер');
      }

      try {
        await this.provider.removeInstallation();
        this.phase = 'not-installed';
        this.lastError = null;
      } catch (error) {
        this.phase = 'error';
        this.lastError = messageOf(error);
        throw error instanceof BrowserError
          ? error
          : new BrowserError('REMOVE_FAILED', this.lastError);
      }

      return this.getStatus();
    });
  }

  async getShortcutTarget(): Promise<string | null> {
    try {
      return await this.provider.getShortcutTarget();
    } catch {
      return null;
    }
  }

  open(url: string, options: { headless: boolean }): Promise<BrowserStatusSnapshot> {
    return this.enqueue(async () => {
      const installation = await this.readInstallation();
      if (!installation.installed) {
        throw new BrowserError('NOT_INSTALLED', 'Сначала подготовьте браузер в настройках');
      }

      await mkdir(this.profilePath, { recursive: true, mode: 0o700 });

      // Если браузер запущен в headless (например, после проверки доступности),
      // а пользователю нужно окно — перезапускаем в видимом режиме.
      if (this.provider.isRunning() && this.headlessMode !== options.headless) {
        await this.provider.close();
        this.headlessMode = null;
      }

      if (!this.provider.isRunning()) {
        this.phase = 'starting';
        this.lastError = null;

        try {
          await this.provider.launch({
            profilePath: this.profilePath,
            headless: options.headless,
          });
          this.headlessMode = options.headless;
        } catch (error) {
          this.phase = 'error';
          this.lastError = messageOf(error);
          throw error instanceof BrowserError
            ? error
            : new BrowserError('LAUNCH_FAILED', this.lastError);
        }
      }

      try {
        await this.provider.openPage(url);
        this.phase = 'running';
        this.lastError = null;
      } catch (error) {
        // Браузер уже открыт: оставляем его пользователю, но показываем ошибку навигации.
        this.phase = this.provider.isRunning() ? 'running' : 'error';
        this.lastError = messageOf(error);
        if (!this.provider.isRunning()) {
          throw error instanceof BrowserError
            ? error
            : new BrowserError('NAVIGATION_FAILED', this.lastError);
        }
      }

      return this.getStatus();
    });
  }

  /**
   * Открывает URL в persistent-профиле и возвращает HTML — анализ формы видит
   * авторизованную сессию (выбранное резюме, скрытые поля и т.п.).
   */
  readPage(url: string, options: { headless: boolean }): Promise<{ html: string; url: string }> {
    return this.enqueue(async () => {
      const installation = await this.readInstallation();
      if (!installation.installed) {
        throw new BrowserError('NOT_INSTALLED', 'Сначала подготовьте браузер в настройках');
      }

      await mkdir(this.profilePath, { recursive: true, mode: 0o700 });

      // Чтение страницы не должно перезапускать уже открытый браузер:
      // если пользователь вошёл в видимом окне, просто используем его.
      if (!this.provider.isRunning()) {
        this.phase = 'starting';
        this.lastError = null;

        try {
          await this.provider.launch({
            profilePath: this.profilePath,
            headless: options.headless,
          });
          this.headlessMode = options.headless;
        } catch (error) {
          this.phase = 'error';
          this.lastError = messageOf(error);
          throw error instanceof BrowserError
            ? error
            : new BrowserError('LAUNCH_FAILED', this.lastError);
        }
      }

      try {
        await this.provider.openPage(url);
        // Даём странице дорисовать формы, которые подгружаются скриптами.
        await new Promise((resolve) => setTimeout(resolve, 1500));
        this.phase = 'running';
        this.lastError = null;
        return await this.provider.getPageHtml();
      } catch (error) {
        this.phase = this.provider.isRunning() ? 'running' : 'error';
        this.lastError = messageOf(error);
        throw error instanceof BrowserError
          ? error
          : new BrowserError('NAVIGATION_FAILED', this.lastError);
      }
    });
  }

  /** Доступ к действиям со страницей. Использовать после open/readPage. */
  getAutomation(): BrowserAutomation {
    return this.provider.getAutomation();
  }

  close(): Promise<BrowserStatusSnapshot> {
    return this.enqueue(async () => {
      try {
        await this.provider.close();
        this.headlessMode = null;
        this.phase = 'ready';
        this.lastError = null;
      } catch (error) {
        this.phase = 'error';
        this.lastError = messageOf(error);
        throw error instanceof BrowserError
          ? error
          : new BrowserError('CLOSE_FAILED', this.lastError);
      }

      return this.getStatus();
    });
  }
}
