import {
  appSettings,
  listApplications,
  listJobsForApplicationBatch,
} from '@ai-vacancy-hunter/database';
import { isRoleRelevant } from '@ai-vacancy-hunter/domain';
import { isOpenRouterFreeModel, type CoverLetterLanguage } from '@ai-vacancy-hunter/ai';
import { like } from 'drizzle-orm';
import type { CoverLetterBatchStatus } from '@shared/contracts';
import { HandlerError } from '../errors';
import { logger } from '../logger';
import { getApplicationBatchStatus } from './application-batch';
import { parseForm } from './applications';
import { generateCoverLetterForJob, getSavedGeneratedCoverLetter } from './cover-letter';
import { getDatabase } from './database';
import { getEvaluationRunStatus } from './evaluation';
import { getAiRuntimeConfig } from './settings';

const GENERATED_KEY_PREFIX = 'applications.generatedCoverLetter.';
const DELAY_BETWEEN_LETTERS_MS = 1200;
const FREE_DELAY_BETWEEN_LETTERS_MS = 3200;

function idleStatus(available = 0): CoverLetterBatchStatus {
  return {
    running: false,
    total: 0,
    processed: 0,
    generated: 0,
    failed: 0,
    available,
    currentJobId: null,
    currentJobTitle: null,
    currentJobSourceName: null,
    currentJobAdapterKey: null,
    startedAt: null,
    finishedAt: null,
    lastError: null,
  };
}

let status: CoverLetterBatchStatus = idleStatus();
let controller: AbortController | null = null;

async function listJobsWithGeneratedLetter(): Promise<Set<string>> {
  const rows = await getDatabase()
    .db.select({ key: appSettings.key })
    .from(appSettings)
    .where(like(appSettings.key, `${GENERATED_KEY_PREFIX}%`));

  return new Set(rows.map((row) => row.key.slice(GENERATED_KEY_PREFIX.length)));
}

async function buildCandidates(): Promise<
  Array<{ id: string; title: string; sourceName: string | null; adapterKey: string | null }>
> {
  const db = getDatabase().db;
  const [jobs, applications, withLetter] = await Promise.all([
    listJobsForApplicationBatch(db, 500),
    listApplications(db),
    listJobsWithGeneratedLetter(),
  ]);

  const submitted = new Set(
    applications.filter((item) => item.status === 'SUBMITTED').map((item) => item.jobId),
  );

  return jobs
    .filter(
      (job) =>
        !submitted.has(job.id) &&
        !withLetter.has(job.id) &&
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

/** Статус пакетного формирования писем + число доступных вакансий. */
export async function getCoverLetterBatchStatus(): Promise<CoverLetterBatchStatus> {
  if (status.running) {
    return { ...status };
  }
  return { ...status, available: (await buildCandidates()).length };
}

export async function startCoverLetterBatch(
  language: CoverLetterLanguage = 'auto',
): Promise<CoverLetterBatchStatus> {
  if (status.running) {
    throw new HandlerError('UNAVAILABLE', 'Формирование писем уже выполняется');
  }

  const [sendBatch, evaluation] = await Promise.all([
    getApplicationBatchStatus(),
    getEvaluationRunStatus(),
  ]);
  if (sendBatch.running) {
    throw new HandlerError('UNAVAILABLE', 'Дождитесь завершения пакетной отправки откликов');
  }
  if (evaluation.running) {
    throw new HandlerError('UNAVAILABLE', 'Дождитесь завершения оценки AI');
  }

  // Явная проверка ключа: иначе каждая вакансия завершится одной и той же ошибкой.
  const runtime = await getAiRuntimeConfig();
  const delayMs = isOpenRouterFreeModel(runtime.baseUrl, runtime.model)
    ? FREE_DELAY_BETWEEN_LETTERS_MS
    : DELAY_BETWEEN_LETTERS_MS;

  const candidates = await buildCandidates();
  if (candidates.length === 0) {
    throw new HandlerError('NOT_FOUND', 'Нет вакансий с простой формой без сформированного письма');
  }

  controller = new AbortController();
  status = {
    ...idleStatus(candidates.length),
    running: true,
    total: candidates.length,
    startedAt: new Date().toISOString(),
  };

  void runBatch(candidates, controller.signal, delayMs, language);
  return getCoverLetterBatchStatus();
}

async function runBatch(
  jobs: Array<{ id: string; title: string; sourceName: string | null; adapterKey: string | null }>,
  signal: AbortSignal,
  delayMs: number,
  language: CoverLetterLanguage,
): Promise<void> {
  for (const [index, job] of jobs.entries()) {
    if (signal.aborted) break;

    status.currentJobId = job.id;
    status.currentJobTitle = job.title;
    status.currentJobSourceName = job.sourceName;
    status.currentJobAdapterKey = job.adapterKey;
    status.processed += 1;

    try {
      // Уже сформированное письмо не перезаписываем: пачка считает только
      // вакансии, для которых письма ещё нет.
      const existing = await getSavedGeneratedCoverLetter(job.id);
      if (existing) {
        status.generated += 1;
      } else {
        await generateCoverLetterForJob(job.id, language);
        status.generated += 1;
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      status.failed += 1;
      status.lastError = message;
      logger.warn('cover letter batch item failed', { jobId: job.id, error: message });

      // Ошибки конфигурации и лимитов повторять бессмысленно — останавливаем пачку.
      if (/(AI-ключ|частоту запросов|429|не настроен)/i.test(message)) {
        break;
      }
    }

    if (index < jobs.length - 1 && !signal.aborted) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }

  controller = null;
  status.running = false;
  status.currentJobId = null;
  status.currentJobTitle = null;
  status.currentJobSourceName = null;
  status.currentJobAdapterKey = null;
  status.finishedAt = new Date().toISOString();
  status.available = (await buildCandidates()).length;
}

export async function stopCoverLetterBatch(): Promise<CoverLetterBatchStatus> {
  controller?.abort();
  return getCoverLetterBatchStatus();
}
