import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  defaultLimitSettings,
  limitSettingsSchema,
  sourceCreateSchema,
  type SourceSeed,
} from '@ai-job-hunter/domain';
import { createDatabase, type AppDatabase } from '../client';
import { appSettings } from '../schema';
import {
  countSources,
  createSource,
  deleteSource,
  listSources,
  reorderSources,
  seedSources,
  updateSource,
} from './sources';
import { getSetting, setSetting } from './settings';
import { getCandidateProfile, saveCandidateProfile } from './profile';
import { deleteSecret, getSecret, setSecret } from './secrets';

let directory = '';
let database: AppDatabase;

const seeds: SourceSeed[] = [
  {
    name: 'Work.ua — React',
    searchUrl: 'https://www.work.ua/jobs-react/',
    adapterKey: 'workua',
    scanIntervalMinutes: 120,
    notes: '',
  },
  {
    name: 'Djinni — Fullstack',
    searchUrl: 'https://djinni.co/jobs/?primary_keyword=Fullstack',
    adapterKey: 'djinni',
    scanIntervalMinutes: 90,
    notes: 'test',
  },
];

beforeEach(async () => {
  directory = mkdtempSync(join(tmpdir(), 'ajh-repo-'));
  database = await createDatabase({ file: join(directory, 'test.db') });
});

afterEach(() => {
  database.close();
  rmSync(directory, {
    recursive: true,
    force: true,
    // Windows не всегда освобождает файл SQLite сразу после close().
    maxRetries: 20,
    retryDelay: 250,
  });
});

describe('sources repository', () => {
  it('seeds only when the table is empty', async () => {
    const first = await seedSources(database.db, seeds);
    const second = await seedSources(database.db, seeds);

    expect(first).toBe(2);
    expect(second).toBe(0);

    const rows = await listSources(database.db);
    expect(rows).toHaveLength(2);
    expect(rows.map((row) => row.sortOrder)).toEqual([1, 2]);
    expect(rows[0]?.domain).toBe('work.ua');
    expect(rows[1]?.domain).toBe('djinni.co');
  });

  it('creates, updates and deletes a source', async () => {
    const input = sourceCreateSchema.parse({
      name: 'Work.ua — Frontend',
      searchUrl: 'https://www.work.ua/jobs-frontend/',
      adapterKey: 'workua',
    });

    const created = await createSource(database.db, input);
    expect(created.domain).toBe('work.ua');
    expect(created.enabled).toBe(true);

    const updated = await updateSource(database.db, {
      id: created.id,
      name: 'Work.ua — Frontend (обновлён)',
      searchUrl: 'https://jobs.dou.ua/vacancies/?category=Front+End',
      enabled: false,
    });

    expect(updated?.name).toBe('Work.ua — Frontend (обновлён)');
    expect(updated?.domain).toBe('dou.ua');
    expect(updated?.enabled).toBe(false);

    expect(await deleteSource(database.db, created.id)).toBe(true);
    expect(await countSources(database.db)).toBe(0);
  });

  it('reorders sources', async () => {
    await seedSources(database.db, seeds);
    const rows = await listSources(database.db);
    const ids = rows.map((row) => row.id).reverse();

    await reorderSources(database.db, ids);
    const reordered = await listSources(database.db);

    expect(reordered.map((row) => row.id)).toEqual(ids);
    expect(reordered.map((row) => row.sortOrder)).toEqual([1, 2]);
  });
});

describe('settings repository', () => {
  it('round-trips validated settings', async () => {
    const stored = await setSetting(
      database.db,
      'settings.limits',
      limitSettingsSchema,
      defaultLimitSettings(),
    );
    expect(stored.maxApplicationsPerDay).toBe(5);

    const loaded = await getSetting(
      database.db,
      'settings.limits',
      limitSettingsSchema,
      defaultLimitSettings(),
    );
    expect(loaded).toEqual(stored);
  });

  it('falls back when stored JSON is corrupted', async () => {
    await database.db.insert(appSettings).values({ key: 'broken', valueJson: '{not json' });

    const loaded = await getSetting(database.db, 'broken', limitSettingsSchema, {
      maxApplicationsPerRun: 9,
      maxApplicationsPerDay: 9,
      allowRealSubmission: false,
      minActionDelayMs: 900,
      maxActionDelayMs: 900,
      sourceCooldownMinutes: 9,
      maxPagesPerSource: 20,
    });

    expect(loaded.maxApplicationsPerRun).toBe(9);
  });

  it('falls back when stored value does not match the schema', async () => {
    await database.db
      .insert(appSettings)
      .values({ key: 'invalid', valueJson: JSON.stringify({ unexpected: true }) });

    const loaded = await getSetting(
      database.db,
      'invalid',
      limitSettingsSchema,
      defaultLimitSettings(),
    );
    expect(loaded.maxApplicationsPerDay).toBe(5);
  });
});

describe('profile repository', () => {
  it('returns a safe default profile before the first save', async () => {
    const profile = await getCandidateProfile(database.db);

    expect(profile.fullName).toBe('');
    expect(profile.exclusions[0]?.id).toBe('military-defense');
  });

  it('persists settings and profile across a restart', async () => {
    await setSetting(database.db, 'settings.ai', limitSettingsSchema, {
      maxApplicationsPerRun: 2,
      maxApplicationsPerDay: 7,
      allowRealSubmission: false,
      minActionDelayMs: 2500,
      maxActionDelayMs: 2500,
      sourceCooldownMinutes: 45,
      maxPagesPerSource: 20,
    });

    const profile = await getCandidateProfile(database.db);
    await saveCandidateProfile(database.db, { ...profile, fullName: 'Persisted Candidate' });

    database.close();
    database = await createDatabase({ file: join(directory, 'test.db') });

    const limits = await getSetting(
      database.db,
      'settings.ai',
      limitSettingsSchema,
      defaultLimitSettings(),
    );
    expect(limits.maxApplicationsPerDay).toBe(7);
    expect((await getCandidateProfile(database.db)).fullName).toBe('Persisted Candidate');
  });

  it('persists and reloads a profile', async () => {
    const profile = await getCandidateProfile(database.db);
    const saved = await saveCandidateProfile(database.db, {
      ...profile,
      fullName: 'Test Candidate',
      mainTechnologies: ['React', 'TypeScript'],
    });

    expect(saved.fullName).toBe('Test Candidate');

    const loaded = await getCandidateProfile(database.db);
    expect(loaded.fullName).toBe('Test Candidate');
    expect(loaded.mainTechnologies).toEqual(['React', 'TypeScript']);
  });
});

describe('secrets repository', () => {
  it('stores ciphertext as opaque text', async () => {
    await setSecret(database.db, 'ai.apiKey', 'base64-ciphertext');
    expect(await getSecret(database.db, 'ai.apiKey')).toBe('base64-ciphertext');

    await deleteSecret(database.db, 'ai.apiKey');
    expect(await getSecret(database.db, 'ai.apiKey')).toBeUndefined();
  });
});
