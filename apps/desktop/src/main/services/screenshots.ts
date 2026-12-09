import { mkdir, readdir, stat, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { app } from 'electron';
import { logger } from '../logger';

export const MAX_SCREENSHOTS = 100;
export const MAX_SCREENSHOT_BYTES = 200 * 1024 * 1024;
export const MAX_SCREENSHOT_AGE_DAYS = 30;

export function screenshotsDirectory(): string {
  return join(app.getPath('userData'), 'files', 'screenshots');
}

export interface ScreenshotCleanupResult {
  removed: number;
  freedBytes: number;
}

/**
 * Чистит старые отладочные снимки. Политика:
 * - хранить не больше 100 файлов;
 * - не больше 200 МБ суммарно;
 * - удалять файлы старше 30 дней.
 * Последний (самый новый) снимок сохраняется, если он не превышает общий лимит.
 */
export async function pruneScreenshots(
  directory = screenshotsDirectory(),
): Promise<ScreenshotCleanupResult> {
  await mkdir(directory, { recursive: true, mode: 0o700 });

  const entries = await readdir(directory, { withFileTypes: true });
  const files: Array<{ path: string; size: number; mtimeMs: number }> = [];

  for (const entry of entries) {
    if (!entry.isFile() || !/\.(png|jpe?g)$/i.test(entry.name)) continue;
    const path = join(directory, entry.name);
    try {
      const info = await stat(path);
      files.push({ path, size: info.size, mtimeMs: info.mtimeMs });
    } catch {
      // Файл мог исчезнуть между readdir и stat.
    }
  }

  files.sort((a, b) => b.mtimeMs - a.mtimeMs);

  const cutoff = Date.now() - MAX_SCREENSHOT_AGE_DAYS * 24 * 60 * 60 * 1000;
  let totalBytes = 0;
  let removed = 0;
  let freedBytes = 0;

  for (const [index, file] of files.entries()) {
    const tooOld = file.mtimeMs < cutoff;
    const tooMany = index >= MAX_SCREENSHOTS;
    const tooLarge = totalBytes + file.size > MAX_SCREENSHOT_BYTES;

    if (tooOld || tooMany || tooLarge) {
      try {
        await unlink(file.path);
        removed += 1;
        freedBytes += file.size;
      } catch {
        // Не критично: следующий запуск попробует снова.
      }
      continue;
    }

    totalBytes += file.size;
  }

  if (removed > 0) {
    logger.info('screenshot cleanup', { removed, freedBytes, keptBytes: totalBytes });
  }

  return { removed, freedBytes };
}
