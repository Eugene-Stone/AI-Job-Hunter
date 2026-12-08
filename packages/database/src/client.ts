import { chmodSync, existsSync } from 'node:fs';
import { createClient, type Client } from '@libsql/client';
import { drizzle, type LibSQLDatabase } from 'drizzle-orm/libsql';
import { countAppliedMigrations, runMigrations } from './migrations';
import { schema } from './schema';

export type AppDb = LibSQLDatabase<typeof schema>;

export interface CreateDatabaseOptions {
  /** Путь к файлу БД или ':memory:'. */
  file: string;
}

export interface AppDatabase {
  db: AppDb;
  client: Client;
  file: string;
  /** Миграции, применённые именно в этом вызове. */
  appliedMigrations: string[];
  /** Всего миграций, применённых к БД. */
  schemaVersion: number;
  close(): void;
}

function restrictPermissions(file: string): void {
  if (process.platform === 'win32' || file === ':memory:') return;
  if (!existsSync(file)) return;
  try {
    chmodSync(file, 0o600);
  } catch {
    // Права — best effort: на некоторых ФС chmod может быть недоступен.
  }
}

/**
 * Открывает БД, включает внешние ключи и применяет миграции.
 *
 * Драйвер — libsql (N-API): один бинарник работает и в Node (тесты), и в
 * Electron main, без пересборки под ABI и без компилятора на Windows.
 */
export async function createDatabase({ file }: CreateDatabaseOptions): Promise<AppDatabase> {
  const client = createClient({ url: file === ':memory:' ? ':memory:' : `file:${file}` });

  await client.execute('PRAGMA foreign_keys = ON');
  await client.execute('PRAGMA busy_timeout = 5000');

  const appliedMigrations = await runMigrations(client);
  const db = drizzle(client, { schema });
  const schemaVersion = await countAppliedMigrations(client);

  restrictPermissions(file);

  return {
    db,
    client,
    file,
    appliedMigrations,
    schemaVersion,
    close: () => {
      client.close();
    },
  };
}
