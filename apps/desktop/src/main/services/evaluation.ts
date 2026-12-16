import {
  evaluateStackFilter,
  findExclusionMatches,
  isRoleRelevant,
  jobStatusForEvaluation,
  type CandidateProfile,
  type ExclusionMatch,
  type JobStatus,
  type RejectionKind,
} from '@ai-vacancy-hunter/domain';
import {
  AIError,
  OpenAICompatibleProvider,
  PROMPT_VERSION,
  finalizeDecision,
  isOpenRouterFreeModel,
  matchesEvaluationLanguage,
  sanitizeResumeTextForEvaluation,
  toEvaluationProfile,
  type EvaluationLanguage,
  type TokenUsage,
  type VacancyDecision,
} from '@ai-vacancy-hunter/ai';
import {
  createReviewItemIfNeeded,
  getJob,
  getLatestEvaluation,
  resetAiFailureReviews,
  resetJobForEvaluation,
  restoreJobEvaluationState,
  listJobsByStatus,
  listJobsForEvaluation,
  countJobsForEvaluation,
  overrideJobStatus,
  restoreJobForRecheck,
  saveJobEvaluation,
  setJobRejectionKind,
  setJobRejectionReason,
  setJobStatus,
  type JobEvaluationRecord,
} from '@ai-vacancy-hunter/database';
import type {
  Evaluation,
  EvaluationLocale,
  EvaluationRunStatus,
  VacancyFormScope,
} from '@shared/contracts';
import { HandlerError } from '../errors';
import { logger } from '../logger';
import { getDatabase } from './database';
import { resetAvailabilityStatus, verifyJobAvailability } from './availability';
import { extractCvTextFromPdf } from './cv-import';
import { readCvFile } from './documents';
import { getProfile } from './profile';
import { getAiRuntimeConfig, getEvaluationSettings } from './settings';

const provider = new OpenAICompatibleProvider();
const PROVIDER_NAME = 'openai-compatible';
const FREE_REQUEST_DELAY_MS = 3200;
const FREE_TIMEOUT_MS = 90_000;

let resumeTextCache: { sha256: string; text: string } | null = null;

/**
 * Текст резюме для opt-in AI-оценки. Извлекается локально из PDF и
 * кешируется по sha256 файла, чтобы пакетная оценка не парсила PDF на каждой
 * вакансии. Контакты вырезаются перед отправкой в промпт.
 */
