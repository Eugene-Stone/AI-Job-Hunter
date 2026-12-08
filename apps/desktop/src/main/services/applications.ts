import {
  evaluateApplicationReadiness,
  type FormClassification,
  type JobStatus,
} from '@ai-job-hunter/domain';
import { getJob, getLatestEvaluation, getReviewItemByJob } from '@ai-job-hunter/database';
import type { ApplicationReadiness } from '@shared/contracts';
import { HandlerError } from '../errors';
import { logger } from '../logger';
import { getDatabase } from './database';
import { getCoverLetter, getCvStatus } from './documents';
import { analyzeApplication } from './reviews';
import { getEvaluationSettings } from './settings';

function parseArray(value: string | null): unknown[] {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function parseForm(
  value: string,
): { classification: FormClassification; supportsCv: boolean } | null {
  try {
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== 'object') return null;
    const record = parsed as Record<string, unknown>;
    const classification = record['classification'];
    if (
      classification !== 'SIMPLE' &&
      classification !== 'COMPLEX' &&
      classification !== 'UNSUPPORTED'
    ) {
      return null;
    }
    return {
      classification,
      supportsCv: record['supportsCvUpload'] === true,
    };
  } catch {
    return null;
  }
}

/**
 * Проверка готовности отклика. Ничего не отправляет.
 *
 * Пока фактическая отправка не реализована, adapterSupportsSubmit и autoApplyEnabled
 * всегда false — это честно показывает, что финальный шаг ещё не включён.
 */
export async function checkApplicationReadiness(jobId: string): Promise<ApplicationReadiness> {
  const db = getDatabase().db;
  let job = await getJob(db, jobId);
  if (!job) throw new HandlerError('NOT_FOUND', 'Вакансия не найдена');

  // Если доступность ещё не проверялась, проверяем форму в браузере прямо сейчас:
  // так чек-лист сразу учитывает ограничения Djinni (регион, язык, зарплата).
  if (job.applicationAvailable === null && ['MATCH', 'REVIEW'].includes(job.status)) {
    try {
      await analyzeApplication(jobId);
      job = (await getJob(db, jobId)) ?? job;
    } catch (error) {
      logger.warn('readiness form check failed', {
        jobId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  const evaluation = await getLatestEvaluation(db, jobId);
  const review = await getReviewItemByJob(db, jobId);
  const form = review ? parseForm(review.detectedQuestionsJson) : null;
  const coverLetter = await getCoverLetter();
  const cv = await getCvStatus();
  const thresholds = await getEvaluationSettings();

  return evaluateApplicationReadiness({
    jobStatus: job.status as JobStatus,
    evaluationCategory: evaluation ? (evaluation.category as 'MATCH' | 'REVIEW' | 'REJECT') : null,
    score: evaluation?.score ?? 0,
    confidence: evaluation?.confidence ?? 0,
    missingMandatoryRequirements: evaluation
      ? parseArray(evaluation.missingRequirementsJson).length
      : 1,
    hardExclusions: evaluation ? parseArray(evaluation.hardExclusionsJson).length : 0,
    siteEligible: job.applicationAvailable,
    formClassification: form?.classification ?? null,
    hasCoverLetter: coverLetter.text.trim().length > 0,
    hasCv: cv.available,
    cvSupportedByForm: form?.supportsCv ?? false,
    allowCoverLetterOnly: false,
    adapterSupportsSubmit: false,
    autoApplyEnabled: false,
    alreadyApplied: job.status === 'APPLIED' || job.status === 'APPLIED_MANUALLY',
    limitsReached: false,
    thresholds: {
      minMatchScore: thresholds.minMatchScore,
      minConfidence: thresholds.minConfidence,
    },
  });
}
