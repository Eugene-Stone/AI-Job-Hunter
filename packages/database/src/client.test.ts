import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDatabase, type AppDatabase } from './client';
import { jobs, sources } from './schema';

let directory = '';
let database: AppDatabase | undefined;

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'ajh-db-'));
});

afterEach(() => {
  database?.close();
  database = undefined;
  rmSync(directory, {
    recursive: true,
    force: true,
    // Windows не всегда освобождает файл SQLite сразу после close().
    maxRetries: 20,
    retryDelay: 250,
  });
});

async function open(name = 'test.db'): Promise<AppDatabase> {
  database = await createDatabase({ file: join(directory, name) });
  return database;
}

describe('database migrations', () => {
  it('creates the schema on first open', async () => {
    const appDb = await open();

    expect(appDb.appliedMigrations.length).toBeGreaterThan(0);
    expect(appDb.schemaVersion).toBe(appDb.appliedMigrations.length);

    const result = await appDb.client.execute(
      "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name",
    );
    const names = result.rows.map((row) => String(row['name']));

    for (const expected of [
      'applications',
      'app_settings',
      'candidate_profile',
      'job_evaluations',
      'jobs',
      'review_items',
      'scan_runs',
      'secrets',
      'sources',
      'tasks',
    ]) {
      expect(names).toContain(expected);
    }
  });

  it('is idempotent across restarts', async () => {
    const first = await open();
    const appliedFirst = first.appliedMigrations.length;
    first.close();

    const second = await createDatabase({ file: join(directory, 'test.db') });
    database = second;

    expect(second.appliedMigrations).toEqual([]);
    expect(second.schemaVersion).toBe(appliedFirst);
  });

  it('enables foreign keys', async () => {
    const appDb = await open();
    const result = await appDb.client.execute('PRAGMA foreign_keys');
    expect(Number(result.rows[0]?.['foreign_keys'])).toBe(1);
  });
});

describe('database constraints', () => {
  it('stores a source and a job', async () => {
    const appDb = await open();
    const sourceId = randomUUID();

    await appDb.db.insert(sources).values({
      id: sourceId,
      name: 'Djinni — Fullstack',
      domain: 'djinni.co',
      searchUrl: 'https://djinni.co/jobs/?search_type=basic-search&primary_keyword=Fullstack',
      adapterKey: 'djinni',
    });

    await appDb.db.insert(jobs).values({
      id: randomUUID(),
      sourceId,
      canonicalUrl: 'https://djinni.co/jobs/123456-senior-frontend/',
      title: 'Senior Frontend Developer',
      status: 'DISCOVERED',
    });

    const rows = await appDb.db.select().from(jobs);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.title).toBe('Senior Frontend Developer');
  });

  it('rejects duplicate canonical URLs', async () => {
    const appDb = await open();
    const sourceId = randomUUID();

    await appDb.db.insert(sources).values({
      id: sourceId,
      name: 'Work.ua — React',
      domain: 'work.ua',
      searchUrl: 'https://www.work.ua/jobs-react/',
      adapterKey: 'workua',
    });

    const job = {
      id: randomUUID(),
      sourceId,
      canonicalUrl: 'https://www.work.ua/jobs/1/',
      title: 'React Developer',
    };

    await appDb.db.insert(jobs).values(job);
    await expect(appDb.db.insert(jobs).values({ ...job, id: randomUUID() })).rejects.toThrow();
  });

  it('cascades deletes from source to jobs', async () => {
    const appDb = await open();
    const sourceId = randomUUID();

    await appDb.db.insert(sources).values({
      id: sourceId,
      name: 'DOU — Front End',
      domain: 'jobs.dou.ua',
      searchUrl: 'https://jobs.dou.ua/vacancies/?category=Front+End',
      adapterKey: 'dou',
    });
    await appDb.db.insert(jobs).values({
      id: randomUUID(),
      sourceId,
      canonicalUrl: 'https://jobs.dou.ua/vacancies/1/',
      title: 'Frontend Developer',
    });

    await appDb.db.delete(sources);
    const rows = await appDb.db.select().from(jobs);
    expect(rows).toHaveLength(0);
  });
});
