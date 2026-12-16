import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { sourceCreateSchema } from '@ai-vacancy-hunter/domain';
import { eq } from 'drizzle-orm';
import { createDatabase, type AppDatabase } from '../client';
import { jobs } from '../schema';
import { removeTestDir } from '../test-support/remove-test-dir';
import { createSource } from './sources';
import {
  getJob,
  listJobs,
  markJobAppliedExternally,
  overrideJobStatus,
  saveCollectedJobs,
  setJobAppliedAt,
  setJobAvailability,
  setJobStatus,
} from './jobs';
import { getLatestEvaluation, resetAiFailureReviews, saveJobEvaluation } from './evaluations';
import {
  createReviewItemIfNeeded,
  getReviewItem,
  listReviewItems,
  updateReviewItem,
} from './reviews';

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
  directory = mkdtempSync(join(tmpdir(), 'avh-jobs-'));
  database = await createDatabase({ file: join(directory, 'test.db') });
});

afterEach(async () => {
  database.close();
  await removeTestDir(directory);
}, 120_000);

async function makeSource(
  url = 'https://djinni.co/jobs/?primary_keyword=Fullstack',
): Promise<string> {
  const created = await createSource(
    database.db,
    sourceCreateSchema.parse({
      name: 'Djinni вЂ” Fullstack',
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
      job({ title: 'Senior Frontend Developer (React) вЂ” updated' }),
    ]);
    expect(second).toEqual({ created: 0, updated: 1 });

    const rows = await listJobs(database.db, { limit: 10, offset: 0 });
    expect(rows.total).toBe(1);
    expect(rows.items[0]?.title).toContain('updated');
  });

  it('keeps list order stable when a job is updated at the same discovered time', async () => {
    const sourceId = await makeSource();
    await saveCollectedJobs(database.db, sourceId, [
      job({
        externalId: 'first',
        canonicalUrl: 'https://djinni.co/jobs/900001-first/',
        title: 'First job',
      }),
      job({
        externalId: 'second',
        canonicalUrl: 'https://djinni.co/jobs/900002-second/',
        title: 'Second job',
      }),
    ]);

    const sameTime = new Date('2026-12-15T10:00:00.000Z');
    await database.db
      .update(jobs)
      .set({ discoveredAt: sameTime, createdAt: sameTime })
      .where(eq(jobs.sourceId, sourceId));

    const before = await listJobs(database.db, { limit: 10, offset: 0 });
    expect(before.items.map((item) => item.title)).toEqual(['Second job', 'First job']);

    const first = before.items.find((item) => item.title === 'First job');
    expect(first).toBeTruthy();
    await overrideJobStatus(database.db, first!.id, 'REVIEW');

    const after = await listJobs(database.db, { limit: 10, offset: 0 });
    expect(after.items.map((item) => item.title)).toEqual(['Second job', 'First job']);
  });

  it('sorts applied jobs by application time, newest first', async () => {
    const sourceId = await makeSource();
    await saveCollectedJobs(database.db, sourceId, [
      job({
        externalId: 'a',
        canonicalUrl: 'https://djinni.co/jobs/900001-older-applied/',
      }),
      job({
        externalId: 'b',
        canonicalUrl: 'https://djinni.co/jobs/900002-newer-applied/',
      }),
    ]);

    const list = await listJobs(database.db, { limit: 10, offset: 0 });
    const first = list.items[0]!;
    const second = list.items[1]!;

    await markJobAppliedExternally(database.db, first.id);
    await markJobAppliedExternally(database.db, second.id);
    await setJobAppliedAt(database.db, first.id, new Date('2026-12-15T10:00:00.000Z'));
    await setJobAppliedAt(database.db, second.id, new Date('2026-12-15T12:00:00.000Z'));

    const applied = await listJobs(database.db, {
      limit: 10,
      offset: 0,
      statuses: ['APPLIED', 'APPLIED_MANUALLY'],
      sort: 'applied',
    });

    expect(applied.items.map((item) => item.id)).toEqual([second.id, first.id]);
  });

  it('honours a status resolver for deterministically excluded jobs', async () => {
    const sourceId = await makeSource();
    await saveCollectedJobs(database.db, sourceId, [job()], {
      statusFor: () => 'REJECTED',
    });

    const visible = await listJobs(database.db, { limit: 10, offset: 0 });
    expect(visible.total).toBe(0);

    const rejected = await listJobs(database.db, {
      limit: 10,
      offset: 0,
      statuses: ['REJECTED'],
    });
    expect(rejected.total).toBe(1);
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

  it('separates unavailable and rejected vacancies by rejection kind', async () => {
    const sourceId = await makeSource();
    await saveCollectedJobs(database.db, sourceId, [
      job(),
      job({
        externalId: '900002',
        canonicalUrl: 'https://djinni.co/jobs/900002-fullstack-developer/',
        title: 'Fullstack Developer',
      }),
    ]);
    const list = await listJobs(database.db, { limit: 10, offset: 0 });
    const unavailableId = list.items[0]?.id;
    const rejectedId = list.items[1]?.id;
    expect(unavailableId).toBeTruthy();
    expect(rejectedId).toBeTruthy();

    await overrideJobStatus(
      database.db,
      unavailableId!,
      'REJECTED',
      'РќРµС‚ С„РѕСЂРјС‹ РѕС‚РєР»РёРєР°',
      'UNAVAILABLE',
    );
    await overrideJobStatus(database.db, rejectedId!, 'REJECTED', 'AI РѕС‚РєР»РѕРЅРёР»', 'AI');

    const unavailable = await listJobs(database.db, {
      limit: 10,
      offset: 0,
      statuses: ['REJECTED'],
      rejectionKind: 'UNAVAILABLE',
    });
    expect(unavailable.total).toBe(1);
    expect(unavailable.items[0]?.id).toBe(unavailableId);

    const rejected = await listJobs(database.db, {
      limit: 10,
      offset: 0,
      statuses: ['REJECTED'],
      excludeRejectionKind: 'UNAVAILABLE',
    });
    expect(rejected.total).toBe(1);
    expect(rejected.items[0]?.id).toBe(rejectedId);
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
    expect(detail?.sourceName).toBe('Djinni вЂ” Fullstack');
    expect(detail?.workFormat).toBe('remote');
  });
});

