import { count } from 'drizzle-orm';
import type { AppDb } from '../client';
import { jobs, scanRuns, sources } from '../schema';

export interface ClearHistoryResult {
  jobsDeleted: number;
  scanRunsDeleted: number;
}

/**
 * Удаляет найденные вакансии и историю сканов. Профиль, источники, CV и настройки
 * остаются. Связанные оценки, разбор и отклики удаляются каскадно.
 */
export async function clearJobHistory(db: AppDb): Promise<ClearHistoryResult> {
  const jobRows = await db.select({ value: count() }).from(jobs);
  const runRows = await db.select({ value: count() }).from(scanRuns);

  await db.delete(jobs);
  await db.delete(scanRuns);
  await db.update(sources).set({
    lastScanAt: null,
    lastSuccessAt: null,
    lastError: null,
    updatedAt: new Date(),
  });

  return {
    jobsDeleted: jobRows[0]?.value ?? 0,
    scanRunsDeleted: runRows[0]?.value ?? 0,
  };
}
