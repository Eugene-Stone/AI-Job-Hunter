import {
  assertJobTransition,
  assertReviewTransition,
  type JobStatus,
  type ReviewStatus,
} from '@ai-job-hunter/domain';
import { analyzeDjinniApplicationForm } from '@ai-job-hunter/source-adapters';
import {
  createReviewItemIfNeeded,
  getJob,
  getReviewItem,
  listReviewItems,
  setJobStatus,
  updateReviewItem,
  type ReviewItemRow,
} from '@ai-job-hunter/database';
import type { DetectedAnalysis, ReviewItemDto, ReviewUpdateInput } from '@shared/contracts';
import { HandlerError } from '../errors';
import { getDatabase } from './database';
import { readBrowserPage } from './browser';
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
      return parsed as DetectedAnalysis;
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
  const rows = await listReviewItems(getDatabase().db);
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

  if (!['MATCH', 'REVIEW'].includes(job.status)) {
    throw new HandlerError(
      'UNAVAILABLE',
      'Анализ формы доступен только для оценённых вакансий (MATCH или REVIEW)',
    );
  }

  let html: string;
  let usedBrowser = false;

  try {
    const page = await readBrowserPage(job.canonicalUrl);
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

  const analysis = analyzeDjinniApplicationForm(html);
  const reason = usedBrowser
    ? analysis.reason
    : `${analysis.reason} Анализ выполнен без авторизованной браузерной сессии.`;
  const item = await createReviewItemIfNeeded(db, {
    jobId,
    reasonCode: `FORM_${analysis.classification}`,
    reasonText: reason,
    detectedAnalysis: {
      classification: analysis.classification,
      fields: analysis.fieldsDetailed,
      questions: analysis.questions,
      supportsCvUpload: analysis.supportsCvUpload,
    },
  });

  if (job.status === 'MATCH') {
    await setJobStatus(db, jobId, 'REVIEW');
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
