import { randomUUID } from 'node:crypto';
import { asc, desc, eq, inArray } from 'drizzle-orm';
import type { AppDb } from '../client';
import { jobEvaluations, jobs } from '../schema';

export type JobEvaluationRecord = typeof jobEvaluations.$inferSelect;
type PendingJobRecord = typeof jobs.$inferSelect;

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

export async function listJobsForEvaluation(
  db: AppDb,
  statuses: string[],
  limit: number,
): Promise<PendingJobRecord[]> {
  return db
    .select()
    .from(jobs)
    .where(inArray(jobs.status, statuses))
    .orderBy(asc(jobs.discoveredAt))
    .limit(limit);
}
