import { jobs, sources } from '@ai-vacancy-hunter/database';
import { and, count, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import type { DashboardSummary } from '@shared/contracts';
import { getDatabase } from './database';

const ACTIVE_STATUSES = ['DISCOVERED', 'MATCH', 'REVIEW'] as const;
const NON_COMPLEX_FORM = sql`coalesce(json_extract(${jobs.formAnalysisJson}, '$.classification'), '') != 'COMPLEX'`;
const COMPLEX_FORM = sql`coalesce(json_extract(${jobs.formAnalysisJson}, '$.classification'), '') = 'COMPLEX'`;

export async function getDashboardSummary(): Promise<DashboardSummary> {
  const { db } = getDatabase();

  const [
    jobsRow,
    reviewedRow,
    availableRow,
    reviewRow,
    sentRow,
    sourcesRow,
    enabledSourcesRow,
    adapterRows,
  ] = await Promise.all([
    db.select({ value: count() }).from(jobs),
    // Уже рассмотрены: по вакансии есть решение — отправлен отклик или она отклонена/недоступна.
    db
      .select({ value: count() })
      .from(jobs)
      .where(inArray(jobs.status, ['APPLIED', 'APPLIED_MANUALLY', 'REJECTED'])),
    // Доступно для отклика: активные простые вакансии, где отклик возможен.
    // Недоступные, отклонённые и уже отработанные не учитываются.
    db
      .select({ value: count() })
      .from(jobs)
      .where(
        and(
          inArray(jobs.status, ACTIVE_STATUSES),
          eq(jobs.applicationAvailable, true),
          NON_COMPLEX_FORM,
        ),
      ),
    // Ожидают разбора: основной доступный список + сложные формы,
    // без недоступных, отклонённых и уже отправленных.
    db
      .select({ value: count() })
      .from(jobs)
      .where(
        and(
          inArray(jobs.status, ACTIVE_STATUSES),
          or(COMPLEX_FORM, isNull(jobs.applicationAvailable), eq(jobs.applicationAvailable, true)),
        ),
      ),
    // Отправленные отклики = раздел «Вже відгукувалися» (авто и вручную).
    db
      .select({ value: count() })
      .from(jobs)
      .where(inArray(jobs.status, ['APPLIED', 'APPLIED_MANUALLY'])),
    db.select({ value: count() }).from(sources),
    db.select({ value: count() }).from(sources).where(eq(sources.enabled, true)),
    db
      .select({ adapterKey: sources.adapterKey, value: count(jobs.id) })
      .from(sources)
      .leftJoin(jobs, eq(jobs.sourceId, sources.id))
      .groupBy(sources.adapterKey),
  ]);

  const jobsByAdapter = adapterRows
    .map((row) => ({ adapterKey: row.adapterKey, count: row.value }))
    .sort((a, b) => b.count - a.count || a.adapterKey.localeCompare(b.adapterKey));

  return {
    jobsTotal: jobsRow[0]?.value ?? 0,
    jobsReviewed: reviewedRow[0]?.value ?? 0,
    jobsAvailable: availableRow[0]?.value ?? 0,
    reviewPending: reviewRow[0]?.value ?? 0,
    applicationsSent: sentRow[0]?.value ?? 0,
    sourcesTotal: sourcesRow[0]?.value ?? 0,
    sourcesEnabled: enabledSourcesRow[0]?.value ?? 0,
    jobsByAdapter,
  };
}
