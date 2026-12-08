import type { Client } from '@libsql/client';
import journal from '../drizzle/meta/_journal.json';

interface JournalEntry {
  idx: number;
  tag: string;
  when: number;
}

interface Journal {
  entries: JournalEntry[];
}

/**
 * SQL-миграции инлайнятся в бандл на этапе сборки (`?raw`), поэтому приложение
 * не зависит от внешней папки `drizzle/` в установленном виде и не может
 * «потерять» миграции при упаковке.
 */
const sqlFiles = import.meta.glob('../drizzle/*.sql', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

export interface Migration {
  tag: string;
  sql: string;
}

const MIGRATIONS_TABLE = '__app_migrations';
const STATEMENT_BREAKPOINT = '--> statement-breakpoint';

export function loadMigrations(): Migration[] {
  const entries = (journal as Journal).entries ?? [];
  const sorted = [...entries].sort((a, b) => a.idx - b.idx);

  return sorted.map((entry) => {
    const key = Object.keys(sqlFiles).find((path) => path.endsWith(`/${entry.tag}.sql`));
    if (!key) {
      throw new Error(`Migration SQL not found for tag "${entry.tag}"`);
    }
    return { tag: entry.tag, sql: sqlFiles[key] as string };
  });
}

/**
 * Применяет недостающие миграции. Каждая миграция выполняется одним batch:
 * libsql выполняет batch транзакционно, поэтому SQL миграции и запись в
 * `__app_migrations` применяются атомарно. Повторный вызов идемпотентен.
 */
export async function runMigrations(client: Client): Promise<string[]> {
  await client.execute(
    `CREATE TABLE IF NOT EXISTS ${MIGRATIONS_TABLE} (
       tag TEXT PRIMARY KEY NOT NULL,
       applied_at INTEGER NOT NULL
     );`,
  );

  const existing = await client.execute(`SELECT tag FROM ${MIGRATIONS_TABLE}`);
  const alreadyApplied = new Set(existing.rows.map((row) => String(row['tag'])));
  const newlyApplied: string[] = [];

  for (const migration of loadMigrations()) {
    if (alreadyApplied.has(migration.tag)) continue;

    const statements = migration.sql
      .split(STATEMENT_BREAKPOINT)
      .map((statement) => statement.trim())
      .filter((statement) => statement.length > 0);

    await client.batch(
      [
        ...statements.map((sql) => ({ sql })),
        {
          sql: `INSERT INTO ${MIGRATIONS_TABLE} (tag, applied_at) VALUES (?, ?)`,
          args: [migration.tag, Date.now()],
        },
      ],
      'write',
    );

    newlyApplied.push(migration.tag);
  }

  return newlyApplied;
}

export async function countAppliedMigrations(client: Client): Promise<number> {
  const result = await client.execute(`SELECT COUNT(*) AS count FROM ${MIGRATIONS_TABLE}`);
  const value = result.rows[0]?.['count'];
  return value === undefined || value === null ? 0 : Number(value);
}