describe('job evaluation persistence', () => {
  it('stores an evaluation and applies the status transition', async () => {
    const sourceId = await makeSource();
    await saveCollectedJobs(database.db, sourceId, [job()]);

    const list = await listJobs(database.db, { limit: 1, offset: 0 });
    const jobId = list.items[0]?.id;
    expect(jobId).toBeTruthy();

    await setJobStatus(database.db, jobId!, 'EXTRACTED');
    await setJobStatus(database.db, jobId!, 'EVALUATION_PENDING');
    await setJobStatus(database.db, jobId!, 'REVIEW');

    const saved = await saveJobEvaluation(database.db, {
      jobId: jobId!,
      provider: 'openai-compatible',
      model: 'Flash',
      promptVersion: 'vacancy-eval-v1',
      category: 'REVIEW',
      score: 70,
      confidence: 0.6,
      reasons: ['Confidence below threshold'],
      matchedRequirements: ['React'],
      missingRequirements: [],
      concerns: ['Unclear seniority'],
      hardExclusions: [],
      rawResponse: '{"category":"REVIEW"}',
      durationMs: 1250,
    });

    expect(saved.category).toBe('REVIEW');
    expect(saved.durationMs).toBe(1250);

    const latest = await getLatestEvaluation(database.db, jobId!);
    expect(latest?.score).toBe(70);
    expect(latest?.model).toBe('Flash');
    expect(latest?.durationMs).toBe(1250);
  });

  it('rejects illegal status transitions', async () => {
    const sourceId = await makeSource();
    await saveCollectedJobs(database.db, sourceId, [job()]);
    const list = await listJobs(database.db, { limit: 1, offset: 0 });
    const jobId = list.items[0]?.id;

    await expect(setJobStatus(database.db, jobId!, 'APPLIED')).rejects.toThrow();
  });
});

