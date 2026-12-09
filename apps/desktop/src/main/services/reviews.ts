import {
  assertJobTransition,
  assertReviewTransition,
  type JobStatus,
  type ReviewStatus,
} from '@ai-job-hunter/domain';
import {
  analyzeApplicationForm,
  DJINNI_FORM_ANALYSIS_VERSION,
} from '@ai-job-hunter/source-adapters';
import {
  createReviewItemIfNeeded,
  getJob,
  getReviewItem,
  listReviewItems,
  markJobNotEligible,
  restoreJobForRecheck,
  setJobAvailability,
  setJobFormAnalysis,
  setJobStatus,
  updateReviewItem,
  type ReviewItemRow,
} from '@ai-job-hunter/database';
import type { DetectedAnalysis, ReviewItemDto, ReviewUpdateInput } from '@shared/contracts';
import { HandlerError } from '../errors';
import { getDatabase } from './database';
import { verifyJobAvailability } from './availability';
import { readApplicationAnalysisPage } from './application-inspection';
import { getCvStatus } from './documents';
import { fetchPage } from './http';

function parseDetected(value: string): DetectedAnalysis | null {
  try {
    const parsed: unknown = JSON.parse(value);
    if (
      parsed &&
      typeof parsed === 'object' &&
      'classification' in parsed &&
      'fields' in parsed &&
      Array.isArray((parsed as DetectedAnalysis).fields)
    ) {
      return {
        ...(parsed as DetectedAnalysis),
        applicationState: (parsed as DetectedAnalysis).applicationState ?? 'UNKNOWN',
        eligibilityIssues: Array.isArray((parsed as DetectedAnalysis).eligibilityIssues)
          ? (parsed as DetectedAnalysis).eligibilityIssues
          : [],
        resumeOptions: Array.isArray((parsed as DetectedAnalysis).resumeOptions)
          ? (parsed as DetectedAnalysis).resumeOptions
          : [],
        salaryHint: (parsed as DetectedAnalysis).salaryHint ?? null,
      };
    }
    return null;
  } catch {
    return null;
  }
}

function toDto(row: ReviewItemRow): ReviewItemDto {
  return {
    id: row.id,
    jobId: row.jobId,
    reasonCode: row.reasonCode,
    reasonText: row.reasonText,
    status: row.status as ReviewStatus,
    detectedAnalysis: parseDetected(row.detectedQuestionsJson),
    screenshotPath: row.screenshotPath,
    userNotes: row.userNotes,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    job: {
      id: row.jobId,
      title: row.jobTitle,
      company: row.jobCompany,
      canonicalUrl: row.jobUrl,
      status: row.jobStatus,
      sourceName: row.sourceName,
    },
  };
}

export async function getReviewQueue(): Promise<ReviewItemDto[]> {
  const db = getDatabase().db;
  let rows = await listReviewItems(db);

  // Обязательная проверка доступности для записей, где она ещё не выполнена.
  let checked = false;
  for (const row of rows) {
    if (row.applicationAvailable !== null) continue;
    await verifyJobAvailability(row.jobId);
    checked = true;
  }
  if (checked) {
    rows = await listReviewItems(db);
  }

  return rows.map(toDto);
}

/**
 * Анализирует форму отклика по HTML страницы. Не отправляет форму.
 * Для Djinni анонимная форма содержит поле мотивации, поэтому классифицируется
 * как COMPLEX и требует ручного разбора.
 */
