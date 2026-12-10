import { randomUUID } from 'node:crypto';
import { and, count, desc, eq, gte } from 'drizzle-orm';
import type { AppDb } from '../client';
import { applications, jobs, sources } from '../schema';

export type ApplicationRecord = typeof applications.$inferSelect;

export interface SaveApplicationInput {
  status?: string;
  coverLetterHash?: string | null;
  cvFileReference?: string | null;
  profileVersion?: string | null;
  submittedAt?: Date | null;
  confirmationText?: string | null;
  confirmationScreenshotPath?: string | null;
  browserEngine?: string | null;
  errorCode?: string | null;
  errorMessage?: string | null;
}

export async function getApplicationByJob(
  db: AppDb,
  jobId: string,
): Promise<ApplicationRecord | undefined> {
  const rows = await db
    .select()
    .from(applications)
    .where(eq(applications.jobId, jobId))
    .orderBy(desc(applications.updatedAt))
    .limit(1);
  return rows[0];
}

export async function saveApplication(
  db: AppDb,
  jobId: string,
  input: SaveApplicationInput,
): Promise<ApplicationRecord> {
  const existing = await getApplicationByJob(db, jobId);
  const now = new Date();

  if (existing) {
    const rows = await db
      .update(applications)
      .set({ ...input, updatedAt: now })
      .where(eq(applications.id, existing.id))
      .returning();
    const updated = rows[0];
    if (!updated) throw new Error('Failed to update application');
    return updated;
  }

  const rows = await db
    .insert(applications)
    .values({
      id: randomUUID(),
      jobId,
      status: input.status ?? 'NOT_STARTED',
      coverLetterHash: input.coverLetterHash ?? null,
      cvFileReference: input.cvFileReference ?? null,
      profileVersion: input.profileVersion ?? null,
      submittedAt: input.submittedAt ?? null,
      confirmationText: input.confirmationText ?? null,
      confirmationScreenshotPath: input.confirmationScreenshotPath ?? null,
      browserEngine: input.browserEngine ?? null,
      errorCode: input.errorCode ?? null,
      errorMessage: input.errorMessage ?? null,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  const created = rows[0];
  if (!created) throw new Error('Failed to create application');
  return created;
}

export interface ApplicationListItem extends ApplicationRecord {
  jobTitle: string;
  jobCompany: string | null;
  jobSourceName: string | null;
  jobUrl: string;
  jobStatus: string;
}

export async function listApplications(db: AppDb): Promise<ApplicationListItem[]> {
  return db
    .select({
      id: applications.id,
      jobId: applications.jobId,
      status: applications.status,
      coverLetterHash: applications.coverLetterHash,
      cvFileReference: applications.cvFileReference,
      profileVersion: applications.profileVersion,
      submittedAt: applications.submittedAt,
      confirmationText: applications.confirmationText,
      confirmationScreenshotPath: applications.confirmationScreenshotPath,
      browserEngine: applications.browserEngine,
      errorCode: applications.errorCode,
      errorMessage: applications.errorMessage,
      createdAt: applications.createdAt,
      updatedAt: applications.updatedAt,
      jobTitle: jobs.title,
      jobCompany: jobs.company,
      jobSourceName: sources.name,
      jobUrl: jobs.canonicalUrl,
      jobStatus: jobs.status,
    })
    .from(applications)
    .innerJoin(jobs, eq(applications.jobId, jobs.id))
    .leftJoin(sources, eq(jobs.sourceId, sources.id))
    .orderBy(desc(applications.updatedAt));
}

export async function countSubmittedApplicationsSince(db: AppDb, since: Date): Promise<number> {
  const rows = await db
    .select({ value: count() })
    .from(applications)
    .where(and(eq(applications.status, 'SUBMITTED'), gte(applications.submittedAt, since)));
  return rows[0]?.value ?? 0;
}
