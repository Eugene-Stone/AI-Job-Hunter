import { app, BrowserWindow, dialog, session } from 'electron';
import { registerIpcHandlers } from './ipc';
import { logger } from './logger';
import { getAppInfo } from './services/app-info';
import { getDashboardSummary } from './services/dashboard';
import { closeDatabase, getDbHealth, initDatabase, setDatabaseError } from './services/database';
import { createMainWindow } from './window';

app.setName('AI Job Hunter');

// Изолированный каталог данных для smoke-тестов и параллельных проверок.
// В обычной работе переменная не задаётся, используется стандартный userData.
const userDataOverride = process.env['AJH_USER_DATA_DIR'];
if (userDataOverride) {
  app.setPath('userData', userDataOverride);
}

/**
 * Один экземпляр приложения: второй процесс не должен открыть ту же БД
 * и тот же профиль браузера (Phase 3).
 */
const hasInstanceLock = app.requestSingleInstanceLock();

if (!hasInstanceLock) {
  logger.info('another instance is already running, exiting');
  app.quit();
} else {
  let mainWindow: BrowserWindow | undefined;

  function openMainWindow(): BrowserWindow {
    mainWindow = createMainWindow();
    mainWindow.on('closed', () => {
      mainWindow = undefined;
    });
    return mainWindow;
  }

  /**
   * Smoke-проверка: ждём, пока dashboard получит данные через IPC
   * (статус БД рендерится только после ответа main-процесса).
   */
  async function waitForDashboardData(window: BrowserWindow): Promise<string> {
    const deadline = Date.now() + 10_000;
    while (Date.now() < deadline) {
      const text = (await window.webContents.executeJavaScript(
        'document.body.innerText',
      )) as string;
      if (text.includes('Работает') || text.includes('Ошибка')) {
        return text;
      }
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    throw new Error('dashboard did not receive IPC data in time');
  }

  app.on('second-instance', () => {
    if (!mainWindow) {
      openMainWindow();
      return;
    }
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  app
    .whenReady()
    .then(async () => {
      if (process.platform === 'win32') {
        app.setAppUserModelId('com.ai-job-hunter.desktop');
      }

      // Приложению не нужны разрешения браузера (камера, микрофон, геолокация и т.п.).
      session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => {
        callback(false);
      });
      session.defaultSession.setPermissionCheckHandler(() => false);

      try {
        await initDatabase();
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        setDatabaseError(message);
        logger.error('database initialization failed', { error: message });
        dialog.showErrorBox(
          'AI Job Hunter',
          `Не удалось открыть локальную базу данных.\n\n${message}`,
        );
        app.quit();
        return;
      }

      registerIpcHandlers({
        getAppInfo,
        getDbHealth,
        getDashboardSummary,
      });

      openMainWindow();

      // Проверка запуска без ручного закрытия окна: используется в CI и при разработке.
      if (process.env['AJH_SMOKE_TEST'] === '1' && mainWindow) {
        const window = mainWindow;
        window.webContents.once('did-finish-load', () => {
          waitForDashboardData(window)
            .then((text: string) => {
              if (text.includes('Работает')) {
                logger.info('smoke test: dashboard received IPC data', { length: text.length });
                setTimeout(() => app.quit(), 300);
              } else {
                logger.error('smoke test: database health is not ok');
                app.exit(1);
              }
            })
            .catch((error: unknown) => {
              logger.error('smoke test: renderer check failed', {
                error: error instanceof Error ? error.message : String(error),
              });
              app.exit(1);
            });
        });
        setTimeout(() => {
          logger.error('smoke test: renderer did not load in time');
          app.exit(1);
        }, 20_000).unref();
      }

      app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) {
          openMainWindow();
        }
      });

      logger.info('application ready', {
        version: app.getVersion(),
        electron: process.versions.electron,
        node: process.versions.node,
      });
    })
    .catch((error: unknown) => {
      logger.error('fatal startup error', {
        error: error instanceof Error ? error.message : String(error),
      });
      app.quit();
    });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });

  app.on('before-quit', () => {
    closeDatabase();
  });
}
