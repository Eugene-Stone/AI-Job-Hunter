import {
  evaluateApplicationReadiness,
  isRoleRelevant,
  type FormClassification,
  type JobStatus,
} from '@ai-job-hunter/domain';
import { getJob, getLatestEvaluation, getReviewItemByJob } from '@ai-job-hunter/database';
import { DJINNI_FORM_ANALYSIS_VERSION } from '@ai-job-hunter/source-adapters';
import type { ApplicationReadiness } from '@shared/contracts';
import { HandlerError } from '../errors';
import { logger } from '../logger';
import { getDatabase } from './database';
import { getCoverLetter, getCvStatus } from './documents';
import { analyzeApplication } from './reviews';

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
): { classification: FormClassification; supportsCv: boolean; version: number } | null {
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
      version: typeof record['analysisVersion'] === 'number' ? record['analysisVersion'] : 1,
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

  const analyzable = ['MATCH', 'REVIEW', 'REJECTED'].includes(job.status);
  let review = await getReviewItemByJob(db, jobId);
  let form =
    parseForm(job.formAnalysisJson ?? '') ??
    (review ? parseForm(review.detectedQuestionsJson) : null);

  // Если доступность или форма ещё не проверялись, проверяем прямо сейчас:
  // так чек-лист сразу учитывает ограничения Djinni (регион, язык, зарплата)
  // и существующий диалог с рекрутером (значит, отклик уже отправляли).
  if (
    analyzable &&
    (job.applicationAvailable === null ||
      form === null ||
      form.version < DJINNI_FORM_ANALYSIS_VERSION)
  ) {
    try {
      await analyzeApplication(jobId);
      job = (await getJob(db, jobId)) ?? job;
      review = await getReviewItemByJob(db, jobId);
      form =
        parseForm(job.formAnalysisJson ?? '') ??
        (review ? parseForm(review.detectedQuestionsJson) : null);
    } catch (error) {
      logger.warn('readiness form check failed', {
        jobId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  const evaluation = await getLatestEvaluation(db, jobId);
  const coverLetter = await getCoverLetter();
  const cv = await getCvStatus();

  return evaluateApplicationReadiness({
    jobStatus: job.status as JobStatus,
    roleRelevant: isRoleRelevant(job.title, job.description ?? ''),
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
  });
}
