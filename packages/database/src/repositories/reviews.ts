import { randomUUID } from 'node:crypto';
import { and, asc, desc, eq, inArray, isNull, or } from 'drizzle-orm';
import type { AppDb } from '../client';
import { jobs, reviewItems, sources } from '../schema';

export type ReviewItemRecord = typeof reviewItems.$inferSelect;

const ACTIVE_REVIEW_STATUSES = ['NEEDS_REVIEW', 'READY_FOR_USER', 'USER_APPROVED'];

export interface CreateReviewInput {
  jobId: string;
  reasonCode: string;
  reasonText: string;
  detectedAnalysis: unknown | null;
}

export async function createReviewItemIfNeeded(
  db: AppDb,
  input: CreateReviewInput,
): Promise<ReviewItemRecord> {
  const existing = await db
    .select()
    .from(reviewItems)
    .where(
      and(eq(reviewItems.jobId, input.jobId), inArray(reviewItems.status, ACTIVE_REVIEW_STATUSES)),
    )
    .limit(1);

  const detectedJson = input.detectedAnalysis ? JSON.stringify(input.detectedAnalysis) : null;

  if (existing[0]) {
    const rows = await db
      .update(reviewItems)
      .set({
        reasonCode: input.reasonCode,
        reasonText: input.reasonText,
        ...(detectedJson ? { detectedQuestionsJson: detectedJson } : {}),
        updatedAt: new Date(),
      })
      .where(eq(reviewItems.id, existing[0].id))
      .returning();
    return rows[0] ?? existing[0];
  }

  const rows = await db
    .insert(reviewItems)
    .values({
      id: randomUUID(),
      jobId: input.jobId,
      reasonCode: input.reasonCode,
      reasonText: input.reasonText,
      detectedQuestionsJson: detectedJson ?? '[]',
      status: 'NEEDS_REVIEW',
    })
    .returning();

  const created = rows[0];
  if (!created) throw new Error('Failed to create review item');
  return created;
}

export interface ReviewItemRow extends ReviewItemRecord {
  jobTitle: string;
  jobCompany: string | null;
  jobUrl: string;
  jobStatus: string;
  sourceName: string | null;
  applicationAvailable: boolean | null;
}

const REVIEW_SELECT = {
  id: reviewItems.id,
  jobId: reviewItems.jobId,
  reasonCode: reviewItems.reasonCode,
  reasonText: reviewItems.reasonText,
  detectedQuestionsJson: reviewItems.detectedQuestionsJson,
  screenshotPath: reviewItems.screenshotPath,
  userNotes: reviewItems.userNotes,
  status: reviewItems.status,
  createdAt: reviewItems.createdAt,
  updatedAt: reviewItems.updatedAt,
  jobTitle: jobs.title,
  jobCompany: jobs.company,
  jobUrl: jobs.canonicalUrl,
  jobStatus: jobs.status,
  sourceName: sources.name,
  applicationAvailable: jobs.applicationAvailable,
};

export async function listReviewItems(db: AppDb): Promise<ReviewItemRow[]> {
  return db
    .select(REVIEW_SELECT)
    .from(reviewItems)
    .innerJoin(jobs, eq(reviewItems.jobId, jobs.id))
    .leftJoin(sources, eq(jobs.sourceId, sources.id))
    .where(
      and(
        inArray(jobs.status, ['MATCH', 'REVIEW']),
        or(isNull(jobs.applicationAvailable), eq(jobs.applicationAvailable, true)),
      ),
    )
    .orderBy(desc(reviewItems.createdAt), asc(reviewItems.id));
}

export async function getReviewItem(db: AppDb, id: string): Promise<ReviewItemRow | undefined> {
  const rows = await db
    .select(REVIEW_SELECT)
    .from(reviewItems)
    .innerJoin(jobs, eq(reviewItems.jobId, jobs.id))
    .leftJoin(sources, eq(jobs.sourceId, sources.id))
    .where(eq(reviewItems.id, id))
    .limit(1);
  return rows[0];
}

export async function getReviewItemByJob(
  db: AppDb,
  jobId: string,
): Promise<ReviewItemRow | undefined> {
  const rows = await db
    .select(REVIEW_SELECT)
    .from(reviewItems)
    .innerJoin(jobs, eq(reviewItems.jobId, jobs.id))
    .leftJoin(sources, eq(jobs.sourceId, sources.id))
    .where(eq(reviewItems.jobId, jobId))
    .orderBy(desc(reviewItems.createdAt))
    .limit(1);
  return rows[0];
}

export async function updateReviewItem(
  db: AppDb,
  id: string,
  patch: { status?: string; userNotes?: string },
): Promise<ReviewItemRecord | undefined> {
  const rows = await db
    .update(reviewItems)
    .set({ ...patch, updatedAt: new Date() })
    .where(eq(reviewItems.id, id))
    .returning();
  return rows[0];
}

/** Последняя запись разбора для каждого jobId — без N+1 запросов. */
export async function listReviewItemsForJobs(
  db: AppDb,
  jobIds: readonly string[],
): Promise<Map<string, ReviewItemRecord>> {
  if (jobIds.length === 0) return new Map();

  const rows = await db
    .select()
    .from(reviewItems)
    .where(inArray(reviewItems.jobId, [...jobIds]))
    .orderBy(desc(reviewItems.updatedAt));

  const latest = new Map<string, ReviewItemRecord>();
  for (const row of rows) {
    if (!latest.has(row.jobId)) latest.set(row.jobId, row);
  }
  return latest;
}
