import {
  listJobsForAvailabilityCheck,
  markJobAppliedExternally,
  markJobNotEligible,
  setJobAvailability,
} from '@ai-job-hunter/database';
import { analyzeDjinniApplicationForm } from '@ai-job-hunter/source-adapters';
import type { AvailabilityStatus } from '@shared/contracts';
import { HandlerError } from '../errors';
import { logger } from '../logger';
import { getDatabase } from './database';
import { closeBrowser, isBrowserRunning, readBrowserPage } from './browser';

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
    startedAt: null,
    finishedAt: null,
    lastError: null,
  };
}

let status: AvailabilityStatus = idleStatus();
let controller: AbortController | null = null;

export async function getAvailabilityStatus(): Promise<AvailabilityStatus> {
  return { ...status };
}

export async function startAvailabilityCheck(limit?: number): Promise<AvailabilityStatus> {
  if (status.running) {
    throw new HandlerError('UNAVAILABLE', 'Проверка доступности уже выполняется');
  }

  const jobs = await listJobsForAvailabilityCheck(getDatabase().db, Math.min(limit ?? 200, 500));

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
    jobs.map((job) => ({ id: job.id, title: job.title, url: job.canonicalUrl })),
    controller.signal,
    wasRunning,
  );

  return getAvailabilityStatus();
}

async function runChecks(
  jobs: Array<{ id: string; title: string; url: string }>,
  signal: AbortSignal,
  wasRunning: boolean,
): Promise<void> {
  for (const job of jobs) {
    if (signal.aborted) break;

    status.currentJobTitle = job.title;
    status.processed += 1;

    try {
      const page = await readBrowserPage(job.url, { headless: true });
      const analysis = analyzeDjinniApplicationForm(page.html);

      if (analysis.applicationState === 'ALREADY_APPLIED') {
        await markJobAppliedExternally(getDatabase().db, job.id);
        status.alreadyApplied += 1;
        status.unavailable += 1;
      } else if (analysis.applicationState === 'NOT_ELIGIBLE') {
        await markJobNotEligible(getDatabase().db, job.id);
        status.unavailable += 1;
      } else if (analysis.classification !== 'UNSUPPORTED') {
        await setJobAvailability(getDatabase().db, job.id, true);
        status.available += 1;
      } else {
        // Djinni не показывает форму отклика: кандидат не проходит условия вакансии.
        await setJobAvailability(getDatabase().db, job.id, false);
        status.unavailable += 1;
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