export async function analyzeApplication(jobId: string): Promise<ReviewItemDto> {
  const db = getDatabase().db;
  const job = await getJob(db, jobId);
  if (!job) throw new HandlerError('NOT_FOUND', 'Вакансия не найдена');

  if (!['DISCOVERED', 'MATCH', 'REVIEW', 'REJECTED'].includes(job.status)) {
    throw new HandlerError(
      'UNAVAILABLE',
      'Анализ формы доступен только для активных вакансий (DISCOVERED, MATCH, REVIEW или REJECTED)',
    );
  }

  let html: string;
  let usedBrowser = false;

  try {
    // Анализ формы не должен открывать видимое окно браузера.
    const page = await readApplicationAnalysisPage(job.canonicalUrl);
    html = page.html;
    usedBrowser = true;
  } catch {
    // Браузер не установлен или не запустился — пробуем анонимный HTTP-запрос.
    try {
      const page = await fetchPage(job.canonicalUrl);
      if (page.status >= 400) {
        throw new HandlerError('UNAVAILABLE', `Сайт ответил HTTP ${page.status}`);
      }
      html = page.body;
    } catch (error) {
      if (error instanceof HandlerError) throw error;
      throw new HandlerError('UNAVAILABLE', 'Не удалось загрузить страницу вакансии');
    }
  }

  const analysis = analyzeApplicationForm(html, job.canonicalUrl);
  const reason = usedBrowser
    ? analysis.reason
    : `${analysis.reason} Анализ выполнен без авторизованной браузерной сессии.`;

  const cv = await getCvStatus();
  const ourCvName = cv.metadata?.originalName ?? null;
  const normalizeName = (value: string): string =>
    value
      .toLowerCase()
      .replace(/\.[a-z0-9]+$/i, '')
      .replace(/[^a-z0-9а-яіїєґ]+/gi, '');

  const normalizedCvName = ourCvName ? normalizeName(ourCvName) : null;
  const resumeMatch =
    normalizedCvName && analysis.resumeOptions.length > 0
      ? analysis.resumeOptions.some((option) => {
          const normalized = normalizeName(option);
          return normalized === normalizedCvName || normalized.includes(normalizedCvName);
        })
      : null;

  const salaryHint =
    analysis.salaryWarning || analysis.salaryEditable
      ? job.salaryMax !== null
        ? `Укажите зарплатные ожидания на верхней границе вакансии: ${job.salaryMax} ${job.salaryCurrency ?? ''}`.trim()
        : 'Djinni может блокировать отклик при зарплатных ожиданиях выше диапазона вакансии.'
      : analysis.salaryHint;
  const detectedAnalysis = {
    analysisVersion: DJINNI_FORM_ANALYSIS_VERSION,
    classification: analysis.classification,
    fields: analysis.fieldsDetailed,
    questions: analysis.questions,
    supportsCvUpload: analysis.supportsCvUpload,
    applicationState: analysis.applicationState,
    eligibilityIssues: analysis.eligibilityIssues,
    resumeOptions: analysis.resumeOptions,
    resumeMatch,
    ourCvName,
    salaryHint,
  };

  await setJobFormAnalysis(
    db,
    jobId,
    JSON.stringify(detectedAnalysis),
    DJINNI_FORM_ANALYSIS_VERSION,
  );

  const item = await createReviewItemIfNeeded(db, {
    jobId,
    reasonCode:
      analysis.applicationState === 'ALREADY_APPLIED'
        ? 'ALREADY_APPLIED'
        : `FORM_${analysis.classification}`,
    reasonText: reason,
    detectedAnalysis,
  });

  if (analysis.applicationState === 'ALREADY_APPLIED') {
    await setJobAvailability(db, jobId, false);
    if (item.status !== 'COMPLETED_MANUALLY') {
      assertReviewTransition(item.status, 'COMPLETED_MANUALLY');
      await updateReviewItem(db, item.id, { status: 'COMPLETED_MANUALLY' });
    }

    const current = await getJob(db, jobId);
    if (current && current.status !== 'APPLIED_MANUALLY' && current.status !== 'APPLIED') {
      if (current.status === 'MATCH') {
        await setJobStatus(db, jobId, 'REVIEW');
      }
      const after = await getJob(db, jobId);
      if (after?.status === 'REVIEW') {
        await setJobStatus(db, jobId, 'APPLIED_MANUALLY');
      }
    }
  } else if (
    analysis.applicationState === 'NOT_ELIGIBLE' ||
    analysis.applicationState === 'EXTERNAL_REDIRECT'
  ) {
    await setJobAvailability(db, jobId, false);
    await markJobNotEligible(db, jobId, analysis.reason);

    if (item.status !== 'USER_REJECTED') {
      assertReviewTransition(item.status, 'USER_REJECTED');
      await updateReviewItem(db, item.id, { status: 'USER_REJECTED' });
    }
  } else {
    if (analysis.classification === 'UNSUPPORTED') {
      if (usedBrowser) await setJobAvailability(db, jobId, false);
    } else {
      const current = await getJob(db, jobId);
      // Если форма нашлась при повторной проверке, снимаем прежнее
      // автоматическое отклонение «форма не найдена» и возвращаем вакансию
      // в ручной разбор. Пользовательские и AI-отклонения не трогаем.
      if (current?.status === 'REJECTED' && current.rejectionKind === 'UNAVAILABLE') {
        await restoreJobForRecheck(db, jobId, 'REVIEW');
      }
      await setJobAvailability(db, jobId, true);

      const after = await getJob(db, jobId);
      if (after?.status === 'MATCH') {
        await setJobStatus(db, jobId, 'REVIEW');
      }
    }
  }

  const full = await getReviewItem(db, item.id);
  if (!full) throw new HandlerError('NOT_FOUND', 'Элемент разбора не найден');
  return toDto(full);
}