async function loadResumeTextForEvaluation(): Promise<string | null> {
  try {
    const cv = await readCvFile();
    if (!cv) return null;
    if (resumeTextCache?.sha256 === cv.metadata.sha256) return resumeTextCache.text;
    const text = await extractCvTextFromPdf(cv.buffer);
    resumeTextCache = { sha256: cv.metadata.sha256, text };
    logger.info('cv text extracted for evaluation', { characters: text.length });
    return text;
  } catch (error) {
    logger.warn('cv text extraction failed for evaluation', {
      error: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}

function parseJsonArray(value: string | null): string[] {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string')
      : [];
  } catch {
    return [];
  }
}

export function toEvaluationDto(row: JobEvaluationRecord): Evaluation {
  return {
    id: row.id,
    jobId: row.jobId,
    provider: row.provider,
    model: row.model,
    promptVersion: row.promptVersion,
    category: row.category as Evaluation['category'],
    score: row.score,
    confidence: row.confidence,
    reasons: parseJsonArray(row.reasonsJson),
    matchedRequirements: parseJsonArray(row.matchedRequirementsJson),
    missingRequirements: parseJsonArray(row.missingRequirementsJson),
    concerns: parseJsonArray(row.concernsJson),
    hardExclusions: parseJsonArray(row.hardExclusionsJson),
    durationMs: row.durationMs ?? null,
    evaluatedAt: row.evaluatedAt.toISOString(),
  };
}

async function prepareEvaluationStatus(jobId: string, currentStatus: string): Promise<void> {
  const db = getDatabase().db;
  if (currentStatus === 'EVALUATION_PENDING') return;
  if (currentStatus === 'DISCOVERED') {
    await setJobStatus(db, jobId, 'EXTRACTED');
  }
  await setJobStatus(db, jobId, 'EVALUATION_PENDING');
}

async function saveAndApply(input: {
  jobId: string;
  provider: string;
  model: string;
  promptVersion: string;
  category: Evaluation['category'];
  roleRelevant: boolean;
  hardExclusion: boolean;
  score: number;
  confidence: number;
  reasons: string[];
  matchedRequirements: string[];
  missingRequirements: string[];
  concerns: string[];
  hardExclusions: string[];
  rawResponse: string | null;
  durationMs: number;
  rejectionKind?: RejectionKind;
}): Promise<Evaluation> {
  const db = getDatabase().db;
  const { roleRelevant, hardExclusion, rejectionKind, ...evaluationInput } = input;
  const row = await saveJobEvaluation(db, evaluationInput);
  // Не-AI причины (жёсткое исключение, фильтр стека) по-прежнему отклоняют
  // вакансию; обычный вердикт AI REJECT оставляет её в активном списке.
  const workflowStatus =
    rejectionKind && rejectionKind !== 'AI'
      ? 'REJECTED'
      : jobStatusForEvaluation(input.category, {
          roleRelevant,
          hardExclusion,
        });
  await setJobStatus(db, input.jobId, workflowStatus);

  if (workflowStatus === 'REJECTED') {
    const reason =
      input.hardExclusions.length > 0
        ? (input.reasons[0] ?? input.hardExclusions[0] ?? 'Жёсткое исключение')
        : (input.reasons[0] ?? 'AI отклонил вакансию');
    await setJobRejectionReason(db, input.jobId, reason, rejectionKind ?? 'AI');
  }

  if (workflowStatus === 'MATCH' || workflowStatus === 'REVIEW') {
    // Проверяем доступность и для MATCH, и для REVIEW: «Подходит» по мнению AI
    // ещё не значит, что на сайте есть форма отклика. Уже подтверждённую
    // доступность повторно не перепроверяем, чтобы не открывать браузер зря.
    const current = await getJob(db, input.jobId);
    const availability =
      current?.applicationAvailable === true
        ? 'available'
        : await verifyJobAvailability(input.jobId);

    if (
      workflowStatus === 'REVIEW' &&
      availability !== 'unavailable' &&
      availability !== 'already_applied'
    ) {
      // verifyJobAvailability сохранил разбор формы на вакансии — передаём его
      // в очередь разбора, чтобы форма была видна без повторного открытия браузера.
      const afterCheck = await getJob(db, input.jobId);
      await createReviewItemIfNeeded(db, {
        jobId: input.jobId,
        reasonCode: 'AI_REVIEW',
        reasonText: input.reasons.slice(0, 5).join('; ') || 'Требуется ручная проверка',
        detectedAnalysis: parseJsonObject(afterCheck?.formAnalysisJson ?? null),
      });
    }
  }

  return toEvaluationDto(row);
}

function parseJsonObject(value: string | null): unknown | null {
  if (!value) return null;
  try {
    const parsed: unknown = JSON.parse(value);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function exclusionPayload(matches: ExclusionMatch[]): {
  reasons: string[];
  hardExclusions: string[];
} {
  const reasons = matches.map(
    (match) => `Жёсткое исключение «${match.label}»: ${match.matchedTerms.join(', ')}`,
  );
  const hardExclusions = matches.map(
    (match) => `${match.ruleId}: ${match.matchedTerms.join(', ')}`,
  );
  return { reasons, hardExclusions };
}

interface EvaluationOutcome {
  evaluation: Evaluation;
  usage: TokenUsage | null;
}

async function evaluateJobInternal(
  id: string,
  locale: EvaluationLocale = 'uk',
): Promise<EvaluationOutcome> {
  const db = getDatabase().db;
  const job = await getJob(db, id);
  if (!job) {
    throw new HandlerError('NOT_FOUND', 'Вакансия не найдена');
  }
  if (!['DISCOVERED', 'EXTRACTED', 'EVALUATION_PENDING'].includes(job.status)) {
    throw new HandlerError('UNAVAILABLE', 'Вакансия уже оценена');
  }

  const startedAt = Date.now();
  const profile: CandidateProfile = await getProfile();
  const thresholds = await getEvaluationSettings();

  const text = [job.title, job.company ?? '', job.description ?? ''].join('\n');
  const roleRelevant = isRoleRelevant(job.title, job.description ?? '');
  const exclusions = findExclusionMatches(text, profile.exclusions).filter((match) => match.hard);

  if (exclusions.length > 0) {
    await prepareEvaluationStatus(id, job.status);
    const payload = exclusionPayload(exclusions);
    logger.info('vacancy rejected by hard exclusion', { jobId: id });
    const evaluation = await saveAndApply({
      jobId: id,
      provider: 'local-exclusion',
      model: 'hard-exclusions',
      promptVersion: 'exclusions-v1',
      category: 'REJECT',
      rejectionKind: 'HARD',
      roleRelevant,
      hardExclusion: true,
      score: 0,
      confidence: 1,
      reasons: payload.reasons,
      matchedRequirements: [],
      missingRequirements: [],
      concerns: [],
      hardExclusions: payload.hardExclusions,
      rawResponse: null,
      durationMs: Date.now() - startedAt,
    });
    return { evaluation, usage: null };
  }

  const stackReason = evaluateStackFilter(
    job.title,
    job.description ?? '',
    thresholds.stackFilter,
  ).reason;
  if (stackReason) {
    await prepareEvaluationStatus(id, job.status);
    logger.info('vacancy rejected by unsupported stack', { jobId: id, reason: stackReason });
    const evaluation = await saveAndApply({
      jobId: id,
      provider: 'local-stack',
      model: 'stack-filter',
      promptVersion: 'stack-v1',
      category: 'REJECT',
      rejectionKind: 'STACK',
      roleRelevant,
      hardExclusion: false,
      score: 0,
      confidence: 1,
      reasons: [stackReason],
      matchedRequirements: [],
      missingRequirements: [],
      concerns: [],
      hardExclusions: [],
      rawResponse: null,
      durationMs: Date.now() - startedAt,
    });
    return { evaluation, usage: null };
  }

  // Без ключа и при ошибке конфигурации статус вакансии не меняется:
  // пользователь исправит настройки и повторит оценку.
  const runtimeConfig = await getAiRuntimeConfig();
  const freeTier = isOpenRouterFreeModel(runtimeConfig.baseUrl, runtimeConfig.model);
  const config = freeTier ? { ...runtimeConfig, timeoutMs: FREE_TIMEOUT_MS } : runtimeConfig;

  // Текст резюме отправляется только при явно включённой настройке
  // и после очистки от контактов/ссылок; профиль остаётся основным критерием.
  const resumeText = thresholds.useResumeInEvaluation ? await loadResumeTextForEvaluation() : null;
  const preparedResumeText = resumeText
    ? sanitizeResumeTextForEvaluation(resumeText, {
        fullName: profile.fullName,
        email: profile.email,
        phone: profile.phone,
      })
    : '';

  let decision: VacancyDecision;
  let rawResponse: string | null;
  let usage: TokenUsage | null;

  try {
    const language = locale as EvaluationLanguage;
    let result = await provider.classifyVacancy(
      {
        vacancy: {
          title: job.title,
          company: job.company,
          location: job.location,
          workFormat: job.workFormat,
          employmentType: job.employmentType,
          salaryMin: job.salaryMin,
          salaryMax: job.salaryMax,
          salaryCurrency: job.salaryCurrency,
          salaryPeriod: job.salaryPeriod,
          description: job.description ?? '',
        },
        profile: toEvaluationProfile(profile),
        ...(preparedResumeText ? { resumeText: preparedResumeText } : {}),
        language,
      },
      config,
    );

    const explanationTexts = (candidate: VacancyDecision): string[] => [
      ...candidate.reasons,
      ...candidate.matchedRequirements,
      ...candidate.missingMandatoryRequirements,
      ...candidate.concerns,
    ];
    if (!matchesEvaluationLanguage(explanationTexts(result.decision), language)) {
      logger.warn('vacancy evaluation language mismatch, retrying', {
        jobId: id,
        expected: language,
      });
      result = await provider.classifyVacancy(
        {
          vacancy: {
            title: job.title,
            company: job.company,
            location: job.location,
            workFormat: job.workFormat,
            employmentType: job.employmentType,
            salaryMin: job.salaryMin,
            salaryMax: job.salaryMax,
            salaryCurrency: job.salaryCurrency,
            salaryPeriod: job.salaryPeriod,
            description: job.description ?? '',
          },
          profile: toEvaluationProfile(profile),
          ...(preparedResumeText ? { resumeText: preparedResumeText } : {}),
          language,
          languageRetry: true,
        },
        config,
      );
      if (!matchesEvaluationLanguage(explanationTexts(result.decision), language)) {
        logger.warn('vacancy evaluation language still mismatched', {
          jobId: id,
          expected: language,
        });
      }
    }

    decision = result.decision;
    rawResponse = result.rawResponse;
    usage = result.usage;
  } catch (error) {
    if (
      error instanceof AIError &&
      (error.code === 'AUTH' || error.code === 'BAD_REQUEST' || error.code === 'NOT_FOUND')
    ) {
      throw new HandlerError('UNAVAILABLE', error.message);
    }

    if (error instanceof AIError && error.code === 'RATE_LIMIT') {
      // Лимит бесплатного провайдера — не ошибка вакансии. Останавливаем прогон,
      // чтобы не заваливать очередь ложными REVIEW и не добивать квоту.
      throw new HandlerError(
        'UNAVAILABLE',
        'Провайдер ограничил частоту запросов (429). Оценка остановлена, повторите позже.',
      );
    }

    const message = error instanceof Error ? error.message : 'Ошибка AI-провайдера';
    logger.warn('vacancy evaluation failed, routing to review', {
      jobId: id,
      error: message,
    });

    await prepareEvaluationStatus(id, job.status);

    const evaluation = await saveAndApply({
      jobId: id,
      provider: PROVIDER_NAME,
      model: config.model,
      promptVersion: PROMPT_VERSION,
      category: 'REVIEW',
      roleRelevant,
      hardExclusion: false,
      score: 0,
      confidence: 0,
      reasons: [message],
      matchedRequirements: [],
      missingRequirements: [],
      concerns: ['Ошибка AI — требуется повторная проверка'],
      hardExclusions: [],
      rawResponse: null,
      durationMs: Date.now() - startedAt,
    });
    return { evaluation, usage: null };
  }

  const finalized = finalizeDecision({
    decision,
    thresholds,
    exclusions: [],
  });

  await prepareEvaluationStatus(id, job.status);

  const reasons = [...new Set([...decision.reasons, ...finalized.reasons])];

  const evaluation = await saveAndApply({
    jobId: id,
    provider: PROVIDER_NAME,
    model: config.model,
    promptVersion: PROMPT_VERSION,
    category: finalized.category,
    roleRelevant,
    hardExclusion: false,
    rejectionKind: 'AI',
    score: decision.score,
    confidence: decision.confidence,
    reasons,
    matchedRequirements: decision.matchedRequirements,
    missingRequirements: decision.missingMandatoryRequirements,
    concerns: decision.concerns,
    hardExclusions: [],
    rawResponse,
    durationMs: Date.now() - startedAt,
  });

  return { evaluation, usage };
}

export async function evaluateJob(
  id: string,
  locale: EvaluationLocale = 'uk',
): Promise<Evaluation> {
  return (await evaluateJobInternal(id, locale)).evaluation;
}

const PENDING_EVALUATION_STATUSES = ['DISCOVERED', 'EXTRACTED', 'EVALUATION_PENDING'];
const RETRYABLE_EVALUATION_STATUSES = [
  ...PENDING_EVALUATION_STATUSES,
  'MATCH',
  'REVIEW',
  'REJECTED',
];

async function evaluateWithRetryReset(
  id: string,
  locale: EvaluationLocale,
): Promise<EvaluationOutcome> {
  const db = getDatabase().db;
  const job = await getJob(db, id);
  if (!job) throw new HandlerError('NOT_FOUND', 'Вакансия не найдена');

  if (PENDING_EVALUATION_STATUSES.includes(job.status)) {
    return evaluateJobInternal(id, locale);
  }

  const previous = {
    status: job.status,
    rejectionReason: job.rejectionReason,
    rejectionKind: job.rejectionKind,
  };
  await resetJobForEvaluation(db, id);
  try {
    return await evaluateJobInternal(id, locale);
  } catch (error) {
    // Если повторная оценка не началась (ошибка ключа/лимита/сети), не
    // оставляем вакансию «зависшей» в EXTRACTED — возвращаем прежнее состояние.
    await restoreJobEvaluationState(db, id, previous);
    throw error;
  }
}

export async function retryEvaluation(
  id: string,
  locale: EvaluationLocale = 'uk',
): Promise<Evaluation> {
  const job = await getJob(getDatabase().db, id);
  if (!job) {
    throw new HandlerError('NOT_FOUND', 'Вакансия не найдена');
  }
  if (!RETRYABLE_EVALUATION_STATUSES.includes(job.status)) {
    throw new HandlerError(
      'UNAVAILABLE',
      'Повторная оценка недоступна для вакансии в этом статусе',
    );
  }

  return (await evaluateWithRetryReset(id, locale)).evaluation;
}

/**
 * Восстанавливает статус вакансий, которые после прерванной повторной
 * оценки остались в EXTRACTED/EVALUATION_PENDING, хотя оценка уже есть.
 */
export async function recoverStaleEvaluationStates(): Promise<number> {
  const db = getDatabase().db;
  let restored = 0;

  for (const status of ['EXTRACTED', 'EVALUATION_PENDING'] as const) {
    for (const job of await listJobsByStatus(db, status)) {
      const evaluation = await getLatestEvaluation(db, job.id);
      if (!evaluation || evaluation.provider !== PROVIDER_NAME) continue;
      const nextStatus: JobStatus = evaluation.category === 'MATCH' ? 'MATCH' : 'REVIEW';
      await overrideJobStatus(db, job.id, nextStatus);
      restored += 1;
    }
  }

  if (restored > 0) {
    logger.info('stale evaluation states recovered', { count: restored });
  }
  return restored;
}

function idleRunStatus(): EvaluationRunStatus {
  return {
    running: false,
    total: 0,
    processed: 0,
    matched: 0,
    review: 0,
    rejected: 0,
    failed: 0,
    promptTokens: 0,
    completionTokens: 0,
    totalTokens: 0,
    currentJobId: null,
    currentJobTitle: null,
    currentJobSourceName: null,
    currentJobAdapterKey: null,
    startedAt: null,
    finishedAt: null,
    lastError: null,
    pendingAll: 0,
    pendingSimple: 0,
    pendingComplex: 0,
    evaluatedAll: 0,
    evaluatedSimple: 0,
    evaluatedComplex: 0,
  };
}

let evaluationStatus: EvaluationRunStatus = idleRunStatus();
let evaluationController: AbortController | null = null;

const EVALUATION_PENDING_STATUSES = ['DISCOVERED', 'EXTRACTED', 'EVALUATION_PENDING'];
const EVALUATION_REPEATABLE_STATUSES = ['MATCH', 'REVIEW'];

function formClassificationForScope(scope: VacancyFormScope): 'SIMPLE' | 'COMPLEX' | undefined {
  if (scope === 'simple') return 'SIMPLE';
  if (scope === 'complex') return 'COMPLEX';
  return undefined;
}

export async function getEvaluationRunStatus(): Promise<EvaluationRunStatus> {
  const db = getDatabase().db;
  const [
    pendingAll,
    pendingSimple,
    pendingComplex,
    evaluatedAll,
    evaluatedSimple,
    evaluatedComplex,
  ] = await Promise.all([
    countJobsForEvaluation(db, EVALUATION_PENDING_STATUSES),
    countJobsForEvaluation(db, EVALUATION_PENDING_STATUSES, 'SIMPLE'),
    countJobsForEvaluation(db, EVALUATION_PENDING_STATUSES, 'COMPLEX'),
    countJobsForEvaluation(db, EVALUATION_REPEATABLE_STATUSES),
    countJobsForEvaluation(db, EVALUATION_REPEATABLE_STATUSES, 'SIMPLE'),
    countJobsForEvaluation(db, EVALUATION_REPEATABLE_STATUSES, 'COMPLEX'),
  ]);
  return {
    ...evaluationStatus,
    pendingAll,
    pendingSimple,
    pendingComplex,
    evaluatedAll,
    evaluatedSimple,
    evaluatedComplex,
  };
}

/** Сбрасывает панель оценки. force=true останавливает активную оценку. */
export function resetEvaluationStatus(force = false): void {
  if (evaluationStatus.running && !force) return;
  if (force) evaluationController?.abort();
  evaluationController = null;
  evaluationStatus = idleRunStatus();
}

export async function startEvaluationRun(
  limit?: number,
  scope: VacancyFormScope = 'all',
  repeat = false,
  locale: EvaluationLocale = 'uk',
): Promise<EvaluationRunStatus> {
  if (evaluationStatus.running) {
    throw new HandlerError('UNAVAILABLE', 'Оценка уже выполняется');
  }

  resetAvailabilityStatus();

  const db = getDatabase().db;
  let pending: Awaited<ReturnType<typeof listJobsForEvaluation>>;

  if (repeat) {
    // Повторная оценка: берём уже оценённые активные вакансии, возвращаем
    // их в очередь и прогоняем AI заново.
    pending = await listJobsForEvaluation(
      db,
      EVALUATION_REPEATABLE_STATUSES,
      Math.min(limit ?? 500, 500),
      formClassificationForScope(scope),
    );
    if (pending.length === 0) {
      throw new HandlerError('NOT_FOUND', 'Нет вакансий для повторной оценки');
    }
  } else {
    const retried = await resetAiFailureReviews(db);
    if (retried > 0) {
      logger.info('ai failure reviews returned to queue', { count: retried });
    }

    pending = await listJobsForEvaluation(
      db,
      EVALUATION_PENDING_STATUSES,
      Math.min(limit ?? 500, 500),
      formClassificationForScope(scope),
    );

    if (pending.length === 0) {
      throw new HandlerError('NOT_FOUND', 'Нет вакансий для оценки');
    }
  }

  const runtimeConfig = await getAiRuntimeConfig();
  const requestDelayMs = isOpenRouterFreeModel(runtimeConfig.baseUrl, runtimeConfig.model)
    ? FREE_REQUEST_DELAY_MS
    : 300;

  evaluationController = new AbortController();
  evaluationStatus = {
    ...idleRunStatus(),
    running: true,
    total: pending.length,
    startedAt: new Date().toISOString(),
  };

  const jobs = pending.map((job) => ({
    id: job.id,
    title: job.title,
    sourceName: job.sourceName,
    adapterKey: job.adapterKey,
  }));
  void runEvaluationQueue(jobs, evaluationController.signal, requestDelayMs, locale, repeat);

  return getEvaluationRunStatus();
}

async function runEvaluationQueue(
  jobs: Array<{
    id: string;
    title: string;
    sourceName: string | null;
    adapterKey: string | null;
  }>,
  signal: AbortSignal,
  requestDelayMs: number,
  locale: EvaluationLocale,
  repeat: boolean,
): Promise<void> {
  for (const job of jobs) {
    if (signal.aborted) break;

    evaluationStatus.currentJobId = job.id;
    evaluationStatus.currentJobTitle = job.title;
    evaluationStatus.currentJobSourceName = job.sourceName;
    evaluationStatus.currentJobAdapterKey = job.adapterKey;
    evaluationStatus.processed += 1;

    try {
      const outcome = repeat
        ? await evaluateWithRetryReset(job.id, locale)
        : await evaluateJobInternal(job.id, locale);
      if (outcome.usage) {
        evaluationStatus.promptTokens += outcome.usage.promptTokens;
        evaluationStatus.completionTokens += outcome.usage.completionTokens;
        evaluationStatus.totalTokens += outcome.usage.totalTokens;
      }
      if (outcome.evaluation.category === 'MATCH') {
        evaluationStatus.matched += 1;
      } else if (outcome.evaluation.category === 'REVIEW') {
        evaluationStatus.review += 1;
      } else {
        evaluationStatus.rejected += 1;
      }
    } catch (error) {
      evaluationStatus.failed += 1;
      evaluationStatus.lastError = error instanceof Error ? error.message : String(error);

      if (error instanceof HandlerError) {
        break;
      }
    }

    await new Promise((resolve) => setTimeout(resolve, requestDelayMs));
  }

  evaluationController = null;
  evaluationStatus.running = false;
  evaluationStatus.currentJobId = null;
  evaluationStatus.currentJobTitle = null;
  evaluationStatus.currentJobSourceName = null;
  evaluationStatus.currentJobAdapterKey = null;
  evaluationStatus.finishedAt = new Date().toISOString();
}

export async function stopEvaluationRun(): Promise<EvaluationRunStatus> {
  evaluationController?.abort();
  return getEvaluationRunStatus();
}

export async function getEvaluationForJob(jobId: string): Promise<Evaluation | null> {
  const row = await getLatestEvaluation(getDatabase().db, jobId);
  return row ? toEvaluationDto(row) : null;
}

/**
 * Старые вакансии, которые попали в REJECTED только из-за вердикта AI,
 * возвращаются в активный список (вердикт остаётся в истории оценки и
 * показывается бейджем «AI: …»). Жёсткие исключения, фильтр стека,
 * недоступность и ручные решения не трогаем.
 */
export async function normalizeAiRejectedJobs(): Promise<number> {
  const db = getDatabase().db;
  const rejected = await listJobsByStatus(db, 'REJECTED');
  let restored = 0;

  for (const job of rejected) {
    if (job.rejectionKind !== 'AI') continue;
    const evaluation = await getLatestEvaluation(db, job.id);
    if (evaluation && parseJsonArray(evaluation.hardExclusionsJson).length > 0) continue;

    const nextStatus = evaluation?.category === 'MATCH' ? 'MATCH' : 'REVIEW';
    await overrideJobStatus(db, job.id, nextStatus);
    restored += 1;
  }

  if (restored > 0) {
    logger.info('ai-rejected jobs restored to active list', { count: restored });
  }
  return restored;
}

/**
 * Приводит статус уже сохранённых DISCOVERED-вакансий в соответствие с фактами:
 * жёсткие исключения (например, военная тематика) и недоступная форма отклика
 * дают REJECTED без ожидания оценки AI.
 */
/** Применяет настраиваемый фильтр стека к активным вакансиям. */
export async function normalizeUnsupportedStackJobs(): Promise<number> {
  const db = getDatabase().db;
  const settings = await getEvaluationSettings();
  let rejected = 0;

  for (const status of ['DISCOVERED', 'MATCH', 'REVIEW'] as const) {
    const rows = await listJobsByStatus(db, status);
    for (const job of rows) {
      const reason = evaluateStackFilter(
        job.title,
        job.description ?? '',
        settings.stackFilter,
      ).reason;
      if (!reason) continue;
      await overrideJobStatus(db, job.id, 'REJECTED', reason, 'STACK');
      rejected += 1;
    }
  }

  if (rejected > 0) {
    logger.info('unsupported-stack jobs rejected', { count: rejected });
  }
  return rejected;
}

const SALARY_REASON_PATTERN = /(зарплат|зарплатн|очікуван|ожидан|salary)/i;
const ELIGIBILITY_PREFIX = /^Профиль не соответствует требованиям сайта:\s*/i;

/**
 * Убирает зарплатные ожидания из старых причин отклонения. Зарплата — не блокер:
 * её можно изменить для конкретной вакансии. Если после удаления не осталось
 * других причин, вакансия возвращается в проверку.
 */
export async function cleanSalaryRejectionReasons(): Promise<number> {
  const db = getDatabase().db;
  const rejectedJobs = await listJobsByStatus(db, 'REJECTED');
  let cleaned = 0;

  for (const job of rejectedJobs) {
    // Чистим только отказы сайта по зарплате (UNAVAILABLE). Жёсткие исключения,
    // стек, ручные и AI-отклонения не трогаем, даже если в тексте причины
    // встречается слово «зарплата» (например, пользовательский термин
    // «немає стабільної зарплати» или подпись правила).
    if (job.rejectionKind && job.rejectionKind !== 'UNAVAILABLE') continue;
    const reason = job.rejectionReason?.trim();
    if (!reason || !SALARY_REASON_PATTERN.test(reason)) continue;

    const segments = reason
      .split(/;\s*/)
      .map((segment) => segment.trim())
      .filter((segment) => segment.length > 0);
    const kept = segments.filter((segment) => !SALARY_REASON_PATTERN.test(segment));

    if (kept.length === 0) {
      // Отклонение было только из-за зарплаты — возвращаем в работу.
      const status = isRoleRelevant(job.title, job.description ?? '') ? 'REVIEW' : 'DISCOVERED';
      await restoreJobForRecheck(db, job.id, status);
      cleaned += 1;
      continue;
    }

    const rebuilt = kept.join('; ');
    const nextReason = ELIGIBILITY_PREFIX.test(reason)
      ? `Профиль не соответствует требованиям сайта: ${rebuilt}`
      : rebuilt;

    if (nextReason !== reason) {
      await setJobRejectionReason(db, job.id, nextReason);
      cleaned += 1;
    }
  }

  if (cleaned > 0) {
    logger.info('salary expectations removed from rejection reasons', { count: cleaned });
  }
  return cleaned;
}

export async function backfillRejectionKinds(): Promise<number> {
  const db = getDatabase().db;
  const rejectedJobs = await listJobsByStatus(db, 'REJECTED');
  let updated = 0;

  for (const job of rejectedJobs) {
    if (job.rejectionKind) continue;
    const reason = job.rejectionReason ?? '';
    const kind: RejectionKind = /^Отклонено пользователем/i.test(reason)
      ? 'USER'
      : /Жёсткое исключение/i.test(reason)
        ? 'HARD'
        : /^Не подходит стек/i.test(reason)
          ? 'STACK'
          : /^(Профиль не соответствует требованиям сайта|Отклик недоступен|Форма отклика)/i.test(
                reason,
              )
            ? 'UNAVAILABLE'
            : 'AI';
    await setJobRejectionKind(db, job.id, kind);
    updated += 1;
  }

  if (updated > 0) {
    logger.info('rejection kinds backfilled', { count: updated });
  }
  return updated;
}

export async function backfillRejectionReasons(): Promise<number> {
  const db = getDatabase().db;
  const profile = await getProfile();
  const rejectedJobs = await listJobsByStatus(db, 'REJECTED');
  let updated = 0;

  for (const job of rejectedJobs) {
    if (job.rejectionReason && job.rejectionReason.trim()) continue;

    const text = [job.title, job.company ?? '', job.description ?? ''].join('\n');
    const hard = findExclusionMatches(text, profile.exclusions).find((match) => match.hard);
    const reason = hard
      ? `Жёсткое исключение «${hard.label}»${
          hard.matchedTerms.length > 0 ? `: ${hard.matchedTerms.join(', ')}` : ''
        }`
      : job.applicationAvailable === false
        ? 'Отклик недоступен: Djinni не показывает форму/кнопку отклика (возможно, не подходит регион, язык или зарплата).'
        : null;

    if (!reason) continue;
    await setJobRejectionReason(db, job.id, reason);
    updated += 1;
  }

  if (updated > 0) {
    logger.info('rejection reasons backfilled', { count: updated });
  }
  return updated;
}

export async function normalizeDiscoveredJobs(): Promise<number> {
  const db = getDatabase().db;
  const profile = await getProfile();
  const discovered = await listJobsByStatus(db, 'DISCOVERED');
  let rejected = 0;

  for (const job of discovered) {
    const text = [job.title, job.company ?? '', job.description ?? ''].join('\n');
    const hard = findExclusionMatches(text, profile.exclusions).find((match) => match.hard);
    const unavailable = job.applicationAvailable === false;
    if (!hard && !unavailable) continue;

    const reason = hard
      ? `Жёсткое исключение «${hard.label}»${
          hard.matchedTerms.length > 0 ? `: ${hard.matchedTerms.join(', ')}` : ''
        }`
      : 'Отклик недоступен: нет формы/кнопки или не выполнены требования сайта (страна, язык, зарплата).';

    await overrideJobStatus(db, job.id, 'REJECTED', reason, hard ? 'HARD' : 'UNAVAILABLE');
    rejected += 1;
  }

  if (rejected > 0) {
    logger.info('discovered jobs normalized to rejected', { count: rejected });
  }
  return rejected;
}
