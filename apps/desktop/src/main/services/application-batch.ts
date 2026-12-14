import {
  countSubmittedApplicationsSince,
  listApplications,
  listJobsForApplicationBatch,
} from '@ai-vacancy-hunter/database';
import { isRoleRelevant } from '@ai-vacancy-hunter/domain';
import type { ApplicationBatchStatus } from '@shared/contracts';
import { HandlerError } from '../errors';
import { logger } from '../logger';
import { getAvailabilityStatus } from './availability';
import { getEvaluationRunStatus } from './evaluation';
import { getDatabase } from './database';
import { getLimitSettings } from './settings';
import { parseForm, submitApplication } from './applications';

function idleStatus(available = 0): ApplicationBatchStatus {
  return {
    running: false,
    total: 0,
    available,
    processed: 0,
    submitted: 0,
    unconfirmed: 0,
    failed: 0,
    skipped: 0,
    currentJobTitle: null,
    currentJobSourceName: null,
    currentJobAdapterKey: null,
    startedAt: null,
    finishedAt: null,
    lastError: null,
  };
}

let status: ApplicationBatchStatus = idleStatus();
let controller: AbortController | null = null;

export async function getApplicationBatchStatus(): Promise<ApplicationBatchStatus> {
  if (status.running) return { ...status };
  return { ...status, available: (await buildCandidates()).length };
}

export function resetApplicationBatchStatus(): void {
  if (status.running) return;
  status = idleStatus();
}

async function buildCandidates(): Promise<
  Array<{ id: string; title: string; sourceName: string | null; adapterKey: string | null }>
> {
  const db = getDatabase().db;
  const jobs = await listJobsForApplicationBatch(db, 500);
  const applications = await listApplications(db);
  const submitted = new Set(
    applications.filter((item) => item.status === 'SUBMITTED').map((item) => item.jobId),
  );

  return jobs
    .filter(
      (job) =>
        !submitted.has(job.id) &&
        isRoleRelevant(job.title, job.description ?? '') &&
        parseForm(job.formAnalysisJson ?? '')?.classification === 'SIMPLE',
    )
    .map((job) => ({
      id: job.id,
      title: job.title,
      sourceName: job.sourceName,
      adapterKey: job.adapterKey,
    }));
}

export async function startApplicationBatch(limit?: number): Promise<ApplicationBatchStatus> {
  if (status.running) {
    throw new HandlerError('UNAVAILABLE', 'Пакетная отправка уже выполняется');
  }

  const limits = await getLimitSettings();
  if (!limits.allowRealSubmission) {
    throw new HandlerError(
      'UNAVAILABLE',
      'Реальная отправка отключена. Включите её в Настройках → Лимиты откликов.',
    );
  }

  const { getCoverLetterBatchStatus } = await import('./cover-letter-batch');
  const [evaluation, availability, letters] = await Promise.all([
    getEvaluationRunStatus(),
    getAvailabilityStatus(),
    getCoverLetterBatchStatus(),
  ]);
  if (letters.running) {
    throw new HandlerError('UNAVAILABLE', 'Дождитесь завершения формирования писем');
  }
  if (evaluation.running || availability.running) {
    throw new HandlerError(
      'UNAVAILABLE',
      'Дождитесь завершения оценки AI или проверки доступности',
    );
  }

  const candidates = await buildCandidates();
  if (candidates.length === 0) {
    throw new HandlerError('NOT_FOUND', 'Нет вакансий с простой формой для отправки');
  }

  if (limit !== undefined && (!Number.isInteger(limit) || limit < 1)) {
    throw new HandlerError('UNAVAILABLE', 'Некорректное количество откликов');
  }
  if (limit !== undefined && limit > candidates.length) {
    throw new HandlerError(
      'UNAVAILABLE',
      `Можно отправить не больше ${candidates.length} откликов`,
    );
  }

  const dayStart = new Date();
  dayStart.setHours(0, 0, 0, 0);
  const sentToday = await countSubmittedApplicationsSince(getDatabase().db, dayStart);
  const dailyRemaining =
    limits.maxApplicationsPerDay > 0 ? Math.max(0, limits.maxApplicationsPerDay - sentToday) : 0;

  if (dailyRemaining === 0) {
    throw new HandlerError(
      'UNAVAILABLE',
      `Дневной лимит откликов исчерпан (${limits.maxApplicationsPerDay})`,
    );
  }

  const requested = limit ?? candidates.length;
  const total = Math.min(requested, dailyRemaining, candidates.length);
  if (total === 0) {
    throw new HandlerError('UNAVAILABLE', 'Лимит откликов на сегодня исчерпан');
  }

  controller = new AbortController();
  status = {
    ...idleStatus(candidates.length),
    running: true,
    total,
    startedAt: new Date().toISOString(),
  };

  void runBatch(
    candidates.slice(0, total),
    controller.signal,
    limits.minActionDelayMs,
    limits.maxActionDelayMs,
  );
  return getApplicationBatchStatus();
}

function randomDelayMs(minDelayMs: number, maxDelayMs: number): number {
  const min = Math.min(minDelayMs, maxDelayMs);
  const max = Math.max(minDelayMs, maxDelayMs);
  return min + Math.floor(Math.random() * (max - min + 1));
}

async function runBatch(
  jobs: Array<{ id: string; title: string; sourceName: string | null; adapterKey: string | null }>,
  signal: AbortSignal,
  minDelayMs: number,
  maxDelayMs: number,
): Promise<void> {
  for (const [index, job] of jobs.entries()) {
    if (signal.aborted) break;

    status.currentJobTitle = job.title;
    status.currentJobSourceName = job.sourceName;
    status.currentJobAdapterKey = job.adapterKey;
    status.processed += 1;

    try {
      const result = await submitApplication(job.id);
      if (result.status === 'SUBMITTED') {
        status.submitted += 1;
      } else if (result.status === 'UNCONFIRMED') {
        status.unconfirmed += 1;
        status.lastError = result.message;
        break;
      } else if (result.status === 'BLOCKED') {
        status.failed += 1;
        status.lastError = result.message;
        break;
      } else {
        status.failed += 1;
        status.lastError = result.message;
        break;
      }
    } catch (error) {
      // Вакансия могла измениться между выборкой и отправкой — пропускаем.
      status.skipped += 1;
      status.lastError = error instanceof Error ? error.message : String(error);
      logger.warn('batch application skipped', { jobId: job.id, error: status.lastError });
    }

    // Пауза нужна только перед следующей вакансией, не после последней.
    if (index < jobs.length - 1 && !signal.aborted) {
      await new Promise((resolve) => setTimeout(resolve, randomDelayMs(minDelayMs, maxDelayMs)));
    }
  }

  controller = null;
  status.running = false;
  status.currentJobTitle = null;
  status.currentJobSourceName = null;
  status.currentJobAdapterKey = null;
  status.finishedAt = new Date().toISOString();
}

export async function stopApplicationBatch(): Promise<ApplicationBatchStatus> {
  controller?.abort();
  return getApplicationBatchStatus();
}
