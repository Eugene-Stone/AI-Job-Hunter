import {
  appSettings,
  listApplications,
  listJobsForApplicationBatch,
  listLatestEvaluations,
} from '@ai-vacancy-hunter/database';
import { isRoleRelevant } from '@ai-vacancy-hunter/domain';
import { isOpenRouterFreeModel, type CoverLetterLanguage } from '@ai-vacancy-hunter/ai';
import { like } from 'drizzle-orm';
import type { CoverLetterBatchScope, CoverLetterBatchStatus } from '@shared/contracts';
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

function idleStatus(
  available = 0,
  availableSimple = 0,
  availableComplex = 0,
  availableAiApproved = 0,
): CoverLetterBatchStatus {
  return {
    running: false,
    total: 0,
    processed: 0,
    generated: 0,
    failed: 0,
    available,
    availableSimple,
    availableComplex,
    availableAiApproved,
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

type LetterBatchCandidate = {
  id: string;
  title: string;
  sourceName: string | null;
  adapterKey: string | null;
  classification: 'SIMPLE' | 'COMPLEX';
  aiApproved: boolean;
};

async function buildCandidates(): Promise<LetterBatchCandidate[]> {
  const db = getDatabase().db;
  const [jobs, applications, withLetter] = await Promise.all([
    listJobsForApplicationBatch(db, 500),
    listApplications(db),
    listJobsWithGeneratedLetter(),
  ]);

  const submitted = new Set(
    applications.filter((item) => item.status === 'SUBMITTED').map((item) => item.jobId),
  );

  const base: Array<Omit<LetterBatchCandidate, 'aiApproved'>> = [];
  for (const job of jobs) {
    if (
      submitted.has(job.id) ||
      withLetter.has(job.id) ||
      !isRoleRelevant(job.title, job.description ?? '')
    ) {
      continue;
    }
    const classification = parseForm(job.formAnalysisJson ?? '')?.classification;
    if (classification !== 'SIMPLE' && classification !== 'COMPLEX') continue;
    base.push({
      id: job.id,
      title: job.title,
      sourceName: job.sourceName,
      adapterKey: job.adapterKey,
      classification,
    });
  }
  if (base.length === 0) return [];
  const evaluations = await listLatestEvaluations(
    db,
    base.map((candidate) => candidate.id),
  );
  return base.map((candidate) => ({
    ...candidate,
    aiApproved: evaluations.get(candidate.id)?.category === 'MATCH',
  }));
}

function selectCandidates(
  candidates: LetterBatchCandidate[],
  scope: CoverLetterBatchScope,
): LetterBatchCandidate[] {
  if (scope === 'simple') return candidates.filter((item) => item.classification === 'SIMPLE');
  if (scope === 'complex') return candidates.filter((item) => item.classification === 'COMPLEX');
  if (scope === 'aiApproved') return candidates.filter((item) => item.aiApproved);
  return candidates;
}

function candidateCounts(candidates: LetterBatchCandidate[]): {
  available: number;
  availableSimple: number;
  availableComplex: number;
  availableAiApproved: number;
} {
  return {
    available: candidates.length,
    availableSimple: candidates.filter((item) => item.classification === 'SIMPLE').length,
    availableComplex: candidates.filter((item) => item.classification === 'COMPLEX').length,
    availableAiApproved: candidates.filter((item) => item.aiApproved).length,
  };
}

/** Статус пакетного формирования писем + число доступных вакансий. */
export async function getCoverLetterBatchStatus(): Promise<CoverLetterBatchStatus> {
  if (status.running) {
    return { ...status };
  }
  const candidates = await buildCandidates();
  return { ...status, ...candidateCounts(candidates) };
}

export async function startCoverLetterBatch(
  language: CoverLetterLanguage = 'auto',
  scope: CoverLetterBatchScope = 'simple',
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

  const allCandidates = await buildCandidates();
  const candidates = selectCandidates(allCandidates, scope);
  if (candidates.length === 0) {
    throw new HandlerError('NOT_FOUND', 'Нет доступных вакансий без сформированного письма');
  }

  const allCounts = candidateCounts(allCandidates);
  controller = new AbortController();
  status = {
    ...idleStatus(
      candidates.length,
      allCounts.availableSimple,
      allCounts.availableComplex,
      allCounts.availableAiApproved,
    ),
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
  Object.assign(status, candidateCounts(await buildCandidates()));
}

export async function stopCoverLetterBatch(): Promise<CoverLetterBatchStatus> {
  controller?.abort();
  return getCoverLetterBatchStatus();
}
