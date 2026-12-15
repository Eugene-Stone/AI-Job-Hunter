import { randomUUID } from 'node:crypto';
import { asc, count, eq, like, max, or } from 'drizzle-orm';
import {
  baseDomainFromUrl,
  type SourceCreateInput,
  type SourceSeed,
  type SourceUpdateInput,
} from '@ai-vacancy-hunter/domain';
import type { AppDb } from '../client';
import { sources } from '../schema';

export type SourceRecord = typeof sources.$inferSelect;

export async function listSources(db: AppDb): Promise<SourceRecord[]> {
  return db.select().from(sources).orderBy(asc(sources.sortOrder), asc(sources.name));
}

export async function countSources(db: AppDb): Promise<number> {
  const rows = await db.select({ value: count() }).from(sources);
  return rows[0]?.value ?? 0;
}

async function nextSortOrder(db: AppDb): Promise<number> {
  const rows = await db.select({ value: max(sources.sortOrder) }).from(sources);
  return Number(rows[0]?.value ?? 0) + 1;
}

export async function createSource(db: AppDb, input: SourceCreateInput): Promise<SourceRecord> {
  const rows = await db
    .insert(sources)
    .values({
      id: randomUUID(),
      name: input.name,
      domain: baseDomainFromUrl(input.searchUrl),
      searchUrl: input.searchUrl,
      adapterKey: input.adapterKey,
      enabled: input.enabled,
      scanIntervalMinutes: input.scanIntervalMinutes,
      notes: input.notes,
      sortOrder: await nextSortOrder(db),
    })
    .returning();

  const created = rows[0];
  if (!created) throw new Error('Failed to create source');
  return created;
}

export async function updateSource(
  db: AppDb,
  input: SourceUpdateInput,
): Promise<SourceRecord | undefined> {
  const patch: Partial<typeof sources.$inferInsert> = { updatedAt: new Date() };

  if (input.name !== undefined) patch.name = input.name;
  if (input.adapterKey !== undefined) patch.adapterKey = input.adapterKey;
  if (input.enabled !== undefined) patch.enabled = input.enabled;
  if (input.scanIntervalMinutes !== undefined)
    patch.scanIntervalMinutes = input.scanIntervalMinutes;
  if (input.notes !== undefined) patch.notes = input.notes;
  if (input.searchUrl !== undefined) {
    patch.searchUrl = input.searchUrl;
    patch.domain = baseDomainFromUrl(input.searchUrl);
  }

  const rows = await db.update(sources).set(patch).where(eq(sources.id, input.id)).returning();
  return rows[0];
}

export async function deleteSource(db: AppDb, id: string): Promise<boolean> {
  const rows = await db.delete(sources).where(eq(sources.id, id)).returning({ id: sources.id });
  return rows.length > 0;
}

export async function reorderSources(db: AppDb, ids: readonly string[]): Promise<void> {
  for (const [index, id] of ids.entries()) {
    await db
      .update(sources)
      .set({ sortOrder: index + 1, updatedAt: new Date() })
      .where(eq(sources.id, id));
  }
}

/**
 * Идемпотентный seed: срабатывает только если таблица источников пуста.
 * Возвращает число созданных записей.
 */
export async function seedSources(db: AppDb, seeds: readonly SourceSeed[]): Promise<number> {
  if ((await countSources(db)) > 0) return 0;

  for (const [index, seed] of seeds.entries()) {
    await db.insert(sources).values({
      id: randomUUID(),
      name: seed.name,
      domain: baseDomainFromUrl(seed.searchUrl),
      searchUrl: seed.searchUrl,
      adapterKey: seed.adapterKey,
      enabled: seed.enabled ?? true,
      scanIntervalMinutes: seed.scanIntervalMinutes,
      notes: seed.notes,
      sortOrder: index + 1,
    });
  }

  return seeds.length;
}

/** Помечает источник как требующий внимания (CAPTCHA, 403, сбой отправки). */
export async function markSourceAttention(db: AppDb, id: string, error: string): Promise<void> {
  await db
    .update(sources)
    .set({ lastError: error, updatedAt: new Date() })
    .where(eq(sources.id, id));
}

/**
 * Убирает устаревшие ошибки источников о незапущенном браузере:
 * после успешного запуска браузера они больше не актуальны.
 */
export async function clearBrowserNotRunningErrors(db: AppDb): Promise<number> {
  const rows = await db
    .update(sources)
    .set({ lastError: null, updatedAt: new Date() })
    .where(
      or(
        like(sources.lastError, '%Браузер не запущен%'),
        like(sources.lastError, '%Браузер ещё не запущен%'),
      ),
    )
    .returning({ id: sources.id });
  return rows.length;
}