async function ensureJobInReview(jobId: string): Promise<string> {
  const db = getDatabase().db;
  const job = await getJob(db, jobId);
  if (!job) throw new HandlerError('NOT_FOUND', 'Вакансия не найдена');

  if (job.status === 'MATCH') {
    await setJobStatus(db, jobId, 'REVIEW');
    return 'REVIEW';
  }
  if (job.status !== 'REVIEW') {
    throw new HandlerError('UNAVAILABLE', 'Вакансия уже не находится на ручном разборе');
  }
  return job.status;
}

async function applyJobTransition(jobId: string, target: JobStatus): Promise<void> {
  const db = getDatabase().db;
  const job = await getJob(db, jobId);
  if (!job) throw new HandlerError('NOT_FOUND', 'Вакансия не найдена');

  assertJobTransition(job.status, target);
  await setJobStatus(db, jobId, target);
}

export async function updateReview(input: ReviewUpdateInput): Promise<ReviewItemDto> {
  const db = getDatabase().db;
  const item = await getReviewItem(db, input.id);
  if (!item) throw new HandlerError('NOT_FOUND', 'Элемент разбора не найден');

  const notes = input.note !== undefined ? input.note.trim() : undefined;

  switch (input.action) {
    case 'note':
      await updateReviewItem(db, input.id, notes !== undefined ? { userNotes: notes } : {});
      break;

    case 'ready':
      assertReviewTransition(item.status, 'READY_FOR_USER');
      await updateReviewItem(db, input.id, { status: 'READY_FOR_USER' });
      break;

    case 'return_pending':
      assertReviewTransition(item.status, 'NEEDS_REVIEW');
      await updateReviewItem(db, input.id, { status: 'NEEDS_REVIEW' });
      break;

    case 'rejected':
      await ensureJobInReview(item.jobId);
      assertReviewTransition(item.status, 'USER_REJECTED');
      await updateReviewItem(db, input.id, { status: 'USER_REJECTED' });
      await applyJobTransition(item.jobId, 'REJECTED');
      break;

    case 'applied_manually':
      await ensureJobInReview(item.jobId);
      assertReviewTransition(item.status, 'COMPLETED_MANUALLY');
      await updateReviewItem(db, input.id, { status: 'COMPLETED_MANUALLY' });
      await applyJobTransition(item.jobId, 'APPLIED_MANUALLY');
      break;
  }

  const updated = await getReviewItem(db, input.id);
  if (!updated) throw new HandlerError('NOT_FOUND', 'Элемент разбора не найден');
  return toDto(updated);
}
