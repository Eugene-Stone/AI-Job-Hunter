import { existsSync } from 'node:fs';
import { copyFile, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { app, dialog } from 'electron';
import AdmZip from 'adm-zip';
import { createClient } from '@libsql/client';
import type { DataExportResult } from '@shared/contracts';
import { APP_EDITION } from '@shared/edition';
import { logger } from '../logger';
import { getDatabase } from './database';

function sqliteFileUrl(file: string): string {
  // libsql принимает file:URL; на Windows путь содержит обратные слеши.
  return `file:${file.replace(/\\/g, '/')}`;
}

function timestamp(): string {
  return new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
}

/**
 * Удаляет временный каталог экспорта, не превращая успешный бэкап в ошибку.
 *
 * На Windows libsql освобождает файл БД не мгновенно после close(): первое
 * удаление падает с EBUSY, хотя через несколько секунд файл уже свободен.
 * Поэтому повторяем попытки, а неудачу только логируем.
 */
async function removeTemporaryDirectory(directory: string): Promise<void> {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    try {
      await rm(directory, { recursive: true, force: true });
      return;
    } catch (error) {
      if (attempt === 29) {
        logger.warn('temporary export directory cleanup failed', {
          directory,
          error: error instanceof Error ? error.message : String(error),
        });
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
}

/**
 * Экспортирует пользовательские данные в ZIP: копию БД без таблицы secrets,
 * CV и скриншоты dry-run. Профиль браузера, cookies и ключ API не включаются.
 */
export async function exportUserData(): Promise<DataExportResult> {
  const defaultName = `ai-vacancy-hunter-${APP_EDITION}-backup-${timestamp()}.zip`;
  const selection = await dialog.showSaveDialog({
    title: 'Экспорт данных AI Vacancy Hunter',
    defaultPath: defaultName,
    filters: [{ name: 'ZIP', extensions: ['zip'] }],
  });

  if (selection.canceled || !selection.filePath) {
    return { exported: false, path: null, message: 'Экспорт отменён' };
  }

  const userData = app.getPath('userData');
  const temporary = await mkdtemp(join(tmpdir(), 'avh-backup-'));
  const databaseCopy = join(temporary, 'app.db');

  try {
    // VACUUM INTO даёт консистентную копию даже при включённом WAL.
    const escaped = databaseCopy.replace(/'/g, "''");
    await getDatabase().client.execute(`VACUUM INTO '${escaped}'`);

    // Ключ API хранится в secrets в зашифрованном виде, но в бэкап его не кладём.
    const copy = createClient({ url: sqliteFileUrl(databaseCopy) });
    try {
      await copy.execute('DELETE FROM secrets');
    } finally {
      copy.close();
    }

    const zip = new AdmZip();
    zip.addLocalFile(databaseCopy, 'data');
    zip.addFile(
      'manifest.json',
      Buffer.from(
        JSON.stringify(
          {
            app: 'AI Vacancy Hunter',
            edition: APP_EDITION,
            version: app.getVersion(),
            exportedAt: new Date().toISOString(),
            note: 'Database copy without secrets. Browser profile and cookies are not included.',
          },
          null,
          2,
        ),
      ),
    );
    zip.addFile(
      'README.txt',
      Buffer.from(
        'Резервная копия AI Vacancy Hunter.\n' +
          'В архиве: data/app.db (без API-ключа), files/cv, files/screenshots.\n' +
          'Профиль браузера и cookies не включены.\n',
        'utf8',
      ),
    );

    const cvDirectory = join(userData, 'files', 'cv');
    if (existsSync(cvDirectory)) zip.addLocalFolder(cvDirectory, 'files/cv');

    const screenshotsDirectory = join(userData, 'files', 'screenshots');
    if (existsSync(screenshotsDirectory)) {
      zip.addLocalFolder(screenshotsDirectory, 'files/screenshots');
    }

    zip.writeZip(selection.filePath);
    logger.info('user data exported', { file: basename(selection.filePath) });
    return {
      exported: true,
      path: selection.filePath,
      message: 'Данные экспортированы',
    };
  } catch (error) {
    logger.error('user data export failed', {
      error: error instanceof Error ? error.message : String(error),
    });
    return {
      exported: false,
      path: null,
      message: `Не удалось экспортировать данные: ${
        error instanceof Error ? error.message : String(error)
      }`,
    };
  } finally {
    await removeTemporaryDirectory(temporary);
  }
}

const RESTORE_MARKER = 'restore-pending.json';

export interface RestoreResult {
  prepared: boolean;
  message: string;
}

function isSafeEntry(entryName: string): boolean {
  const normalized = entryName.replace(/\\/g, '/');
  return (
    !normalized.startsWith('/') &&
    !normalized.includes('../') &&
    normalized !== '..' &&
    !normalized.includes('..\\')
  );
}

async function validateRestoreDatabase(file: string): Promise<boolean> {
  const client = createClient({ url: sqliteFileUrl(file) });
  try {
    const result = await client.execute(
      "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('app_settings','__app_migrations')",
    );
    return result.rows.length === 2;
  } catch {
    return false;
  } finally {
    client.close();
  }
}

/** Подготавливает восстановление и перезапускает приложение. */
export async function prepareRestoreFromZip(): Promise<RestoreResult> {
  const selection = await dialog.showOpenDialog({
    title: 'Восстановление данных AI Vacancy Hunter',
    properties: ['openFile'],
    filters: [{ name: 'ZIP', extensions: ['zip'] }],
  });

  if (selection.canceled || !selection.filePaths[0]) {
    return { prepared: false, message: 'Восстановление отменено' };
  }

  const userData = app.getPath('userData');
  const staging = join(userData, 'restore-staging');
  const marker = join(userData, RESTORE_MARKER);

  try {
    const zip = new AdmZip(selection.filePaths[0]);
    for (const entry of zip.getEntries()) {
      if (!isSafeEntry(entry.entryName)) {
        return { prepared: false, message: 'Архив содержит недопустимые пути' };
      }
    }

    await rm(staging, { recursive: true, force: true });
    await mkdir(staging, { recursive: true });
    zip.extractAllTo(staging, true);

    const stagedDatabase = join(staging, 'data', 'app.db');
    if (!existsSync(stagedDatabase) || !(await validateRestoreDatabase(stagedDatabase))) {
      await rm(staging, { recursive: true, force: true });
      return { prepared: false, message: 'В архиве нет корректной базы данных' };
    }

    await writeFile(
      marker,
      JSON.stringify({ staging, createdAt: new Date().toISOString() }, null, 2),
      'utf8',
    );
    logger.info('restore prepared', { staging });

    // Даём IPC-ответу дойти до renderer и перезапускаем приложение.
    setTimeout(() => {
      app.relaunch();
      app.exit(0);
    }, 1200);

    return {
      prepared: true,
      message: 'Данные подготовлены. Приложение перезапустится для восстановления.',
    };
  } catch (error) {
    await rm(staging, { recursive: true, force: true }).catch(() => undefined);
    logger.error('restore preparation failed', {
      error: error instanceof Error ? error.message : String(error),
    });
    return {
      prepared: false,
      message: `Не удалось подготовить восстановление: ${
        error instanceof Error ? error.message : String(error)
      }`,
    };
  }
}

/**
 * В БД скриншоты исторически хранятся абсолютными путями. После переноса между
 * macOS/Windows их нужно переписать на актуальный каталог screenshots.
 */
async function rewriteRestoredScreenshotPaths(
  databaseFile: string,
  screenshotsDirectory: string,
): Promise<void> {
  const client = createClient({ url: sqliteFileUrl(databaseFile) });
  try {
    const targets: Array<[table: string, column: string]> = [
      ['applications', 'confirmation_screenshot_path'],
      ['review_items', 'screenshot_path'],
    ];
    for (const [table, column] of targets) {
      const rows = await client.execute(
        `SELECT id, ${column} AS path FROM ${table} WHERE ${column} IS NOT NULL`,
      );
      for (const row of rows.rows) {
        const raw = String(row['path'] ?? '');
        const name = basename(raw.replace(/\\/g, '/'));
        if (!name) continue;
        await client.execute({
          sql: `UPDATE ${table} SET ${column} = ? WHERE id = ?`,
          args: [join(screenshotsDirectory, name), String(row['id'] ?? '')],
        });
      }
    }
  } finally {
    client.close();
  }
}

/**
 * Применяет подготовленное восстановление до открытия БД.
 * Вызывается при старте приложения.
 */
export async function applyPendingRestore(): Promise<void> {
  const userData = app.getPath('userData');
  const marker = join(userData, RESTORE_MARKER);
  if (!existsSync(marker)) return;

  let staging = '';
  try {
    const raw = JSON.parse(await readFile(marker, 'utf8')) as {
      staging?: unknown;
    };
    staging = typeof raw.staging === 'string' ? raw.staging : '';
    if (!staging || !existsSync(join(staging, 'data', 'app.db'))) {
      throw new Error('staging database not found');
    }

    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const dataDir = join(userData, 'data');
    await mkdir(dataDir, { recursive: true, mode: 0o700 });

    const currentDb = join(dataDir, 'app.db');
    if (existsSync(currentDb)) {
      await copyFile(currentDb, join(dataDir, `app.db.bak-${stamp}`));
    }
    await copyFile(join(staging, 'data', 'app.db'), currentDb);
    for (const suffix of ['-wal', '-shm']) {
      await rm(`${currentDb}${suffix}`, { force: true }).catch(() => undefined);
    }
    await rewriteRestoredScreenshotPaths(currentDb, join(userData, 'files', 'screenshots'));

    const restoreDirectory = async (relative: string): Promise<void> => {
      const source = join(staging, relative);
      if (!existsSync(source)) return;
      const target = join(userData, relative);
      if (existsSync(target)) {
        const backup = `${target}.bak-${stamp}`;
        if (existsSync(backup)) await rm(backup, { recursive: true, force: true });
        await rename(target, backup);
      }
      await mkdir(dirname(target), { recursive: true, mode: 0o700 });
      await rename(source, target);
    };

    await restoreDirectory('files/cv');
    await restoreDirectory('files/screenshots');
    await rm(staging, { recursive: true, force: true });
    await rm(marker, { force: true });
    logger.info('restore applied', { stamp });
  } catch (error) {
    logger.error('restore apply failed', {
      error: error instanceof Error ? error.message : String(error),
    });
    await rename(marker, `${marker}.failed`).catch(() => undefined);
  }
}
