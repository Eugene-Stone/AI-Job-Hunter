import { cpSync, existsSync, renameSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';

/**
 * Имена каталогов данных прежнего бренда. Используются только для одноразового
 * переноса данных при первом запуске после переименования приложения.
 */
export const LEGACY_APP_NAMES = ['AI Job Hunter', 'AI Job Hunter Personal'] as const;

const APP_DATA_ENTRIES = ['data', 'files', 'browser-profiles'] as const;

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Есть ли в каталоге пользовательские данные, а не только кеши Electron. */
function hasAppData(directory: string): boolean {
  return APP_DATA_ENTRIES.some((entry) => existsSync(join(directory, entry)));
}

export type LegacyUserDataMigration =
  | { migrated: true; source: string }
  | { migrated: false; reason: 'target-has-data' | 'no-legacy-data' | 'failed'; error?: string };

/**
 * Одноразово переносит каталог данных прежнего имени приложения в новый.
 *
 * Electron выводит `userData` из имени приложения, поэтому после переименования
 * база, профиль, CV и профиль браузера оказались бы в старом каталоге. Функция
 * вызывается до создания single-instance lock и открытия БД.
 *
 * Новый каталог мог быть создан Electron пустым или с одними кешами — в этом
 * случае он удаляется и заменяется старым. Если новый каталог уже содержит
 * пользовательские данные, перенос не выполняется.
 */
export function migrateLegacyUserData(
  target: string,
  legacyNames: readonly string[] = LEGACY_APP_NAMES,
): LegacyUserDataMigration {
  if (hasAppData(target)) {
    return { migrated: false, reason: 'target-has-data' };
  }

  const parent = dirname(target);
  const source = legacyNames
    .map((name) => join(parent, name))
    .find((candidate) => candidate !== target && hasAppData(candidate));

  if (!source) {
    return { migrated: false, reason: 'no-legacy-data' };
  }

  if (existsSync(target)) {
    try {
      rmSync(target, { recursive: true, force: true });
    } catch (error) {
      // Каталог мог быть занят процессами Electron; перенос пропускаем, но
      // приложение должно запуститься.
      return { migrated: false, reason: 'failed', error: errorMessage(error) };
    }
  }

  try {
    renameSync(source, target);
    return { migrated: true, source };
  } catch {
    // rename может не сработать между разными файловыми системами — копируем.
    try {
      cpSync(source, target, { recursive: true });
    } catch (error) {
      rmSync(target, { recursive: true, force: true });
      return { migrated: false, reason: 'failed', error: errorMessage(error) };
    }
  }

  // Копия уже создана; старый каталог можно удалить. Если не получится,
  // оставляем его как резервную копию — данные в новом каталоге уже есть.
  rmSync(source, { recursive: true, force: true });
  return { migrated: true, source };
}
