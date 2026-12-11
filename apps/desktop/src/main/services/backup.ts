import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { app, dialog } from 'electron';
import AdmZip from 'adm-zip';
import { createClient } from '@libsql/client';
import type { DataExportResult } from '@shared/contracts';
import { APP_EDITION } from '@shared/edition';
import { logger } from '../logger';
import { getDatabase } from './database';

function timestamp(): string {
  return new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
}

/**
 * Экспортирует пользовательские данные в ZIP: копию БД без таблицы secrets,
 * CV и скриншоты dry-run. Профиль браузера, cookies и ключ API не включаются.
 */
export async function exportUserData(): Promise<DataExportResult> {
  const defaultName = `ai-job-hunter-${APP_EDITION}-backup-${timestamp()}.zip`;
  const selection = await dialog.showSaveDialog({
    title: 'Экспорт данных AI Job Hunter',
    defaultPath: defaultName,
    filters: [{ name: 'ZIP', extensions: ['zip'] }],
  });

  if (selection.canceled || !selection.filePath) {
    return { exported: false, path: null, message: 'Экспорт отменён' };
  }

  const userData = app.getPath('userData');
  const temporary = await mkdtemp(join(tmpdir(), 'ajh-backup-'));
  const databaseCopy = join(temporary, 'app.db');

  try {
    // VACUUM INTO даёт консистентную копию даже при включённом WAL.
    const escaped = databaseCopy.replace(/'/g, "''");
    await getDatabase().client.execute(`VACUUM INTO '${escaped}'`);

    // Ключ API хранится в secrets в зашифрованном виде, но в бэкап его не кладём.
    const copy = createClient({ url: `file:${databaseCopy}` });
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
            app: 'AI Job Hunter',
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
        'Резервная копия AI Job Hunter.\n' +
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
    await rm(temporary, { recursive: true, force: true });
  }
}