describe('automatic retry of AI failures', () => {
  it('returns only zero-confidence AI failures to the queue', async () => {
    const sourceId = await makeSource();
    await saveCollectedJobs(database.db, sourceId, [
      job(),
      job({
        externalId: '900002',
        canonicalUrl: 'https://djinni.co/jobs/900002-fullstack-developer/',
        title: 'Fullstack Developer',
      }),
    ]);

    const list = await listJobs(database.db, { limit: 10, offset: 0 });
    const [failedJob, genuineJob] = list.items;

    for (const item of [failedJob!, genuineJob!]) {
      await setJobStatus(database.db, item.id, 'EXTRACTED');
      await setJobStatus(database.db, item.id, 'EVALUATION_PENDING');
      await setJobStatus(database.db, item.id, 'REVIEW');
    }

    await saveJobEvaluation(database.db, {
      jobId: failedJob!.id,
      provider: 'openai-compatible',
      model: 'Flash',
      promptVersion: 'vacancy-eval-v1',
      category: 'REVIEW',
      score: 0,
      confidence: 0,
      reasons: ['РџСЂРѕРІР°Р№РґРµСЂ РѕС‚РєР»РѕРЅРёР» Р·Р°РїСЂРѕСЃ (HTTP 400)'],
      matchedRequirements: [],
      missingRequirements: [],
      concerns: ['РћС€РёР±РєР° AI'],
      hardExclusions: [],
      rawResponse: null,
    });

    await saveJobEvaluation(database.db, {
      jobId: genuineJob!.id,
      provider: 'openai-compatible',
      model: 'Flash',
      promptVersion: 'vacancy-eval-v1',
      category: 'REVIEW',
      score: 60,
      confidence: 0.9,
      reasons: ['Unclear requirements'],
      matchedRequirements: [],
      missingRequirements: [],
      concerns: ['Human judgment needed'],
      hardExclusions: [],
      rawResponse: '{}',
    });

    const reset = await resetAiFailureReviews(database.db);
    expect(reset).toBe(1);

    const after = await listJobs(database.db, { limit: 10, offset: 0 });
    const byId = new Map(after.items.map((item) => [item.id, item]));
    expect(byId.get(failedJob!.id)?.status).toBe('EXTRACTED');
    expect(byId.get(genuineJob!.id)?.status).toBe('REVIEW');
  });
});

describe('review queue repository', () => {
  it('creates one active review item per job and updates it', async () => {
    const sourceId = await makeSource();
    await saveCollectedJobs(database.db, sourceId, [job()]);
    const list = await listJobs(database.db, { limit: 1, offset: 0 });
    const jobId = list.items[0]?.id;
    expect(jobId).toBeTruthy();

    await setJobStatus(database.db, jobId!, 'EXTRACTED');
    await setJobStatus(database.db, jobId!, 'EVALUATION_PENDING');
    await setJobStatus(database.db, jobId!, 'REVIEW');
    await setJobAvailability(database.db, jobId!, true);

    const first = await createReviewItemIfNeeded(database.db, {
      jobId: jobId!,
      reasonCode: 'AI_REVIEW',
      reasonText: 'РўСЂРµР±СѓРµС‚СЃСЏ СЂСѓС‡РЅР°СЏ РїСЂРѕРІРµСЂРєР°',
      detectedAnalysis: null,
    });

    const second = await createReviewItemIfNeeded(database.db, {
      jobId: jobId!,
      reasonCode: 'FORM_COMPLEX',
      reasonText: 'Р•СЃС‚СЊ РїРѕР»Рµ РјРѕС‚РёРІР°С†РёРё',
      detectedAnalysis: {
        classification: 'COMPLEX',
        fields: [
          { name: 'message', type: 'textarea', label: 'РџРѕРІС–РґРѕРјР»РµРЅРЅСЏ', required: false },
        ],
        questions: ['РџРѕРІС–РґРѕРјР»РµРЅРЅСЏ'],
        supportsCvUpload: false,
      },
    });

    expect(second.id).toBe(first.id);
    expect(await listReviewItems(database.db)).toHaveLength(1);

    const saved = await getReviewItem(database.db, first.id);
    expect(saved?.reasonCode).toBe('FORM_COMPLEX');
    expect(JSON.parse(saved?.detectedQuestionsJson ?? '{}').classification).toBe('COMPLEX');

    await updateReviewItem(database.db, first.id, {
      status: 'READY_FOR_USER',
      userNotes: 'РџСЂРѕРІРµСЂРёС‚СЊ РІСЂСѓС‡РЅСѓСЋ',
    });
    const updated = await getReviewItem(database.db, first.id);
    expect(updated?.status).toBe('READY_FOR_USER');
    expect(updated?.userNotes).toBe('РџСЂРѕРІРµСЂРёС‚СЊ РІСЂСѓС‡РЅСѓСЋ');
  });
});
