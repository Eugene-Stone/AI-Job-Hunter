import { app, BrowserWindow, dialog, session } from 'electron';
import { APP_EDITION } from '@shared/edition';
import { backfillAppliedAt } from '@ai-vacancy-hunter/database';
import { registerIpcHandlers } from './ipc';
import { migrateLegacyUserData } from './legacy-user-data';
import { logger } from './logger';
import { applyPendingRestore } from './services/backup';
import {
  closeBrowser,
  closeBrowserOnQuit,
  openBrowser,
  syncBrowserShortcut,
} from './services/browser';
import {
  backfillRejectionKinds,
  backfillRejectionReasons,
  normalizeAiRejectedJobs,
  normalizeDiscoveredJobs,
  cleanSalaryRejectionReasons,
  normalizeUnsupportedStackJobs,
  recoverStaleEvaluationStates,
} from './services/evaluation';
import { recoverInterruptedApplications } from './services/applications';
import { importProfileFromPdfFile } from './services/cv-import';
import { closeDatabase, getDatabase, initDatabase, setDatabaseError } from './services/database';
import { getAvailabilityStatus, startAvailabilityCheck } from './services/availability';
import { getScanStatus, startScanAll } from './services/scans';
import { initDefaultSources } from './services/sources';
import { pruneScreenshots } from './services/screenshots';
import { createMainWindow } from './window';

// Если приложение запущено отсоединённо и stdout/stderr закрылись, запись в них
// не должна ронять main-процесс (EPIPE).
process.stdout.on('error', () => undefined);
process.stderr.on('error', () => undefined);

// В установленной Personal-редакции имя отличается, чтобы данные и single-instance
// lock не пересекались с Production. Dev использует то же имя, что и Production.
const APP_NAME =
  APP_EDITION === 'personal' && app.isPackaged ? 'AI Vacancy Hunter Personal' : 'AI Vacancy Hunter';
app.setName(APP_NAME);
if (process.platform === 'linux') {
  app.setDesktopName(
    APP_EDITION === 'personal' && app.isPackaged
      ? 'ai-vacancy-hunter-personal.desktop'
      : 'ai-vacancy-hunter.desktop',
  );
}

