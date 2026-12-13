import { applications, jobs, reviewItems, sources } from '@ai-vacancy-hunter/database';
import { count, eq, inArray } from 'drizzle-orm';
import type { DashboardSummary } from '@shared/contracts';
import { getDatabase } from './database';

export async function getDashboardSummary(): Promise<DashboardSummary> {
  const { db } = getDatabase();

  const [
    jobsRow,
    availableRow,
    reviewRow,
    applicationsRow,
    sourcesRow,
    enabledSourcesRow,
    adapterRows,
  ] = await Promise.all([
    db.select({ value: count() }).from(jobs),
    db.select({ value: count() }).from(jobs).where(eq(jobs.applicationAvailable, true)),
    db
      .select({ value: count() })
      .from(reviewItems)
      .where(inArray(reviewItems.status, ['NEEDS_REVIEW', 'READY_FOR_USER'])),
    db.select({ value: count() }).from(applications).where(eq(applications.status, 'SUBMITTED')),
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
    jobsAvailable: availableRow[0]?.value ?? 0,
    reviewPending: reviewRow[0]?.value ?? 0,
    applicationsSubmitted: applicationsRow[0]?.value ?? 0,
    sourcesTotal: sourcesRow[0]?.value ?? 0,
    sourcesEnabled: enabledSourcesRow[0]?.value ?? 0,
    jobsByAdapter,
  };
}
