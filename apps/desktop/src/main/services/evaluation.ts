import {
  findExclusionMatches,
  type CandidateProfile,
  type ExclusionMatch,
} from '@ai-job-hunter/domain';
import {
  AIError,
  OpenAICompatibleProvider,
  PROMPT_VERSION,
  finalizeDecision,
  toEvaluationProfile,
  type VacancyDecision,
} from '@ai-job-hunter/ai';
import {
  getJob,
  getLatestEvaluation,
  listJobsForEvaluation,
  saveJobEvaluation,
  setJobStatus,
  type JobEvaluationRecord,
} from '@ai-job-hunter/database';
import type { Evaluation, EvaluationBatchResult } from '@shared/contracts';
import { HandlerError } from '../errors';
import { logger } from '../logger';
import { getDatabase } from './database';
import { getProfile } from './profile';
import { getAiRuntimeConfig, getEvaluationSettings } from './settings';

const provider = new OpenAICompatibleProvider();
const PROVIDER_NAME = 'openai-compatible';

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

const STATUS_BY_CATEGORY = {
  MATCH: 'MATCH',
  REVIEW: 'REVIEW',
  REJECT: 'REJECTED',
} as const;

async function saveAndApply(input: {
  jobId: string;
  provider: string;
  model: string;
  promptVersion: string;
  category: Evaluation['category'];
  score: number;
  confidence: number;
  reasons: string[];
  matchedRequirements: string[];
  missingRequirements: string[];
  concerns: string[];
  hardExclusions: string[];
  rawResponse: string | null;
}): Promise<Evaluation> {
  const db = getDatabase().db;
  const row = await saveJobEvaluation(db, input);
  await setJobStatus(db, input.jobId, STATUS_BY_CATEGORY[input.category]);
  return toEvaluationDto(row);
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

async function evaluateJobInternal(id: string): Promise<Evaluation> {
  const db = getDatabase().db;
  const job = await getJob(db, id);
  if (!job) {
    throw new HandlerError('NOT_FOUND', 'Вакансия не найдена');
  }
  if (!['DISCOVERED', 'EXTRACTED', 'EVALUATION_PENDING'].includes(job.status)) {
    throw new HandlerError('UNAVAILABLE', 'Вакансия уже оценена');
  }

  const profile: CandidateProfile = await getProfile();
  const thresholds = await getEvaluationSettings();

  const text = [job.title, job.company ?? '', job.description ?? ''].join('\n');
  const exclusions = findExclusionMatches(text, profile.exclusions).filter((match) => match.hard);

  if (exclusions.length > 0) {
    await prepareEvaluationStatus(id, job.status);
    const payload = exclusionPayload(exclusions);
    logger.info('vacancy rejected by hard exclusion', { jobId: id });
    return saveAndApply({
      jobId: id,
      provider: 'local-exclusion',
      model: 'hard-exclusions',
      promptVersion: 'exclusions-v1',
      category: 'REJECT',
      score: 0,
      confidence: 1,
      reasons: payload.reasons,
      matchedRequirements: [],
      missingRequirements: [],
      concerns: [],
      hardExclusions: payload.hardExclusions,
      rawResponse: null,
    });
  }

  // Без ключа не меняем статус вакансии: пользователь настроит AI и повторит.
  const config = await getAiRuntimeConfig();

  await prepareEvaluationStatus(id, job.status);

  let decision: VacancyDecision;
  let rawResponse: string | null;

  try {
    const result = await provider.classifyVacancy(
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
      },
      config,
    );
    decision = result.decision;
    rawResponse = result.rawResponse;
  } catch (error) {
    if (error instanceof AIError && error.code === 'AUTH') {
      throw new HandlerError('UNAVAILABLE', error.message);
    }

    const message = error instanceof Error ? error.message : 'Ошибка AI-провайдера';
    logger.warn('vacancy evaluation failed, routing to review', {
      jobId: id,
      error: message,
    });

    return saveAndApply({
      jobId: id,
      provider: PROVIDER_NAME,
      model: config.model,
      promptVersion: PROMPT_VERSION,
      category: 'REVIEW',
      score: 0,
      confidence: 0,
      reasons: [message],
      matchedRequirements: [],
      missingRequirements: [],
      concerns: ['Ошибка AI — требуется повторная проверка'],
      hardExclusions: [],
      rawResponse: null,
    });
  }

  const finalized = finalizeDecision({
    decision,
    thresholds,
    exclusions: [],
  });

  const reasons = [...new Set([...decision.reasons, ...finalized.reasons])];

  return saveAndApply({
    jobId: id,
    provider: PROVIDER_NAME,
    model: config.model,
    promptVersion: PROMPT_VERSION,
    category: finalized.category,
    score: decision.score,
    confidence: decision.confidence,
    reasons,
    matchedRequirements: decision.matchedRequirements,
    missingRequirements: decision.missingMandatoryRequirements,
    concerns: decision.concerns,
    hardExclusions: [],
    rawResponse,
  });
}

export async function evaluateJob(id: string): Promise<Evaluation> {
  return evaluateJobInternal(id);
}

export async function evaluatePending(limit: number): Promise<EvaluationBatchResult> {
  const pending = await listJobsForEvaluation(getDatabase().db, ['DISCOVERED', 'EXTRACTED'], limit);

  let evaluated = 0;
  let failed = 0;
  let lastError: string | null = null;

  for (const job of pending) {
    try {
      await evaluateJobInternal(job.id);
      evaluated += 1;
    } catch (error) {
      failed += 1;
      lastError = error instanceof Error ? error.message : String(error);

      // Ошибка конфигурации (нет ключа) — нет смысла идти по остальным вакансиям.
      if (error instanceof HandlerError && error.code !== 'NOT_FOUND') {
        break;
      }
    }
  }

  return { evaluated, failed, lastError };
}

export async function getEvaluationForJob(jobId: string): Promise<Evaluation | null> {
  const row = await getLatestEvaluation(getDatabase().db, jobId);
  return row ? toEvaluationDto(row) : null;
}