// Изолированный каталог данных для smoke-тестов и параллельных проверок.
// В обычной работе переменная не задаётся, используется стандартный userData.
const userDataOverride = process.env['AVH_USER_DATA_DIR'];
if (userDataOverride) {
  app.setPath('userData', userDataOverride);
} else {
  // После переименования приложения Electron создаёт новый каталог данных.
  // Один раз переносим туда данные прежнего имени, чтобы не потерять базу,
  // профиль, CV и профиль браузера.
  const legacyNames =
    APP_EDITION === 'personal' && app.isPackaged ? ['AI Job Hunter Personal'] : ['AI Job Hunter'];
  const migration = migrateLegacyUserData(app.getPath('userData'), legacyNames);
  if (migration.migrated) {
    logger.info('legacy user data migrated', { source: migration.source });
  } else if (migration.reason === 'failed') {
    logger.warn('legacy user data migration failed', { error: migration.error });
  }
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
        app.setAppUserModelId('com.ai-vacancy-hunter.desktop');
      }

      // Приложению не нужны разрешения браузера (камера, микрофон, геолокация и т.п.).
      session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => {
        callback(false);
      });
      session.defaultSession.setPermissionCheckHandler(() => false);

      try {
        await applyPendingRestore();
        await initDatabase();
        await initDefaultSources();
        await recoverInterruptedApplications();
        await backfillRejectionKinds();
        await normalizeAiRejectedJobs();
        await normalizeDiscoveredJobs();
        await normalizeUnsupportedStackJobs();
        await recoverStaleEvaluationStates();
        await cleanSalaryRejectionReasons();
        await backfillRejectionReasons();
        await backfillAppliedAt(getDatabase().db);
        await pruneScreenshots().catch(() => undefined);
        await syncBrowserShortcut();

        const importPath = process.env['AVH_IMPORT_CV_PATH'];
        if (importPath) {
          const result = await importProfileFromPdfFile(importPath);
          logger.info('profile imported from cv file', { fields: result.fields });
          closeDatabase();
          app.quit();
          return;
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        setDatabaseError(message);
        logger.error('database initialization failed', { error: message });
        dialog.showErrorBox(
          'AI Vacancy Hunter',
          `Не удалось открыть локальную базу данных.\n\n${message}`,
        );
        app.quit();
        return;
      }

      await registerIpcHandlers();

      openMainWindow();

      // Проверка запуска без ручного закрытия окна: используется в CI и при разработке.
      if (process.env['AVH_SMOKE_TEST'] === '1' && mainWindow) {
        const window = mainWindow;

        const rendererTimeout = setTimeout(() => {
          logger.error('smoke test: renderer did not load in time');
          app.exit(1);
        }, 20_000);
        rendererTimeout.unref();

        window.webContents.once('did-finish-load', () => {
          waitForDashboardData(window)
            .then(async (text: string) => {
              clearTimeout(rendererTimeout);

              if (!text.includes('Работает')) {
                logger.error('smoke test: database health is not ok');
                app.exit(1);
                return;
              }

              logger.info('smoke test: dashboard received IPC data', { length: text.length });

              if (process.env['AVH_BROWSER_SMOKE'] === '1') {
                // Первый запуск Camoufox может быть долгим: отдельный таймаут.
                const browserTimeout = setTimeout(() => {
                  logger.error('browser smoke: timed out');
                  app.exit(1);
                }, 120_000);
                browserTimeout.unref();

                try {
                  const status = await openBrowser('https://example.com/');
                  logger.info('browser smoke: opened', {
                    phase: status.phase,
                    running: status.running,
                    installed: status.installed,
                    version: status.version,
                    error: status.lastError,
                  });
                  await closeBrowser();
                  logger.info('browser smoke: closed');
                } catch (error) {
                  logger.error('browser smoke: failed', {
                    error: error instanceof Error ? error.message : String(error),
                  });
                  app.exit(1);
                  return;
                } finally {
                  clearTimeout(browserTimeout);
                }
              }

              if (process.env['AVH_AVAILABILITY_SMOKE'] === '1') {
                try {
                  await startAvailabilityCheck(1);
                  const deadline = Date.now() + 120_000;
                  let final = await getAvailabilityStatus();
                  while (final.running && Date.now() < deadline) {
                    await new Promise((resolve) => setTimeout(resolve, 1000));
                    final = await getAvailabilityStatus();
                  }
                  logger.info('availability smoke: finished', {
                    running: final.running,
                    processed: final.processed,
                    available: final.available,
                    unavailable: final.unavailable,
                    alreadyApplied: final.alreadyApplied,
                    error: final.lastError,
                  });
                  if (final.running || final.processed === 0 || final.failed > 0) {
                    app.exit(1);
                    return;
                  }
                } catch (error) {
                  logger.error('availability smoke: failed', {
                    error: error instanceof Error ? error.message : String(error),
                  });
                  app.exit(1);
                  return;
                }
              }

              if (process.env['AVH_SCAN_SMOKE'] === '1') {
                try {
                  const started = await startScanAll();
                  logger.info('scan smoke: started', {
                    total: started.totalSources,
                    skipped: started.skippedSources,
                  });

                  const deadline = Date.now() + 180_000;
                  let final = await getScanStatus();
                  while (final.running && Date.now() < deadline) {
                    await new Promise((resolve) => setTimeout(resolve, 2000));
                    final = await getScanStatus();
                  }

                  logger.info('scan smoke: finished', {
                    running: final.running,
                    pages: final.pagesScanned,
                    found: final.jobsFound,
                    created: final.jobsCreated,
                    updated: final.jobsUpdated,
                    error: final.lastError,
                  });

                  if (final.running || final.jobsFound === 0 || final.lastError) {
                    logger.error('scan smoke: failed');
                    app.exit(1);
                    return;
                  }
                } catch (error) {
                  logger.error('scan smoke: failed', {
                    error: error instanceof Error ? error.message : String(error),
                  });
                  app.exit(1);
                  return;
                }
              }

              setTimeout(() => app.quit(), 300);
            })
            .catch((error: unknown) => {
              clearTimeout(rendererTimeout);
              logger.error('smoke test: renderer check failed', {
                error: error instanceof Error ? error.message : String(error),
              });
              app.exit(1);
            });
        });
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

  let shutdownStarted = false;

  app.on('before-quit', (event) => {
    if (shutdownStarted) return;
    shutdownStarted = true;
    event.preventDefault();

    void (async () => {
      try {
        await closeBrowserOnQuit();
      } catch (error) {
        logger.warn('browser close on quit failed', {
          error: error instanceof Error ? error.message : String(error),
        });
      }
      closeDatabase();
      app.quit();
    })();
  });
}
