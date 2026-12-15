import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { sourceCreateSchema } from '@ai-vacancy-hunter/domain';
import { createDatabase, type AppDatabase } from '../client';
import { removeTestDir } from '../test-support/remove-test-dir';
import {
  countJobsForEvaluation,
  listJobsForEvaluation,
} from './evaluations';
import { saveCollectedJobs, setJobFormAnalysis } from './jobs';
import { createSource } from './sources';

type CollectedJob = Parameters<typeof saveCollectedJobs>[2][number];

let directory = '';
let database: AppDatabase;

function job(index: number): CollectedJob {
  return {
    externalId: `90000${index}`,
    canonicalUrl: `https://djinni.co/jobs/90000${index}-react-developer/`,
    title: `React Developer ${index}`,
    company: 'Acme',
    description: 'Build UI with React and TypeScript.',
    location: 'remote',
    workFormat: 'remote',
    employmentType: 'full-time',
    salaryMin: 3000,
    salaryMax: 4000,
    salaryCurrency: 'USD',
    salaryPeriod: 'monthly',
    requirements: [],
    publishedAt: '2026-12-08T10:00:00.000Z',
  };
}

beforeEach(async () => {
  directory = mkdtempSync(join(tmpdir(), 'avh-evaluations-'));
  database = await createDatabase({ file: join(directory, 'test.db') });
});

afterEach(async () => {
  database.close();
  await removeTestDir(directory);
}, 120_000);

describe('evaluation pending jobs', () => {
  it('counts and filters pending jobs by form classification', async () => {
    const source = await createSource(
      database.db,
      sourceCreateSchema.parse({
        name: 'Djinni — React',
        searchUrl: 'https://djinni.co/jobs/?primary_keyword=React',
        adapterKey: 'djinni',
      }),
    );
    const inserted = await saveCollectedJobs(database.db, source.id, [
      job(1),
      job(2),
      job(3),
    ]);
    expect(inserted.created).toBe(3);

    const rows = await listJobsForEvaluation(
      database.db,
      ['DISCOVERED', 'EXTRACTED', 'EVALUATION_PENDING'],
      10,
    );
    expect(rows).toHaveLength(3);

    await setJobFormAnalysis(
      database.db,
      rows[0]!.id,
      JSON.stringify({ classification: 'SIMPLE', analysisVersion: 1 }),
      1,
    );
    await setJobFormAnalysis(
      database.db,
      rows[1]!.id,
      JSON.stringify({ classification: 'SIMPLE', analysisVersion: 1 }),
      1,
    );
    await setJobFormAnalysis(
      database.db,
      rows[2]!.id,
      JSON.stringify({ classification: 'COMPLEX', analysisVersion: 1 }),
      1,
    );

    const statuses = ['DISCOVERED', 'EXTRACTED', 'EVALUATION_PENDING'];
    expect(await countJobsForEvaluation(database.db, statuses)).toBe(3);
    expect(await countJobsForEvaluation(database.db, statuses, 'SIMPLE')).toBe(2);
    expect(await listJobsForEvaluation(database.db, statuses, 10, 'SIMPLE')).toHaveLength(2);
    expect(await listJobsForEvaluation(database.db, statuses, 10, 'COMPLEX')).toHaveLength(1);
  });
});
