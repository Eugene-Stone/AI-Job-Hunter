import {
  createScanRun,
  finishScanRun,
  markSourceScan,
  saveCollectedJobs,
} from '@ai-vacancy-hunter/database';
import { evaluateStackFilter, findExclusionMatches } from '@ai-vacancy-hunter/domain';
import { DjinniAdapter, DouAdapter, type JobDetails } from '@ai-vacancy-hunter/source-adapters';
import type { ScanStatus, SourceDto } from '@shared/contracts';
import { HandlerError } from '../errors';
import { logger } from '../logger';
import { resetAvailabilityStatus, startAvailabilityCheck } from './availability';
import { collectDouListings } from './dou';
import { collectRobotaListings } from './robota';
import { collectWorkUaListings } from './workua';
import { getDatabase } from './database';
import { resetEvaluationStatus } from './evaluation';
import { fetchPage } from './http';
import { getProfile } from './profile';
import { getEvaluationSettings, getLimitSettings } from './settings';
import { getSources } from './sources';

const REQUEST_DELAY_MS = 1200;

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function idleStatus(): ScanStatus {
  return {
    running: false,
    totalSources: 0,
    processedSources: 0,
    skippedSources: 0,
    currentSourceId: null,
    currentSourceName: null,
    startedAt: null,
    finishedAt: null,
    pagesScanned: 0,
    jobsFound: 0,
    jobsCreated: 0,
    jobsUpdated: 0,
    lastError: null,
  };
}

let status: ScanStatus = idleStatus();
let controller: AbortController | null = null;

async function scanSource(source: SourceDto, signal: AbortSignal): Promise<void> {
  const db = getDatabase().db;
  const runId = await createScanRun(db, source.id);
  const adapter =
    source.adapterKey === 'dou' ? new DouAdapter(fetchPage) : new DjinniAdapter(fetchPage);

  status.currentSourceId = source.id;
  status.currentSourceName = source.name;

  const limits = await getLimitSettings();
  let foundOnPages = 0;

  try {
    const onPage = (page: { pageNumber: number; jobsOnPage: number; url: string }): void => {
      status.pagesScanned += 1;
      status.jobsFound += page.jobsOnPage;
      foundOnPages += page.jobsOnPage;
      logger.info('scan page parsed', {
        page: page.pageNumber,
        jobs: page.jobsOnPage,
        url: page.url,
      });
    };

    const result =
      source.adapterKey === 'dou'
        ? await collectDouListings(source.searchUrl, {
            maxPages: limits.maxPagesPerSource,
            requestDelayMs: REQUEST_DELAY_MS,
            signal,
            onPage,
            fetchPage,
          })
        : source.adapterKey === 'robota'
          ? await collectRobotaListings(source.searchUrl, {
              maxPages: limits.maxPagesPerSource,
              requestDelayMs: REQUEST_DELAY_MS,
              signal,
              onPage,
            })
          : source.adapterKey === 'workua'
            ? await collectWorkUaListings(source.searchUrl, {
                maxPages: limits.maxPagesPerSource,
                requestDelayMs: REQUEST_DELAY_MS,
                signal,
                onPage,
              })
            : await adapter.collectListings(source.searchUrl, {
                maxPages: limits.maxPagesPerSource,
                requestDelayMs: REQUEST_DELAY_MS,
                signal,
                onPage,
              });

    // Жёсткие исключения и фильтр стека применяются детерминированно ещё при
    // сборе: военные вакансии и неподходящий стек не должны попадать в работу.
    const profile = await getProfile();
    const { stackFilter } = await getEvaluationSettings();
    const hardMatch = (job: JobDetails) =>
      findExclusionMatches(
        `${job.title}\n${job.company ?? ''}\n${job.description ?? ''}`,
        profile.exclusions,
      ).find((match) => match.hard);
    const stackMatch = (job: JobDetails) =>
      evaluateStackFilter(job.title, job.description ?? '', stackFilter);
    const saved = await saveCollectedJobs(db, source.id, result.jobs, {
      statusFor: (job: JobDetails) =>
        hardMatch(job) || stackMatch(job).rejected ? 'REJECTED' : 'DISCOVERED',
      reasonFor: (job: JobDetails) => {
        const match = hardMatch(job);
        if (match) {
          const terms = match.matchedTerms.length > 0 ? `: ${match.matchedTerms.join(', ')}` : '';
          return `Жёсткое исключение «${match.label}»${terms}`;
        }
        return stackMatch(job).reason;
      },
    });
    status.jobsCreated += saved.created;
    status.jobsUpdated += saved.updated;

    await finishScanRun(db, runId, {
      status: 'SUCCESS',
      discoveredCount: saved.created,
      processedCount: result.jobs.length,
      reviewCount: 0,
      errorCount: 0,
      errorSummary: null,
    });
    await markSourceScan(db, source.id, { success: true });

    logger.info('source scan finished', {
      sourceId: source.id,
      pages: result.pagesScanned,
      found: result.jobs.length,
      created: saved.created,
      updated: saved.updated,
    });
  } catch (error) {
    const aborted =
      signal.aborted || (error instanceof DOMException && error.name === 'AbortError');
    const message = aborted ? 'Остановлено пользователем' : messageOf(error);

    if (!aborted) {
      status.lastError = `${source.name}: ${message}`;
      logger.error('source scan failed', { sourceId: source.id, error: message });
    }

    await finishScanRun(db, runId, {
      status: aborted ? 'STOPPED' : 'FAILED',
      discoveredCount: 0,
      processedCount: foundOnPages,
      reviewCount: 0,
      errorCount: aborted ? 0 : 1,
      errorSummary: message,
    });

    if (!aborted) {
      await markSourceScan(db, source.id, { success: false, error: message });
    }
  }
}

