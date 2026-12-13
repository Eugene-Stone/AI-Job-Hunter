import {
  getJob,
  listJobsForAvailabilityCheck,
  markJobAppliedExternally,
  markJobNotEligible,
  setJobAvailability,
  setJobFormAnalysis,
} from '@ai-vacancy-hunter/database';
import {
  analyzeApplicationForm,
  DJINNI_FORM_ANALYSIS_VERSION,
} from '@ai-vacancy-hunter/source-adapters';
import type { AvailabilityStatus } from '@shared/contracts';
import { HandlerError } from '../errors';
import { logger } from '../logger';
import { getDatabase } from './database';
import { closeBrowser, isBrowserRunning } from './browser';
import { readApplicationAnalysisPage } from './application-inspection';
import { resetEvaluationStatus } from './evaluation';

function idleStatus(): AvailabilityStatus {
  return {
    running: false,
    total: 0,
    processed: 0,
    available: 0,
    unavailable: 0,
    alreadyApplied: 0,
    failed: 0,
    currentJobTitle: null,
    currentJobSourceName: null,
    currentJobAdapterKey: null,
    startedAt: null,
    finishedAt: null,
    lastError: null,
  };
}

let status: AvailabilityStatus = idleStatus();
let controller: AbortController | null = null;

export type JobAvailabilityResult = 'available' | 'unavailable' | 'already_applied' | 'unknown';

/**
 * Обязательная проверка одной вакансии в авторизованной сессии.
 * Если формы/кнопки отклика нет — вакансия отклоняется как недоступная.
 */
export async function verifyJobAvailability(jobId: string): Promise<JobAvailabilityResult> {
  const db = getDatabase().db;
  const job = await getJob(db, jobId);
  if (!job) return 'unknown';

  if (job.status === 'APPLIED' || job.status === 'APPLIED_MANUALLY') {
    return 'already_applied';
  }

  try {
    const page = await readApplicationAnalysisPage(job.canonicalUrl);
    const analysis = analyzeApplicationForm(page.html, page.url);

    // Сохраняем разбор формы на вакансии: будущие «Проверить готовность»
    // и открытие карточки не будут заново открывать браузер.
    await setJobFormAnalysis(
      db,
      jobId,
      JSON.stringify({
        analysisVersion: DJINNI_FORM_ANALYSIS_VERSION,
        classification: analysis.classification,
        fields: analysis.fieldsDetailed,
        questions: analysis.questions,
        supportsCvUpload: analysis.supportsCvUpload,
        applicationState: analysis.applicationState,
        eligibilityIssues: analysis.eligibilityIssues,
        resumeOptions: analysis.resumeOptions,
        salaryHint: analysis.salaryHint,
      }),
      DJINNI_FORM_ANALYSIS_VERSION,
    );

    if (analysis.applicationState === 'ALREADY_APPLIED') {
      await markJobAppliedExternally(db, jobId);
      return 'already_applied';
    }

    if (analysis.applicationState === 'NOT_ELIGIBLE') {
      const reason =
        analysis.eligibilityIssues.length > 0
          ? `Профиль не соответствует требованиям сайта: ${analysis.eligibilityIssues.join('; ')}`
          : analysis.reason;
      await markJobNotEligible(db, jobId, reason);
      return 'unavailable';
    }

    if (analysis.applicationState === 'EXTERNAL_REDIRECT') {
      await markJobNotEligible(db, jobId, analysis.reason);
      return 'unavailable';
    }

    if (analysis.classification === 'UNSUPPORTED') {
      await markJobNotEligible(db, jobId, analysis.reason);
      return 'unavailable';
    }

    await setJobAvailability(db, jobId, true);
    return 'available';
  } catch (error) {
    logger.warn('job availability verification failed', {
      jobId,
      error: error instanceof Error ? error.message : String(error),
    });
    return 'unknown';
  }
}

export async function getAvailabilityStatus(): Promise<AvailabilityStatus> {
  return { ...status };
}

/** Сбрасывает панель проверки. force=true останавливает активную проверку. */
export function resetAvailabilityStatus(force = false): void {
  if (status.running && !force) return;
  if (force) controller?.abort();
  controller = null;
  status = idleStatus();
}

export async function startAvailabilityCheck(
  limit?: number,
  options: { onlyUnchecked?: boolean } = {},
): Promise<AvailabilityStatus> {
  if (status.running) {
    throw new HandlerError('UNAVAILABLE', 'Проверка доступности уже выполняется');
  }

  // На экране должна быть панель только текущей операции.
  resetEvaluationStatus();

  // Автозапуск после скана проверяет только непроверенные вакансии.
  // Ручное «Перепроверить» заново смотрит и уже проверенные.
  const jobs = await listJobsForAvailabilityCheck(getDatabase().db, Math.min(limit ?? 200, 500), {
    includeChecked: !options.onlyUnchecked,
  });

  if (jobs.length === 0) {
    throw new HandlerError('NOT_FOUND', 'Нет непроверенных вакансий');
  }

  const wasRunning = isBrowserRunning();

  controller = new AbortController();
  status = {
    ...idleStatus(),
    running: true,
    total: jobs.length,
    startedAt: new Date().toISOString(),
  };

  void runChecks(
    jobs.map((job) => ({
      id: job.id,
      title: job.title,
      url: job.canonicalUrl,
      sourceName: job.sourceName,
      adapterKey: job.adapterKey,
    })),
    controller.signal,
    wasRunning,
  );

  return getAvailabilityStatus();
}

async function runChecks(
  jobs: Array<{
    id: string;
    title: string;
    url: string;
    sourceName: string | null;
    adapterKey: string | null;
  }>,
  signal: AbortSignal,
  wasRunning: boolean,
): Promise<void> {
  for (const job of jobs) {
    if (signal.aborted) break;

    status.currentJobTitle = job.title;
    status.currentJobSourceName = job.sourceName;
    status.currentJobAdapterKey = job.adapterKey;
    status.processed += 1;

    try {
      const result = await verifyJobAvailability(job.id);

      if (result === 'already_applied') {
        status.alreadyApplied += 1;
        status.unavailable += 1;
      } else if (result === 'available') {
        status.available += 1;
      } else if (result === 'unavailable') {
        status.unavailable += 1;
      } else {
        status.failed += 1;
        status.lastError = 'Не удалось проверить доступность формы';
      }
    } catch (error) {
      status.failed += 1;
      status.lastError = error instanceof Error ? error.message : String(error);
      logger.warn('availability check failed', { jobId: job.id, error: status.lastError });
      // Скорее всего проблема с браузером/сетью — дальше нет смысла.
      break;
    }

    await new Promise((resolve) => setTimeout(resolve, 600));
  }

  controller = null;
  status.running = false;
  status.currentJobTitle = null;
  status.currentJobSourceName = null;
  status.currentJobAdapterKey = null;
  status.finishedAt = new Date().toISOString();

  // Если браузер запускали только для проверки (headless) — закрываем его,
  // чтобы следующее «Открыть в браузере» создало видимое окно.
  if (!wasRunning) {
    try {
      await closeBrowser();
    } catch {
      // Закрытие не критично для результата проверки.
    }
  }
}

export async function stopAvailabilityCheck(): Promise<AvailabilityStatus> {
  controller?.abort();
  return getAvailabilityStatus();
}
