import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { app, shell } from 'electron';
import {
  evaluateApplicationReadiness,
  isRoleRelevant,
  type FormClassification,
  type JobStatus,
} from '@ai-job-hunter/domain';
import {
  getApplicationByJob,
  getJob,
  getLatestEvaluation,
  getReviewItemByJob,
  saveApplication,
} from '@ai-job-hunter/database';
import { DJINNI_FORM_ANALYSIS_VERSION } from '@ai-job-hunter/source-adapters';
import type {
  ApplicationDryRunResult,
  ApplicationReadiness,
  ApplicationScreenshotResult,
} from '@shared/contracts';
import { HandlerError } from '../errors';
import { logger } from '../logger';
import { getDatabase } from './database';
import { getCoverLetter, getCvStatus } from './documents';
import { analyzeApplication } from './reviews';
import { pruneScreenshots } from './screenshots';
import { backgroundHeadless, getBrowserAutomation, readBrowserPage } from './browser';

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

function normalizeResumeName(value: string): string {
  return value
    .toLowerCase()
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/[^a-z0-9а-яіїєґ]+/gi, '');
}

/**
 * Пробный отклик: открывает форму, заполняет сообщение/резюме/зарплату и делает
 * скриншот, но НЕ нажимает «Надіслати відгук». Реальная отправка не выполняется.
 */
export async function dryRunApplication(jobId: string): Promise<ApplicationDryRunResult> {
  const db = getDatabase().db;
  const job = await getJob(db, jobId);
  if (!job) throw new HandlerError('NOT_FOUND', 'Вакансия не найдена');

  if (job.status !== 'MATCH' && job.status !== 'REVIEW') {
    throw new HandlerError('UNAVAILABLE', 'Пробный отклик доступен только для MATCH/REVIEW');
  }
  if (job.applicationAvailable !== true) {
    throw new HandlerError('UNAVAILABLE', 'Отклик недоступен: форма не прошла проверку');
  }
  const review = await getReviewItemByJob(db, jobId);
  const form =
    parseForm(job.formAnalysisJson ?? '') ??
    (review ? parseForm(review.detectedQuestionsJson) : null);
  if (!form || form.classification !== 'SIMPLE') {
    throw new HandlerError(
      'UNAVAILABLE',
      'Пробный отклик поддерживает только простые формы без анкет и вопросов',
    );
  }

  const coverLetter = await getCoverLetter();
  if (coverLetter.text.trim().length === 0) {
    throw new HandlerError('UNAVAILABLE', 'Сопроводительное письмо не заполнено');
  }
  const cv = await getCvStatus();
  if (!cv.available || !cv.metadata) {
    throw new HandlerError('UNAVAILABLE', 'Резюме (CV) не загружено');
  }

  const filled: string[] = [];
  const skipped: string[] = [];
  let screenshotPath: string | null = null;

  try {
    await readBrowserPage(job.canonicalUrl, { headless: await backgroundHeadless() });
    const automation = getBrowserAutomation();

    const messageSelector = 'textarea[name="message"]';
    if (!(await automation.isVisible(messageSelector))) {
      await automation.click(
        'a.js-inbox-toggle-reply-form, button.js-inbox-toggle-reply-form, a:has-text("Відгукнутися"), button:has-text("Відгукнутися"), a:has-text("Откликнуться")',
      );
    }
    await automation.waitFor(messageSelector);

    await automation.fill(messageSelector, coverLetter.text);
    filled.push('Сопроводительное письмо');

    const resumeSelector = 'select[name="cv_file_upload_id"]';
    if (await automation.isVisible(resumeSelector)) {
      const options = await automation.getSelectOptions(resumeSelector);
      const target = cv.metadata.originalName;
      const match =
        options.find(
          (option) => normalizeResumeName(option.label) === normalizeResumeName(target),
        ) ??
        options.find((option) =>
          normalizeResumeName(option.label).includes(normalizeResumeName(target)),
        );
      if (match) {
        await automation.selectOption(resumeSelector, match.value);
        filled.push(`Резюме: ${match.label}`);
      } else {
        skipped.push('Резюме с именем файла не найдено среди вариантов');
      }
    } else {
      skipped.push('Поле выбора резюме не найдено');
    }

    const salarySelector = 'input[name="salary_changed"]';
    if (job.salaryMax !== null && (await automation.isVisible(salarySelector))) {
      await automation.fill(salarySelector, String(job.salaryMax));
      filled.push(`Зарплата: ${job.salaryMax} ${job.salaryCurrency ?? ''}`.trim());
    } else {
      skipped.push('Поле зарплаты не найдено или верхняя граница не указана');
    }

    const screenshotsDir = join(app.getPath('userData'), 'files', 'screenshots');
    await mkdir(screenshotsDir, { recursive: true, mode: 0o700 });
    screenshotPath = join(screenshotsDir, `${job.id}-dry-run.jpg`);
    await automation.screenshot(screenshotPath);
    await pruneScreenshots(screenshotsDir).catch(() => undefined);

    const report = {
      ok: true,
      message: 'Форма заполнена. Отправка НЕ выполнена.',
      filled,
      skipped,
      screenshotPath,
    };

    await saveApplication(db, jobId, {
      status: 'READY',
      coverLetterHash: coverLetter.hash,
      cvFileReference: cv.metadata.storedName,
      confirmationText: JSON.stringify(report),
      confirmationScreenshotPath: screenshotPath,
      browserEngine: 'camoufox',
      errorCode: null,
      errorMessage: null,
    });

    logger.info('application dry-run completed', { jobId, filled: filled.length });
    return report;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await saveApplication(db, jobId, {
      status: 'FAILED',
      errorCode: 'DRY_RUN_FAILED',
      errorMessage: message,
      confirmationScreenshotPath: screenshotPath,
      browserEngine: 'camoufox',
    });
    logger.warn('application dry-run failed', { jobId, error: message });
    return {
      ok: false,
      message: `Не удалось заполнить форму: ${message}`,
      filled,
      skipped,
      screenshotPath,
    };
  }
}

export async function openApplicationScreenshot(
  jobId: string,
): Promise<ApplicationScreenshotResult> {
  const application = await getApplicationByJob(getDatabase().db, jobId);
  const path = application?.confirmationScreenshotPath;
  if (!path || !existsSync(path)) {
    throw new HandlerError('NOT_FOUND', 'Скриншот пробного отклика не найден');
  }
  const error = await shell.openPath(path);
  return error ? { opened: false, message: error } : { opened: true };
}
