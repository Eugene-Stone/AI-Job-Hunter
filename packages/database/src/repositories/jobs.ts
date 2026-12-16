import { createHash, randomUUID } from 'node:crypto';
import {
  and,
  asc,
  count,
  desc,
  eq,
  inArray,
  isNull,
  like,
  ne,
  notInArray,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { assertJobTransition, type JobStatus, type RejectionKind } from '@ai-vacancy-hunter/domain';
import type { JobDetails } from '@ai-vacancy-hunter/source-adapters';
import type { AppDb } from '../client';
import { jobs, sources } from '../schema';

export type JobRecord = typeof jobs.$inferSelect;

export interface SaveJobsResult {
  created: number;
  updated: number;
}

function contentHash(job: JobDetails): string {
  return createHash('sha256')
    .update(
      JSON.stringify({
        title: job.title,
        company: job.company,
        description: job.description,
        salaryMin: job.salaryMin,
        salaryMax: job.salaryMax,
        salaryCurrency: job.salaryCurrency,
        salaryPeriod: job.salaryPeriod,
        employmentType: job.employmentType,
        location: job.location,
      }),
    )
    .digest('hex');
}

async function findExisting(
  db: AppDb,
  sourceId: string,
  job: JobDetails,
): Promise<{ id: string; sourceId: string } | undefined> {
  const byUrl = await db
    .select({ id: jobs.id, sourceId: jobs.sourceId })
    .from(jobs)
    .where(eq(jobs.canonicalUrl, job.canonicalUrl))
    .limit(1);

  if (byUrl[0]) return byUrl[0];

  if (job.externalId) {
    const byExternal = await db
      .select({ id: jobs.id, sourceId: jobs.sourceId })
      .from(jobs)
      .where(and(eq(jobs.sourceId, sourceId), eq(jobs.externalId, job.externalId)))
      .limit(1);

    if (byExternal[0]) return byExternal[0];
  }

  return undefined;
}

/**
 * Сохраняет вакансии, не создавая дубликатов.
 *
 * Дедупликация: canonical URL (уникальный индекс) и пара source_id + external_id.
 * Сходство заголовков намеренно не используется для слияния записей.
 */
export async function saveCollectedJobs(
  db: AppDb,
  sourceId: string,
  items: readonly JobDetails[],
  options: {
    statusFor?: (job: JobDetails) => JobStatus;
    reasonFor?: (job: JobDetails) => string | null;
    kindFor?: (job: JobDetails) => RejectionKind | null;
  } = {},
): Promise<SaveJobsResult> {
  let created = 0;
  let updated = 0;

  for (const job of items) {
    const existing = await findExisting(db, sourceId, job);
    const values = {
      externalId: job.externalId,
      canonicalUrl: job.canonicalUrl,
      title: job.title,
      company: job.company,
      location: job.location,
      workFormat: job.workFormat,
      employmentType: job.employmentType,
      salaryMin: job.salaryMin,
      salaryMax: job.salaryMax,
      salaryCurrency: job.salaryCurrency,
      salaryPeriod: job.salaryPeriod,
      description: job.description,
      requirementsJson: JSON.stringify(job.requirements),
      publishedAt: job.publishedAt ? new Date(job.publishedAt) : null,
      contentHash: contentHash(job),
      updatedAt: new Date(),
    };

    if (existing) {
      await db.update(jobs).set(values).where(eq(jobs.id, existing.id));
      updated += 1;
      continue;
    }

    const inserted = await db
      .insert(jobs)
      .values({
        id: randomUUID(),
        sourceId,
        status: options.statusFor?.(job) ?? 'DISCOVERED',
        rejectionReason: options.reasonFor?.(job) ?? null,
        rejectionKind: options.kindFor?.(job) ?? null,
        ...values,
      })
      .onConflictDoNothing()
      .returning({ id: jobs.id });

    if (inserted.length > 0) {
      created += 1;
    } else {
      updated += 1;
    }
  }

  return { created, updated };
}

export interface JobListFilters {
  search?: string;
  sourceId?: string;
  sourceIds?: string[];
  statuses?: string[];
  rejectionKind?: RejectionKind;
  excludeRejectionKind?: RejectionKind;
  formClassification?: 'SIMPLE' | 'COMPLEX' | 'UNSUPPORTED';
  excludeFormClassification?: 'SIMPLE' | 'COMPLEX' | 'UNSUPPORTED';
  /** applied — сначала недавно отправленные отклики, иначе — недавно найденные. */
  sort?: 'discovered' | 'applied';
  limit: number;
  offset: number;
}

function baseWhere(filters: JobListFilters): SQL[] {
  const clauses: SQL[] = [];

  if (filters.sourceId) {
    clauses.push(eq(jobs.sourceId, filters.sourceId));
  }
  if (filters.sourceIds && filters.sourceIds.length > 0) {
    clauses.push(inArray(jobs.sourceId, filters.sourceIds));
  }
  if (filters.statuses && filters.statuses.length > 0) {
    clauses.push(inArray(jobs.status, filters.statuses));
  }
  if (filters.search) {
    const pattern = `%${filters.search.replace(/[%_\\]/g, '\\$&')}%`;
    const search = or(like(jobs.title, pattern), like(jobs.company, pattern));
    if (search) clauses.push(search);
  }
  if (filters.rejectionKind) {
    clauses.push(eq(jobs.rejectionKind, filters.rejectionKind));
  }
  if (filters.excludeRejectionKind) {
    const exclude = or(
      isNull(jobs.rejectionKind),
      ne(jobs.rejectionKind, filters.excludeRejectionKind),
    );
    if (exclude) clauses.push(exclude);
  }
  if (filters.formClassification) {
    clauses.push(
      sql`json_valid(${jobs.formAnalysisJson})
        and json_extract(${jobs.formAnalysisJson}, '$.classification') = ${filters.formClassification}`,
    );
  }
  if (filters.excludeFormClassification) {
    clauses.push(
      sql`coalesce(json_extract(${jobs.formAnalysisJson}, '$.classification'), '')
        != ${filters.excludeFormClassification}`,
    );
  }

  return clauses;
}

interface ListWhereOptions {
  includeUnavailable?: boolean;
  includeRejected?: boolean;
}

function listWhere(filters: JobListFilters, options: ListWhereOptions = {}): SQL | undefined {
  const clauses = baseWhere(filters);
  const hasStatusFilter = Boolean(filters.statuses && filters.statuses.length > 0);

  if (!hasStatusFilter && !options.includeRejected) {
    // Отклонённые и уже отработанные вакансии не засоряют список;
    // они доступны через фильтр статуса.
    clauses.push(notInArray(jobs.status, ['REJECTED', 'APPLIED', 'APPLIED_MANUALLY']));
  }

  if (!hasStatusFilter && !options.includeUnavailable) {
    // Недоступные для отклика вакансии не показываем; непроверенные оставляем.
    const availability = or(isNull(jobs.applicationAvailable), eq(jobs.applicationAvailable, true));
    if (availability) clauses.push(availability);
  }

  if (clauses.length === 0) return undefined;
  return and(...clauses);
}

const LIST_COLUMNS = {
  id: jobs.id,
  sourceId: jobs.sourceId,
  sourceName: sources.name,
  title: jobs.title,
  company: jobs.company,
  location: jobs.location,
  workFormat: jobs.workFormat,
  employmentType: jobs.employmentType,
  salaryMin: jobs.salaryMin,
  salaryMax: jobs.salaryMax,
  salaryCurrency: jobs.salaryCurrency,
  salaryPeriod: jobs.salaryPeriod,
  status: jobs.status,
  applicationAvailable: jobs.applicationAvailable,
  rejectionReason: jobs.rejectionReason,
  rejectionKind: jobs.rejectionKind,
  appliedAt: jobs.appliedAt,
  formAnalysisJson: jobs.formAnalysisJson,
  canonicalUrl: jobs.canonicalUrl,
  externalId: jobs.externalId,
  discoveredAt: jobs.discoveredAt,
};

export interface JobListRow {
  id: string;
  sourceId: string;
  sourceName: string | null;
  title: string;
  company: string | null;
  location: string | null;
  workFormat: string | null;
  employmentType: string | null;
  salaryMin: number | null;
  salaryMax: number | null;
  salaryCurrency: string | null;
  salaryPeriod: string | null;
  status: string;
  applicationAvailable: boolean | null;
  rejectionReason: string | null;
  rejectionKind: string | null;
  appliedAt: Date | null;
  formAnalysisJson: string | null;
  canonicalUrl: string;
  externalId: string | null;
  discoveredAt: Date;
}

export async function listJobs(
  db: AppDb,
  filters: JobListFilters,
): Promise<{
  items: JobListRow[];
  total: number;
  totalAll: number;
  available: number;
  unchecked: number;
}> {
  const where = listWhere(filters);
  const whereAll = listWhere(filters, { includeUnavailable: true, includeRejected: true });

  const activeStatuses = notInArray(jobs.status, ['APPLIED', 'APPLIED_MANUALLY', 'REJECTED']);
  const availableClauses = [
    ...baseWhere(filters),
    activeStatuses,
    eq(jobs.applicationAvailable, true),
  ];
  const uncheckedClauses = [
    ...baseWhere(filters),
    activeStatuses,
    isNull(jobs.applicationAvailable),
  ];

  // Для одинаковых discoveredAt используем стабильный порядок вставки (rowid),
  // а не updatedAt: повторная оценка/проверка не должна менять сортировку списка.
  const orderBy =
    filters.sort === 'applied'
      ? [desc(jobs.appliedAt), desc(jobs.discoveredAt), desc(sql`jobs.rowid`)]
      : [desc(jobs.discoveredAt), desc(sql`jobs.rowid`)];

  const items = await db
    .select(LIST_COLUMNS)
    .from(jobs)
    .leftJoin(sources, eq(jobs.sourceId, sources.id))
    .where(where)
    .orderBy(...orderBy)
    .limit(filters.limit)
    .offset(filters.offset);

  const [totalRows, allRows, availableRows, uncheckedRows] = await Promise.all([
    db.select({ value: count() }).from(jobs).where(where),
    db.select({ value: count() }).from(jobs).where(whereAll),
    db
      .select({ value: count() })
      .from(jobs)
      .where(and(...availableClauses)),
    db
      .select({ value: count() })
      .from(jobs)
      .where(and(...uncheckedClauses)),
  ]);

  return {
    items,
    total: totalRows[0]?.value ?? 0,
    totalAll: allRows[0]?.value ?? 0,
    available: availableRows[0]?.value ?? 0,
    unchecked: uncheckedRows[0]?.value ?? 0,
  };
}

export async function getJob(
  db: AppDb,
  id: string,
): Promise<(JobRecord & { sourceName: string | null }) | undefined> {
  const rows = await db
    .select({ job: jobs, sourceName: sources.name })
    .from(jobs)
    .leftJoin(sources, eq(jobs.sourceId, sources.id))
    .where(eq(jobs.id, id))
    .limit(1);

  const row = rows[0];
  return row ? { ...row.job, sourceName: row.sourceName } : undefined;
}

export async function countJobs(db: AppDb): Promise<number> {
  const rows = await db.select({ value: count() }).from(jobs);
  return rows[0]?.value ?? 0;
}

/** Меняет статус вакансии только по разрешённому переходу из домена. */
export async function setJobStatus(db: AppDb, id: string, status: JobStatus): Promise<void> {
  const rows = await db.select({ status: jobs.status }).from(jobs).where(eq(jobs.id, id)).limit(1);
  const current = rows[0];
  if (!current) throw new Error('Job not found');

  assertJobTransition(current.status, status);
  await db.update(jobs).set({ status, updatedAt: new Date() }).where(eq(jobs.id, id));
}

/**
 * Сбрасывает оценённую вакансию в EXTRACTED для повторной оценки.
 * Это явное действие пользователя, а не автоматический переход.
 */
export async function resetJobForEvaluation(db: AppDb, id: string): Promise<void> {
  await db
    .update(jobs)
    .set({ status: 'EXTRACTED', rejectionReason: null, rejectionKind: null, updatedAt: new Date() })
    .where(eq(jobs.id, id));
}

export async function resetJobsForEvaluation(db: AppDb, ids: readonly string[]): Promise<void> {
  if (ids.length === 0) return;
  await db
    .update(jobs)
    .set({
      status: 'EXTRACTED',
      rejectionReason: null,
      rejectionKind: null,
      updatedAt: new Date(),
    })
    .where(inArray(jobs.id, [...ids]));
}

/** Возвращает прежний статус вакансии, если повторная оценка не удалась. */
export async function restoreJobEvaluationState(
  db: AppDb,
  id: string,
  state: { status: string; rejectionReason: string | null; rejectionKind: string | null },
): Promise<void> {
  await db
    .update(jobs)
    .set({
      status: state.status,
      rejectionReason: state.rejectionReason,
      rejectionKind: state.rejectionKind,
      updatedAt: new Date(),
    })
    .where(eq(jobs.id, id));
}

export async function setJobAvailability(
  db: AppDb,
  id: string,
  available: boolean | null,
): Promise<void> {
  await db
    .update(jobs)
    .set({ applicationAvailable: available, updatedAt: new Date() })
    .where(eq(jobs.id, id));
}

/**
 * Пометка «отклик уже отправлен вне приложения». Прямой переход нужен потому,
 * что вакансия могла быть найдена, но отклик отправлен на сайте раньше.
 */
export async function markJobAppliedExternally(db: AppDb, id: string): Promise<void> {
  const now = new Date();
  await db
    .update(jobs)
    .set({
      status: 'APPLIED_MANUALLY',
      applicationAvailable: false,
      appliedAt: now,
      rejectionReason: null,
      rejectionKind: null,
      updatedAt: now,
    })
    .where(eq(jobs.id, id));
}

export type AvailabilityCheckJob = JobRecord & {
  sourceName: string | null;
  adapterKey: string | null;
};

export async function listJobsForAvailabilityCheck(
  db: AppDb,
  limit: number,
  options: { includeChecked?: boolean } = {},
): Promise<AvailabilityCheckJob[]> {
  const conditions = [inArray(jobs.status, ['DISCOVERED', 'MATCH', 'REVIEW'])];

  if (!options.includeChecked) {
    conditions.push(isNull(jobs.applicationAvailable));
  }

  const rows = await db
    .select({ job: jobs, sourceName: sources.name, adapterKey: sources.adapterKey })
    .from(jobs)
    .leftJoin(sources, eq(jobs.sourceId, sources.id))
    .where(and(...conditions))
    .orderBy(asc(jobs.discoveredAt))
    .limit(limit);

  return rows.map((row) => ({
    ...row.job,
    sourceName: row.sourceName,
    adapterKey: row.adapterKey,
  }));
}

/** Внешняя проверка показала, что вакансия недоступна (регион, язык, зарплата). */
export async function markJobNotEligible(db: AppDb, id: string, reason?: string): Promise<void> {
  await db
    .update(jobs)
    .set({
      status: 'REJECTED',
      applicationAvailable: false,
      rejectionReason: reason ?? null,
      rejectionKind: 'UNAVAILABLE',
      updatedAt: new Date(),
    })
    .where(eq(jobs.id, id));
}

export async function listJobsByStatus(
  db: AppDb,
  status: string,
): Promise<Array<typeof jobs.$inferSelect>> {
  return db.select().from(jobs).where(eq(jobs.status, status));
}

/** Прямая коррекция рабочего статуса (миграция старых AI-отклонений). */
export async function overrideJobStatus(
  db: AppDb,
  id: string,
  status: JobStatus,
  reason?: string,
  kind?: RejectionKind,
): Promise<void> {
  await db
    .update(jobs)
    .set({
      status,
      rejectionReason: status === 'REJECTED' ? (reason ?? null) : null,
      rejectionKind: status === 'REJECTED' ? (kind ?? null) : null,
      updatedAt: new Date(),
    })
    .where(eq(jobs.id, id));
}

export async function setJobRejectionReason(
  db: AppDb,
  id: string,
  reason: string,
  kind?: RejectionKind,
): Promise<void> {
  await db
    .update(jobs)
    .set({
      rejectionReason: reason,
      ...(kind ? { rejectionKind: kind } : {}),
      updatedAt: new Date(),
    })
    .where(eq(jobs.id, id));
}

export async function setJobRejectionKind(
  db: AppDb,
  id: string,
  kind: RejectionKind,
): Promise<void> {
  await db.update(jobs).set({ rejectionKind: kind }).where(eq(jobs.id, id));
}

/** Для старых записей: дата обнаружения отклика = дата последнего изменения. */
export async function backfillAppliedAt(db: AppDb): Promise<number> {
  const rows = await db
    .select({ id: jobs.id })
    .from(jobs)
    .where(and(inArray(jobs.status, ['APPLIED', 'APPLIED_MANUALLY']), isNull(jobs.appliedAt)));

  if (rows.length === 0) return 0;
  for (const row of rows) {
    await db.update(jobs).set({ appliedAt: jobs.updatedAt }).where(eq(jobs.id, row.id));
  }
  return rows.length;
}

export async function setJobAppliedAt(db: AppDb, id: string, appliedAt: Date): Promise<void> {
  await db.update(jobs).set({ appliedAt, updatedAt: appliedAt }).where(eq(jobs.id, id));
}

/** Возвращает вакансию в проверку: сбрасывает причину и доступность. */
export async function restoreJobForRecheck(
  db: AppDb,
  id: string,
  status: JobStatus,
): Promise<void> {
  await db
    .update(jobs)
    .set({
      status,
      applicationAvailable: null,
      rejectionReason: null,
      rejectionKind: null,
      updatedAt: new Date(),
    })
    .where(eq(jobs.id, id));
}

export async function setJobFormAnalysis(
  db: AppDb,
  id: string,
  analysisJson: string,
  version: number,
): Promise<void> {
  await db
    .update(jobs)
    .set({ formAnalysisJson: analysisJson, formAnalysisVersion: version, updatedAt: new Date() })
    .where(eq(jobs.id, id));
}

export type ApplicationBatchJob = JobRecord & {
  sourceName: string | null;
  adapterKey: string | null;
};

export async function listJobsForApplicationBatch(
  db: AppDb,
  limit: number,
): Promise<ApplicationBatchJob[]> {
  const rows = await db
    .select({ job: jobs, sourceName: sources.name, adapterKey: sources.adapterKey })
    .from(jobs)
    .leftJoin(sources, eq(jobs.sourceId, sources.id))
    .where(
      and(
        inArray(jobs.status, ['DISCOVERED', 'MATCH', 'REVIEW']),
        eq(jobs.applicationAvailable, true),
      ),
    )
    .orderBy(asc(jobs.discoveredAt))
    .limit(limit);

  return rows.map((row) => ({
    ...row.job,
    sourceName: row.sourceName,
    adapterKey: row.adapterKey,
  }));
}
