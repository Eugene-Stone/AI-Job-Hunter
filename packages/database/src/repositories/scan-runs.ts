import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { AppDb } from '../client';
import { scanRuns, sources } from '../schema';

export type ScanRunStatus = 'RUNNING' | 'SUCCESS' | 'FAILED' | 'STOPPED';

export async function createScanRun(db: AppDb, sourceId: string): Promise<string> {
  const id = randomUUID();
  await db.insert(scanRuns).values({
    id,
    sourceId,
    status: 'RUNNING',
    startedAt: new Date(),
  });
  return id;
}

export interface ScanRunResult {
  status: ScanRunStatus;
  discoveredCount: number;
  processedCount: number;
  reviewCount: number;
  errorCount: number;
  errorSummary: string | null;
}

export async function finishScanRun(db: AppDb, id: string, result: ScanRunResult): Promise<void> {
  await db
    .update(scanRuns)
    .set({
      status: result.status,
      finishedAt: new Date(),
      discoveredCount: result.discoveredCount,
      processedCount: result.processedCount,
      reviewCount: result.reviewCount,
      errorCount: result.errorCount,
      errorSummary: result.errorSummary,
    })
    .where(eq(scanRuns.id, id));
}

export async function markSourceScan(
  db: AppDb,
  sourceId: string,
  outcome: { success: boolean; error?: string },
): Promise<void> {
  const now = new Date();
  await db
    .update(sources)
    .set({
      lastScanAt: now,
      ...(outcome.success
        ? { lastSuccessAt: now, lastError: null }
        : { lastError: outcome.error ?? 'Ошибка сканирования' }),
      updatedAt: now,
    })
    .where(eq(sources.id, sourceId));
}
