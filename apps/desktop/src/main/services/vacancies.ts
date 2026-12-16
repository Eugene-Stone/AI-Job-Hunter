import { shell } from 'electron';
import {
  buildRejectionReason,
  findExclusionMatches,
  type CandidateProfile,
} from '@ai-vacancy-hunter/domain';
import {
  clearJobHistory,
  getJob,
  getReviewItemByJob,
  markJobAppliedExternally,
  listJobs,
  listSources,
  listLatestEvaluations,
  listReviewItemsForJobs,
  setJobRejectionReason,
  setJobStatus,
  type JobEvaluationRecord,
  type ReviewItemRecord,
} from '@ai-vacancy-hunter/database';
import type {
  DetectedAnalysis,
  JobDetail,
  VacancyListInput,
  VacancyListResult,
} from '@shared/contracts';
import { HandlerError } from '../errors';
import { logger } from '../logger';
import { resetAvailabilityStatus } from './availability';
import { getEvaluationForJob, resetEvaluationStatus } from './evaluation';
import { getDatabase } from './database';
import { getSavedGeneratedCoverLetter } from './cover-letter';
import { getProfile } from './profile';

function iso(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null;
}

function parseStringArray(value: string | null): string[] {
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

function hardExclusionsFor(
  title: string,
  company: string | null,
  profile: CandidateProfile,
): Array<{ label: string; terms: string[] }> {
  return findExclusionMatches(`${title}\n${company ?? ''}`, profile.exclusions)
    .filter((match) => match.hard)
    .map((match) => ({ label: match.label, terms: match.matchedTerms }));
}

function reasonFromRecord(
  row: {
    title: string;
    company: string | null;
    applicationAvailable: boolean | null;
    rejectionReason: string | null;
    status: string;
  },
  evaluation: JobEvaluationRecord | undefined,
  review: ReviewItemRecord | undefined,
  profile: CandidateProfile,
): string | null {
  if (row.status !== 'REJECTED') return null;
  if (row.rejectionReason?.trim()) return row.rejectionReason.trim();
  return buildRejectionReason({
    hardExclusions: hardExclusionsFor(row.title, row.company, profile),
    reviewReason: review?.reasonText ?? null,
    evaluationCategory: (evaluation?.category as 'MATCH' | 'REVIEW' | 'REJECT' | undefined) ?? null,
    evaluationReasons: parseStringArray(evaluation?.reasonsJson ?? null),
    evaluationHardExclusions: parseStringArray(evaluation?.hardExclusionsJson ?? null),
    applicationAvailable: row.applicationAvailable,
  });
}

function parseFormAnalysis(value: string | null): DetectedAnalysis | null {
  if (!value) return null;
  try {
    const parsed: unknown = JSON.parse(value);
    if (
      parsed &&
      typeof parsed === 'object' &&
      !Array.isArray(parsed) &&
      'classification' in parsed
    ) {
      return parsed as DetectedAnalysis;
    }
  } catch {
    // Повреждённый JSON не должен ломать карточку.
  }
  return null;
}

function parseRequirements(value: string | null): string[] {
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

export async function listVacancies(input: VacancyListInput): Promise<VacancyListResult> {
  const hiddenStatuses =
    input.hiddenGroup === 'applied'
      ? ['APPLIED', 'APPLIED_MANUALLY']
      : input.hiddenGroup === 'complex'
        ? ['DISCOVERED', 'MATCH', 'REVIEW']
        : input.hiddenGroup
          ? ['REJECTED']
          : undefined;

  let sourceIds: string[] | undefined;
  if (input.adapterKey) {
    const rows = await listSources(getDatabase().db);
    sourceIds = rows.filter((row) => row.adapterKey === input.adapterKey).map((row) => row.id);
    if (sourceIds.length === 0) {
      return { items: [], total: 0, totalAll: 0, available: 0, unchecked: 0 };
    }
  }

  const { items, total, totalAll, available, unchecked } = await listJobs(getDatabase().db, {
    limit: input.limit,
    offset: input.offset,
    ...(input.search ? { search: input.search } : {}),
    ...(input.sourceId ? { sourceId: input.sourceId } : {}),
    ...(sourceIds ? { sourceIds } : {}),
    ...(hiddenStatuses
      ? { statuses: hiddenStatuses }
      : input.status
        ? { statuses: [input.status] }
        : {}),
    ...(input.hiddenGroup === 'unavailable' ? { rejectionKind: 'UNAVAILABLE' as const } : {}),
    ...(input.hiddenGroup === 'rejected' ? { excludeRejectionKind: 'UNAVAILABLE' as const } : {}),
    ...(input.hiddenGroup === 'applied' ? { sort: 'applied' as const } : {}),
    ...(input.hiddenGroup === 'complex'
      ? { formClassification: 'COMPLEX' as const }
      : !input.hiddenGroup
        ? { excludeFormClassification: 'COMPLEX' as const }
        : {}),
  });

  const rejectedIds = items.filter((row) => row.status === 'REJECTED').map((row) => row.id);
  const evaluatedIds = items
    .filter((row) => ['MATCH', 'REVIEW', 'REJECTED'].includes(row.status))
    .map((row) => row.id);
  const [evaluations, reviews, profile] = await Promise.all([
    evaluatedIds.length > 0
      ? listLatestEvaluations(getDatabase().db, evaluatedIds)
      : Promise.resolve(new Map()),
    rejectedIds.length > 0
      ? listReviewItemsForJobs(getDatabase().db, rejectedIds)
      : Promise.resolve(new Map()),
    rejectedIds.length > 0 ? getProfile() : Promise.resolve(null),
  ]);

  return {
    total,
    totalAll,
    available,
    unchecked,
    items: items.map((row) => ({
      id: row.id,
      sourceId: row.sourceId,
      sourceName: row.sourceName,
      title: row.title,
      company: row.company,
      location: row.location,
      workFormat: row.workFormat,
      employmentType: row.employmentType,
      salaryMin: row.salaryMin,
      salaryMax: row.salaryMax,
      salaryCurrency: row.salaryCurrency,
      salaryPeriod: row.salaryPeriod,
      status: row.status,
      applicationAvailable: row.applicationAvailable,
      canonicalUrl: row.canonicalUrl,
      externalId: row.externalId,
      discoveredAt: row.discoveredAt.toISOString(),
      rejectionReason: profile
        ? reasonFromRecord(row, evaluations.get(row.id), reviews.get(row.id), profile)
        : null,
      rejectionKind:
        (row.rejectionKind as 'AI' | 'HARD' | 'STACK' | 'UNAVAILABLE' | 'USER' | null) ?? null,
      evaluationCategory: evaluations.get(row.id)?.category ?? null,
      appliedAt: iso(row.appliedAt),
      formClassification: parseFormAnalysis(row.formAnalysisJson)?.classification ?? null,
    })),
  };
}

export async function getVacancy(id: string): Promise<JobDetail> {
  const row = await getJob(getDatabase().db, id);
  if (!row) {
    throw new HandlerError('NOT_FOUND', 'Вакансия не найдена');
  }

  const evaluation = await getEvaluationForJob(row.id);
  const profile = await getProfile();
  const review = await getReviewItemByJob(getDatabase().db, row.id);
  const reason =
    row.status === 'REJECTED'
      ? (row.rejectionReason?.trim() ??
        buildRejectionReason({
          hardExclusions: hardExclusionsFor(row.title, row.company, profile),
          reviewReason: review?.reasonText ?? null,
          evaluationCategory: evaluation?.category ?? null,
          evaluationReasons: evaluation?.reasons ?? [],
          evaluationHardExclusions: evaluation?.hardExclusions ?? [],
          applicationAvailable: row.applicationAvailable,
        }))
      : null;

  return {
    id: row.id,
    sourceId: row.sourceId,
    sourceName: row.sourceName,
    title: row.title,
    company: row.company,
    location: row.location,
    workFormat: row.workFormat,
    employmentType: row.employmentType,
    salaryMin: row.salaryMin,
    salaryMax: row.salaryMax,
    salaryCurrency: row.salaryCurrency,
    salaryPeriod: row.salaryPeriod,
    status: row.status,
    applicationAvailable: row.applicationAvailable,
    canonicalUrl: row.canonicalUrl,
    externalId: row.externalId,
    discoveredAt: row.discoveredAt.toISOString(),
    description: row.description ?? '',
    publishedAt: iso(row.publishedAt),
    requirements: parseRequirements(row.requirementsJson),
    duplicateOfId: row.duplicateOfId,
    evaluation,
    formAnalysis:
      parseFormAnalysis(row.formAnalysisJson) ??
      (review ? parseFormAnalysis(review.detectedQuestionsJson) : null),
    rejectionReason: reason,
    rejectionKind:
      (row.rejectionKind as 'AI' | 'HARD' | 'STACK' | 'UNAVAILABLE' | 'USER' | null) ?? null,
    evaluationCategory: evaluation?.category ?? null,
    appliedAt: iso(row.appliedAt),
    formClassification: parseFormAnalysis(row.formAnalysisJson)?.classification ?? null,
    generatedCoverLetter: await getSavedGeneratedCoverLetter(row.id),
  };
}

/**
 * Ручная отметка «Откликнулся»: вакансия уходит в аккаунт уже откликнувшихся.
 * Используется в обеих редакциях.
 */
export async function markVacancyApplied(id: string): Promise<{ ok: boolean; message: string }> {
  const db = getDatabase().db;
  const row = await getJob(db, id);
  if (!row) throw new HandlerError('NOT_FOUND', 'Вакансия не найдена');
  if (!['DISCOVERED', 'MATCH', 'REVIEW'].includes(row.status)) {
    throw new HandlerError('UNAVAILABLE', 'Вакансию нельзя отметить как отклик в текущем статусе');
  }

  await markJobAppliedExternally(db, id);
  logger.info('vacancy marked as applied manually', { jobId: id });
  return { ok: true, message: 'Вакансия отмечена как «Откликнулся»' };
}

export async function openVacancy(id: string): Promise<{ opened: boolean; message?: string }> {
  const row = await getJob(getDatabase().db, id);
  if (!row) {
    throw new HandlerError('NOT_FOUND', 'Вакансия не найдена');
  }

  try {
    await shell.openExternal(row.canonicalUrl);
    return { opened: true };
  } catch (error) {
    return {
      opened: false,
      message: error instanceof Error ? error.message : 'Не удалось открыть ссылку',
    };
  }
}

export async function clearVacancyHistory(): Promise<{
  jobsDeleted: number;
  scanRunsDeleted: number;
}> {
  // Активные проверки/оценки не должны пережить очистку истории:
  // иначе панели со старыми счётчиками остаются на экране.
  resetEvaluationStatus(true);
  resetAvailabilityStatus(true);

  return clearJobHistory(getDatabase().db);
}

/** Пользователь вручную исключает вакансию — она уходит в «Отклонённые». */
export async function excludeVacancy(id: string): Promise<{ ok: boolean; message: string }> {
  const db = getDatabase().db;
  const job = await getJob(db, id);
  if (!job) throw new HandlerError('NOT_FOUND', 'Вакансия не найдена');
  if (!['DISCOVERED', 'EXTRACTED', 'EVALUATION_PENDING', 'MATCH', 'REVIEW'].includes(job.status)) {
    throw new HandlerError('UNAVAILABLE', 'Эту вакансию уже нельзя исключить');
  }

  if (job.status === 'EXTRACTED') {
    await setJobStatus(db, id, 'EVALUATION_PENDING');
  }
  await setJobStatus(db, id, 'REJECTED');
  await setJobRejectionReason(db, id, 'Отклонено пользователем', 'USER');
  return { ok: true, message: 'Вакансия перенесена в «Отклонённые»' };
}