async function runSources(sources: SourceDto[], signal: AbortSignal): Promise<void> {
  for (const source of sources) {
    if (signal.aborted) break;
    await scanSource(source, signal);
    status.processedSources += 1;
  }

  controller = null;
  status.running = false;
  status.currentSourceId = null;
  status.currentSourceName = null;
  status.finishedAt = new Date().toISOString();

  // После сканирования сразу проверяем доступность новых вакансий.
  // Ошибки (нет браузера/входа) не должны ломать скан: вакансии останутся
  // с пометкой «Не проверено», а пользователь сможет нажать «Перепроверить».
  if (!signal.aborted) {
    try {
      await startAvailabilityCheck(undefined, { onlyUnchecked: true });
    } catch (error) {
      if (!(error instanceof HandlerError && error.code === 'NOT_FOUND')) {
        logger.warn('automatic availability check failed to start', {
          error: messageOf(error),
        });
      }
    }
  }
}

export async function getScanStatus(): Promise<ScanStatus> {
  return { ...status };
}

export async function startScanAll(): Promise<ScanStatus> {
  // Новый скан начинает новую сессию: завершённые панели прошлой сессии убираем.
  resetEvaluationStatus();
  resetAvailabilityStatus();

  if (status.running) {
    throw new HandlerError('UNAVAILABLE', 'Сканирование уже выполняется');
  }

  const enabled = (await getSources()).filter((source) => source.enabled);
  if (enabled.length === 0) {
    throw new HandlerError('NOT_FOUND', 'Нет включённых источников');
  }

  const supported = enabled.filter(
    (source) =>
      source.adapterKey === 'djinni' ||
      source.adapterKey === 'dou' ||
      source.adapterKey === 'robota' ||
      source.adapterKey === 'workua',
  );
  if (supported.length === 0) {
    throw new HandlerError(
      'UNAVAILABLE',
      'Нет включённых источников с реализованным адаптером (сейчас поддерживаются Djinni, DOU, Robota.ua и Work.ua)',
    );
  }

  controller = new AbortController();
  status = idleStatus();
  status.running = true;
  status.totalSources = enabled.length;
  status.skippedSources = enabled.length - supported.length;
  status.startedAt = new Date().toISOString();

  const signal = controller.signal;
  void runSources(supported, signal);

  return getScanStatus();
}

export async function startScanSource(sourceId: string): Promise<ScanStatus> {
  resetEvaluationStatus();
  resetAvailabilityStatus();

  if (status.running) {
    throw new HandlerError('UNAVAILABLE', 'Сканирование уже выполняется');
  }

  const source = (await getSources()).find((item) => item.id === sourceId);
  if (!source) {
    throw new HandlerError('NOT_FOUND', 'Источник не найден');
  }
  if (!source.enabled) {
    throw new HandlerError('UNAVAILABLE', 'Источник выключен');
  }
  if (
    source.adapterKey !== 'djinni' &&
    source.adapterKey !== 'dou' &&
    source.adapterKey !== 'robota' &&
    source.adapterKey !== 'workua'
  ) {
    throw new HandlerError('UNAVAILABLE', 'Адаптер этого источника ещё не реализован (Phase 8)');
  }

  controller = new AbortController();
  status = idleStatus();
  status.running = true;
  status.totalSources = 1;
  status.startedAt = new Date().toISOString();

  const signal = controller.signal;
  void runSources([source], signal);

  return getScanStatus();
}

export async function stopScan(): Promise<ScanStatus> {
  controller?.abort();
  return getScanStatus();
}
