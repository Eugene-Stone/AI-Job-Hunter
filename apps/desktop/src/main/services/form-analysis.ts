import { assertReviewTransition } from '@ai-vacancy-hunter/domain';
import {
  analyzeApplicationForm,
  DJINNI_FORM_ANALYSIS_VERSION,
} from '@ai-vacancy-hunter/source-adapters';
import {
  createReviewItemIfNeeded,
  getJob,
  markJobAppliedExternally,
  markJobNotEligible,
  restoreJobForRecheck,
  setJobAvailability,
  setJobFormAnalysis,
  setJobStatus,
  updateReviewItem,
} from '@ai-vacancy-hunter/database';
import type { DetectedAnalysis } from '@shared/contracts';
import { HandlerError } from '../errors';
import { getDatabase } from './database';
import { readApplicationAnalysisPage } from './application-inspection';
import { getCvStatus } from './documents';
import { fetchPage } from './http';

/**
 * Анализирует форму отклика по HTML страницы и сохраняет результат в вакансии.
 * Не отправляет форму. Ручная очередь разбора удалена: все действия выполняются
 * из основной карточки вакансии.
 */
export async function analyzeApplication(jobId: string): Promise<DetectedAnalysis> {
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

  const detectedAnalysis: DetectedAnalysis = {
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
      // Прямая пометка нужна и для REJECTED: вакансию могли ошибочно
      // отклонить как недоступную, а на сайте отклик уже отправлен.
      await markJobAppliedExternally(db, jobId);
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
      // в проверку. Пользовательские и AI-отклонения не трогаем.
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

  return detectedAnalysis;
}
