import { randomUUID } from 'node:crypto';
import { and, asc, count, desc, eq, inArray, sql } from 'drizzle-orm';
import type { SQL } from 'drizzle-orm';
import type { AppDb } from '../client';
import { jobEvaluations, jobs, sources } from '../schema';

export type JobEvaluationRecord = typeof jobEvaluations.$inferSelect;
type PendingJobRecord = typeof jobs.$inferSelect & {
  sourceName: string | null;
  adapterKey: string | null;
};

export interface SaveEvaluationInput {
  jobId: string;
  provider: string;
  model: string;
  promptVersion: string;
  category: 'MATCH' | 'REVIEW' | 'REJECT';
  score: number;
  confidence: number;
  reasons: string[];
  matchedRequirements: string[];
  missingRequirements: string[];
  concerns: string[];
  hardExclusions: string[];
  rawResponse: string | null;
  durationMs?: number | null;
}

export async function saveJobEvaluation(
  db: AppDb,
  input: SaveEvaluationInput,
): Promise<JobEvaluationRecord> {
  const rows = await db
    .insert(jobEvaluations)
    .values({
      id: randomUUID(),
      jobId: input.jobId,
      provider: input.provider,
      model: input.model,
      promptVersion: input.promptVersion,
      category: input.category,
      score: input.score,
      confidence: input.confidence,
      reasonsJson: JSON.stringify(input.reasons),
      matchedRequirementsJson: JSON.stringify(input.matchedRequirements),
      missingRequirementsJson: JSON.stringify(input.missingRequirements),
      concernsJson: JSON.stringify(input.concerns),
      hardExclusionsJson: JSON.stringify(input.hardExclusions),
      rawResponseRedacted: input.rawResponse,
      durationMs: input.durationMs ?? null,
      evaluatedAt: new Date(),
    })
    .returning();

  const created = rows[0];
  if (!created) throw new Error('Failed to save evaluation');
  return created;
}

export async function getLatestEvaluation(
  db: AppDb,
  jobId: string,
): Promise<JobEvaluationRecord | undefined> {
  const rows = await db
    .select()
    .from(jobEvaluations)
    .where(eq(jobEvaluations.jobId, jobId))
    .orderBy(desc(jobEvaluations.evaluatedAt))
    .limit(1);
  return rows[0];
}

function evaluationPendingWhere(
  statuses: string[],
  formClassification?: 'SIMPLE' | 'COMPLEX' | 'UNSUPPORTED',
): SQL {
  const clauses: SQL[] = [inArray(jobs.status, statuses)];
  if (formClassification) {
    clauses.push(
      sql`json_valid(${jobs.formAnalysisJson})
        and json_extract(${jobs.formAnalysisJson}, '$.classification') = ${formClassification}`,
    );
  }
  const where = and(...clauses);
  if (!where) throw new Error('Failed to build evaluation filter');
  return where;
}

export async function listJobsForEvaluation(
  db: AppDb,
  statuses: string[],
  limit: number,
  formClassification?: 'SIMPLE' | 'COMPLEX' | 'UNSUPPORTED',
): Promise<PendingJobRecord[]> {
  const rows = await db
    .select({ job: jobs, sourceName: sources.name, adapterKey: sources.adapterKey })
    .from(jobs)
    .leftJoin(sources, eq(jobs.sourceId, sources.id))
    .where(evaluationPendingWhere(statuses, formClassification))
    .orderBy(asc(jobs.discoveredAt))
    .limit(limit);

  return rows.map((row) => ({
    ...row.job,
    sourceName: row.sourceName,
    adapterKey: row.adapterKey,
  }));
}

export async function countJobsForEvaluation(
  db: AppDb,
  statuses: string[],
  formClassification?: 'SIMPLE' | 'COMPLEX' | 'UNSUPPORTED',
): Promise<number> {
  const rows = await db
    .select({ value: count() })
    .from(jobs)
    .where(evaluationPendingWhere(statuses, formClassification));
  return rows[0]?.value ?? 0;
}

/**
 * Возвращает в очередь вакансии, которые попали в REVIEW только из-за сбоя
 * AI-провайдера (confidence = 0). Нужно после исправления ключа/модели.
 */
export async function resetAiFailureReviews(db: AppDb): Promise<number> {
  const rows = await db
    .select({ id: jobs.id })
    .from(jobs)
    .innerJoin(jobEvaluations, eq(jobEvaluations.jobId, jobs.id))
    .where(
      and(
        eq(jobs.status, 'REVIEW'),
        eq(jobEvaluations.confidence, 0),
        eq(jobEvaluations.provider, 'openai-compatible'),
      ),
    );

  const ids = [...new Set(rows.map((row) => row.id))];
  if (ids.length === 0) return 0;

  await db
    .update(jobs)
    .set({ status: 'EXTRACTED', updatedAt: new Date() })
    .where(inArray(jobs.id, ids));

  return ids.length;
}

/** Последняя оценка для каждого jobId — без N+1 запросов. */
export async function listLatestEvaluations(
  db: AppDb,
  jobIds: readonly string[],
): Promise<Map<string, JobEvaluationRecord>> {
  if (jobIds.length === 0) return new Map();

  const rows = await db
    .select()
    .from(jobEvaluations)
    .where(inArray(jobEvaluations.jobId, [...jobIds]))
    .orderBy(desc(jobEvaluations.evaluatedAt));

  const latest = new Map<string, JobEvaluationRecord>();
  for (const row of rows) {
    if (!latest.has(row.jobId)) latest.set(row.jobId, row);
  }
  return latest;
}
