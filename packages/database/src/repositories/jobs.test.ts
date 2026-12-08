import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { sourceCreateSchema } from '@ai-job-hunter/domain';
import { createDatabase, type AppDatabase } from '../client';
import { createSource } from './sources';
import { getJob, listJobs, saveCollectedJobs } from './jobs';

type CollectedJob = Parameters<typeof saveCollectedJobs>[2][number];

let directory = '';
let database: AppDatabase;

function job(overrides: Partial<CollectedJob> = {}): CollectedJob {
  return {
    externalId: '900001',
    canonicalUrl: 'https://djinni.co/jobs/900001-senior-frontend-developer/',
    title: 'Senior Frontend Developer (React)',
    company: 'Acme',
    description: 'Build UI with React and TypeScript.',
    location: 'PRT',
    workFormat: 'remote',
    employmentType: 'full-time',
    salaryMin: 3000,
    salaryMax: 4000,
    salaryCurrency: 'USD',
    salaryPeriod: 'monthly',
    requirements: [],
    publishedAt: '2026-12-08T10:00:00.000Z',
    ...overrides,
  };
}

beforeEach(async () => {
  directory = mkdtempSync(join(tmpdir(), 'ajh-jobs-'));
  database = await createDatabase({ file: join(directory, 'test.db') });
});

afterEach(() => {
  database.close();
  rmSync(directory, { recursive: true, force: true });
});

async function makeSource(
  url = 'https://djinni.co/jobs/?primary_keyword=Fullstack',
): Promise<string> {
  const created = await createSource(
    database.db,
    sourceCreateSchema.parse({
      name: 'Djinni — Fullstack',
      searchUrl: url,
      adapterKey: 'djinni',
    }),
  );
  return created.id;
}

describe('jobs repository', () => {
  it('inserts jobs once and updates them on repeated scans', async () => {
    const sourceId = await makeSource();

    const first = await saveCollectedJobs(database.db, sourceId, [job()]);
    expect(first).toEqual({ created: 1, updated: 0 });

    const second = await saveCollectedJobs(database.db, sourceId, [
      job({ title: 'Senior Frontend Developer (React) — updated' }),
    ]);
    expect(second).toEqual({ created: 0, updated: 1 });

    const rows = await listJobs(database.db, { limit: 10, offset: 0 });
    expect(rows.total).toBe(1);
    expect(rows.items[0]?.title).toContain('updated');
  });

  it('suppresses cross-source duplicates by canonical URL', async () => {
    const firstSource = await makeSource('https://djinni.co/jobs/?primary_keyword=React');
    const secondSource = await makeSource('https://djinni.co/jobs/?primary_keyword=JavaScript');

    await saveCollectedJobs(database.db, firstSource, [job()]);
    await saveCollectedJobs(database.db, secondSource, [job({ externalId: 'other-id' })]);

    const rows = await listJobs(database.db, { limit: 10, offset: 0 });
    expect(rows.total).toBe(1);
  });

  it('filters by search, status and source', async () => {
    const sourceId = await makeSource();
    await saveCollectedJobs(database.db, sourceId, [
      job(),
      job({
        externalId: '900002',
        canonicalUrl: 'https://djinni.co/jobs/900002-fullstack-developer/',
        title: 'Fullstack Developer',
        company: 'Beta Studio',
      }),
    ]);

    const bySearch = await listJobs(database.db, {
      limit: 10,
      offset: 0,
      search: 'Beta',
    });
    expect(bySearch.total).toBe(1);
    expect(bySearch.items[0]?.company).toBe('Beta Studio');

    const byStatus = await listJobs(database.db, {
      limit: 10,
      offset: 0,
      statuses: ['DISCOVERED'],
    });
    expect(byStatus.total).toBe(2);

    const byWrongStatus = await listJobs(database.db, {
      limit: 10,
      offset: 0,
      statuses: ['APPLIED'],
    });
    expect(byWrongStatus.total).toBe(0);

    const bySource = await listJobs(database.db, {
      limit: 10,
      offset: 0,
      sourceId,
    });
    expect(bySource.total).toBe(2);
  });

  it('returns full job details for the detail view', async () => {
    const sourceId = await makeSource();
    const saved = await listJobs(database.db, { limit: 1, offset: 0 });
    expect(saved.total).toBe(0);

    await saveCollectedJobs(database.db, sourceId, [job()]);
    const list = await listJobs(database.db, { limit: 1, offset: 0 });
    const id = list.items[0]?.id;
    expect(id).toBeTruthy();

    const detail = await getJob(database.db, id!);
    expect(detail?.description).toContain('React and TypeScript');
    expect(detail?.sourceName).toBe('Djinni — Fullstack');
    expect(detail?.workFormat).toBe('remote');
  });
});
