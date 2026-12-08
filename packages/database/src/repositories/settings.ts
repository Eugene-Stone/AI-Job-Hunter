import { type ZodType } from 'zod';
import { eq } from 'drizzle-orm';
import type { AppDb } from '../client';
import { appSettings } from '../schema';

/**
 * Настройки хранятся как JSON-значения и всегда валидируются схемой при чтении
 * и записи. Повреждённое значение не роняет приложение: возвращается fallback.
 */
export async function getSetting<T>(
  db: AppDb,
  key: string,
  schema: ZodType<T>,
  fallback: T,
): Promise<T> {
  const rows = await db.select().from(appSettings).where(eq(appSettings.key, key)).limit(1);
  const row = rows[0];
  if (!row) return fallback;

  try {
    const parsed = schema.safeParse(JSON.parse(row.valueJson) as unknown);
    return parsed.success ? parsed.data : fallback;
  } catch {
    return fallback;
  }
}

export async function setSetting<T>(
  db: AppDb,
  key: string,
  schema: ZodType<T>,
  value: T,
): Promise<T> {
  const parsed = schema.parse(value);
  const valueJson = JSON.stringify(parsed);

  await db
    .insert(appSettings)
    .values({ key, valueJson })
    .onConflictDoUpdate({
      target: appSettings.key,
      set: { valueJson, updatedAt: new Date() },
    });

  return parsed;
}

export async function deleteSetting(db: AppDb, key: string): Promise<void> {
  await db.delete(appSettings).where(eq(appSettings.key, key));
}
