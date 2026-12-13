import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { app } from 'electron';
import { createDatabase, type AppDatabase } from '@ai-vacancy-hunter/database';
import type { DbHealth } from '@shared/contracts';
import { logger } from '../logger';

let database: AppDatabase | undefined;
let databaseError: string | undefined;

export async function initDatabase(): Promise<AppDatabase> {
  if (database) return database;

  // Данные приложения лежат только в userData, никогда в репозитории.
  const directory = join(app.getPath('userData'), 'data');
  mkdirSync(directory, { recursive: true, mode: 0o700 });

  const file = join(directory, 'app.db');
  const opened = await createDatabase({ file });

  logger.info('database opened', {
    file,
    schemaVersion: opened.schemaVersion,
    appliedMigrations: opened.appliedMigrations,
  });

  database = opened;
  databaseError = undefined;
  return opened;
}

export function getDatabase(): AppDatabase {
  if (!database) {
    throw new Error('Database is not initialized');
  }
  return database;
}

export function getDbHealth(): DbHealth {
  if (!database) {
    return {
      status: 'error',
      file: '',
      schemaVersion: 0,
      appliedMigrations: [],
      message: databaseError ?? 'База данных не инициализирована',
    };
  }

  return {
    status: 'ok',
    file: database.file,
    schemaVersion: database.schemaVersion,
    appliedMigrations: database.appliedMigrations,
  };
}

export function closeDatabase(): void {
  if (!database) return;

  try {
    database.close();
    logger.info('database closed');
  } catch (error) {
    logger.warn('database close failed', {
      error: error instanceof Error ? error.message : String(error),
    });
  } finally {
    database = undefined;
  }
}

export function setDatabaseError(message: string): void {
  databaseError = message;
}
