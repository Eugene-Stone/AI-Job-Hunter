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
  countSubmittedApplicationsSince,
  getApplicationByJob,
  getJob,
  getLatestEvaluation,
  getReviewItemByJob,
  listApplications as listApplicationRecords,
  saveApplication,
  setJobAppliedAt,
  setJobStatus,
} from '@ai-job-hunter/database';
import {
  analyzeDjinniApplicationForm,
  DJINNI_FORM_ANALYSIS_VERSION,
} from '@ai-job-hunter/source-adapters';
import type {
  ApplicationDryRunResult,
  ApplicationReadiness,
  ApplicationScreenshotResult,
  ApplicationSubmitResult,
} from '@shared/contracts';
import { HandlerError } from '../errors';
import { logger } from '../logger';
import { getDatabase } from './database';
import { getCoverLetter, getCvStatus } from './documents';
import { analyzeApplication } from './reviews';
import { getLimitSettings } from './settings';
import { getProfile } from './profile';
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

export function parseForm(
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
 * Проверка готовности отклика. Полностью детерминированная: AI не вызывается.
 * Браузер может открыться только для анализа формы/доступности, если этих данных
 * ещё нет. Ничего не отправляет.
 */
export async function checkApplicationReadiness(jobId: string): Promise<ApplicationReadiness> {
  const db = getDatabase().db;
  let job = await getJob(db, jobId);
  if (!job) throw new HandlerError('NOT_FOUND', 'Вакансия не найдена');

  const analyzable = ['DISCOVERED', 'MATCH', 'REVIEW', 'REJECTED'].includes(job.status);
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
  const limits = await getLimitSettings();
  const dayStart = new Date();
  dayStart.setHours(0, 0, 0, 0);
  const sentToday = await countSubmittedApplicationsSince(db, dayStart);
  const limitsReached =
    limits.maxApplicationsPerDay <= 0 || sentToday >= limits.maxApplicationsPerDay;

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
    adapterSupportsSubmit: true,
    autoApplyEnabled: limits.allowRealSubmission,
    alreadyApplied: job.status === 'APPLIED' || job.status === 'APPLIED_MANUALLY',
    limitsReached,
  });
}

function normalizeResumeName(value: string): string {
  return value
    .toLowerCase()
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/[^a-z0-9а-яіїєґ]+/gi, '');
}

type JobForFill = NonNullable<Awaited<ReturnType<typeof getJob>>>;
type CoverLetterForFill = Awaited<ReturnType<typeof getCoverLetter>>;
type CvForFill = Awaited<ReturnType<typeof getCvStatus>>;

interface FillOutcome {
  filled: string[];
  skipped: string[];
}

async function fillApplicationForm(
  job: JobForFill,
  coverLetter: CoverLetterForFill,
  cv: CvForFill,
): Promise<FillOutcome> {
  await readBrowserPage(job.canonicalUrl, { headless: await backgroundHeadless() });
  const automation = getBrowserAutomation();
  const profile = await getProfile();

  const filled: string[] = [];
  const skipped: string[] = [];

  const messageSelector = 'textarea[name="message"]';
  if (!(await automation.isVisible(messageSelector))) {
    await automation.click(
      'a.js-inbox-toggle-reply-form, button.js-inbox-toggle-reply-form, a:has-text("Відгукнутися"), button:has-text("Відгукнутися"), a:has-text("Откликнуться")',
    );
  }
  await automation.waitFor(messageSelector);
  await automation.fill(messageSelector, coverLetter.text);
  filled.push('Сопроводительное письмо');

  // Дополнительные поля появляются после ввода сообщения. Они не обязательны,
  // но имя и LinkedIn можно заполнить из профиля, если поля показаны.
  const nameSelector = 'input[name="name"]';
  if (profile.fullName.trim() && (await automation.isVisible(nameSelector))) {
    await automation.fill(nameSelector, profile.fullName.trim());
    filled.push('Имя');
  }

  const linkedinSelector = 'input[name="linkedin"], input[name="linkedin_url"]';
  if (profile.linkedinUrl.trim() && (await automation.isVisible(linkedinSelector))) {
    await automation.fill(linkedinSelector, profile.linkedinUrl.trim());
    filled.push('LinkedIn');
  }

  const resumeSelector = 'select[name="cv_file_upload_id"]';
  if (await automation.isVisible(resumeSelector)) {
    const metadata = cv.metadata;
    if (metadata) {
      const options = await automation.getSelectOptions(resumeSelector);
      const target = metadata.originalName;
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
      skipped.push('Резюме (CV) не загружено');
    }
  } else {
    skipped.push('Поле выбора резюме не найдено');
  }

  const salarySelector = 'input[name="salary_changed"]';
  if (job.salaryMax !== null) {
    const currencyMatches =
      !profile.salaryCurrency ||
      !job.salaryCurrency ||
      profile.salaryCurrency === job.salaryCurrency;
    const expectationsTooHigh = profile.minSalary !== null && profile.minSalary > job.salaryMax;
    const shouldAdjust = expectationsTooHigh || profile.minSalary === null;

    if (shouldAdjust && currencyMatches) {
      // Djinni показывает ссылку «Змінити для цієї вакансії», пока не нажата —
      // инпута зарплаты в DOM нет. Нажимаем и подставляем верхнюю границу вилки.
      if (!(await automation.isVisible(salarySelector))) {
        try {
          await automation.click(
            'a:has-text("Змінити для цієї вакансії"), button:has-text("Змінити для цієї вакансії"), a:has-text("Изменить для этой вакансии"), button:has-text("Изменить для этой вакансии")',
          );
        } catch {
          skipped.push('Не удалось открыть поле изменения зарплаты');
        }
      }

      if (await automation.isVisible(salarySelector)) {
        await automation.fill(salarySelector, String(job.salaryMax));
        await automation.press(salarySelector, 'Tab').catch(() => undefined);
        filled.push(
          `Зарплата: ${job.salaryMax} ${job.salaryCurrency ?? ''} (изменено для вакансии)`.trim(),
        );
      } else {
        skipped.push('Поле зарплаты не найдено после нажатия «Изменить»');
      }
    } else if (!currencyMatches) {
      skipped.push('Валюта зарплаты в профиле и вакансии отличается');
    }
  } else {
    skipped.push('Верхняя граница зарплаты не указана');
  }

  return { filled, skipped };
}

/**
 * Пробный отклик: открывает форму, заполняет сообщение/резюме/зарплату и делает
 * скриншот, но НЕ нажимает «Надіслати відгук». Реальная отправка не выполняется.
 */
export async function dryRunApplication(jobId: string): Promise<ApplicationDryRunResult> {
  const db = getDatabase().db;
  const job = await getJob(db, jobId);
  if (!job) throw new HandlerError('NOT_FOUND', 'Вакансия не найдена');

  if (!['DISCOVERED', 'MATCH', 'REVIEW'].includes(job.status)) {
    throw new HandlerError('UNAVAILABLE', 'Пробный отклик доступен только для активных вакансий');
  }
  if (!isRoleRelevant(job.title, job.description ?? '')) {
    throw new HandlerError('UNAVAILABLE', 'Роль вакансии не относится к Frontend/Fullstack/React');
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

  let filled: string[] = [];
  let skipped: string[] = [];
  let screenshotPath: string | null = null;

  try {
    const outcome = await fillApplicationForm(job, coverLetter, cv);
    filled = outcome.filled;
    skipped = outcome.skipped;
    const automation = getBrowserAutomation();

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

/**
 * Реальная отправка простой формы. Требует явного разрешения в настройках.
 * При неуверенном подтверждении статус остаётся UNCONFIRMED — повторно
 * приложение не отправляет.
 */
export async function submitApplication(jobId: string): Promise<ApplicationSubmitResult> {
  const db = getDatabase().db;
  const job = await getJob(db, jobId);
  if (!job) throw new HandlerError('NOT_FOUND', 'Вакансия не найдена');

  if (!['DISCOVERED', 'MATCH', 'REVIEW'].includes(job.status)) {
    throw new HandlerError('UNAVAILABLE', 'Отправка доступна только для активных вакансий');
  }
  if (!isRoleRelevant(job.title, job.description ?? '')) {
    throw new HandlerError('UNAVAILABLE', 'Роль вакансии не относится к Frontend/Fullstack/React');
  }
  if (job.applicationAvailable !== true) {
    throw new HandlerError('UNAVAILABLE', 'Отклик недоступен: форма не прошла проверку');
  }

  const limits = await getLimitSettings();
  if (!limits.allowRealSubmission) {
    throw new HandlerError(
      'UNAVAILABLE',
      'Реальная отправка отключена. Включите её в Настройках → Лимиты откликов.',
    );
  }

  const review = await getReviewItemByJob(db, jobId);
  const form =
    parseForm(job.formAnalysisJson ?? '') ??
    (review ? parseForm(review.detectedQuestionsJson) : null);
  if (!form || form.classification !== 'SIMPLE') {
    throw new HandlerError(
      'UNAVAILABLE',
      'Реальная отправка поддерживает только простые формы без анкет и вопросов',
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

  const existing = await getApplicationByJob(db, jobId);
  if (existing?.status === 'SUBMITTED') {
    throw new HandlerError('UNAVAILABLE', 'По этой вакансии отклик уже отправлен');
  }

  if (limits.maxApplicationsPerDay > 0) {
    const dayStart = new Date();
    dayStart.setHours(0, 0, 0, 0);
    const sentToday = await countSubmittedApplicationsSince(db, dayStart);
    if (sentToday >= limits.maxApplicationsPerDay) {
      throw new HandlerError(
        'UNAVAILABLE',
        `Дневной лимит откликов исчерпан (${limits.maxApplicationsPerDay})`,
      );
    }
  }

  let filled: string[] = [];
  let skipped: string[] = [];
  let screenshotPath: string | null = null;
  let applying = false;

  try {
    const outcome = await fillApplicationForm(job, coverLetter, cv);
    filled = outcome.filled;
    skipped = outcome.skipped;
    const automation = getBrowserAutomation();

    await setJobStatus(db, jobId, 'APPLICATION_PENDING');
    await setJobStatus(db, jobId, 'APPLYING');
    applying = true;

    await saveApplication(db, jobId, {
      status: 'IN_PROGRESS',
      coverLetterHash: coverLetter.hash,
      cvFileReference: cv.metadata.storedName,
      browserEngine: 'camoufox',
      errorCode: null,
      errorMessage: null,
    });

    await automation.click(
      '#apply_form button[type="submit"], #apply_form button:has-text("Надіслати відгук"), #apply_form button:has-text("Отправить отклик")',
    );

    // Djinni может показывать подтверждение с задержкой — проверяем несколько раз.
    let confirmed = false;
    for (let attempt = 0; attempt < 7 && !confirmed; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      try {
        const html = await automation.content();
        const pageUrl = await automation.url();
        confirmed =
          /(відгук (надіслано|відправлено)|дякуємо за відгук|you have (successfully )?applied|application (sent|submitted)|вже відгукнулись|вже маєте діалог|відкрити діалог)/i.test(
            html,
          ) || /inbox|messages|dialog/i.test(pageUrl);
      } catch {
        // Страница может перезагружаться.
      }
    }

    const screenshotsDir = join(app.getPath('userData'), 'files', 'screenshots');
    await mkdir(screenshotsDir, { recursive: true, mode: 0o700 });
    screenshotPath = join(
      screenshotsDir,
      `${job.id}-${confirmed ? 'submitted' : 'unconfirmed'}.jpg`,
    );
    await automation.screenshot(screenshotPath);
    await pruneScreenshots(screenshotsDir).catch(() => undefined);

    if (confirmed) {
      await setJobStatus(db, jobId, 'APPLIED');
      await setJobAppliedAt(db, jobId, new Date());
      await saveApplication(db, jobId, {
        status: 'SUBMITTED',
        submittedAt: new Date(),
        confirmationText: 'Отклик отправлен и подтверждён',
        confirmationScreenshotPath: screenshotPath,
        errorCode: null,
        errorMessage: null,
      });
      logger.info('application submitted', { jobId });
      return {
        status: 'SUBMITTED',
        message: 'Отклик отправлен и подтверждён.',
        filled,
        skipped,
        screenshotPath,
      };
    }

    await setJobStatus(db, jobId, 'SUBMISSION_UNCONFIRMED');
    await saveApplication(db, jobId, {
      status: 'UNCONFIRMED',
      confirmationScreenshotPath: screenshotPath,
      errorCode: 'SUBMISSION_UNCONFIRMED',
      errorMessage: 'Не удалось однозначно подтвердить отправку',
    });
    logger.warn('application submission unconfirmed', { jobId });
    return {
      status: 'UNCONFIRMED',
      message:
        'Не удалось подтвердить отправку. Проверьте вакансию на Djinni вручную; если отклик не отправлен — верните вакансию в работу.',
      filled,
      skipped,
      screenshotPath,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);

    if (applying) {
      try {
        await setJobStatus(db, jobId, 'APPLICATION_FAILED');
      } catch {
        // Если статус уже изменился, не форсируем переход.
      }
    }

    await saveApplication(db, jobId, {
      status: 'FAILED',
      errorCode: 'SUBMIT_FAILED',
      errorMessage: message,
      confirmationScreenshotPath: screenshotPath,
      browserEngine: 'camoufox',
    });
    logger.warn('application submission failed', { jobId, error: message });
    return {
      status: 'FAILED',
      message: `Не удалось отправить отклик: ${message}`,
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

export async function getApplicationHistory(): Promise<
  Array<{
    id: string;
    jobId: string;
    jobTitle: string;
    jobCompany: string | null;
    jobUrl: string;
    jobStatus: string;
    status: string;
    submittedAt: string | null;
    updatedAt: string;
    screenshotPath: string | null;
    errorMessage: string | null;
  }>
> {
  const rows = await listApplicationRecords(getDatabase().db);
  return rows.map((row) => ({
    id: row.id,
    jobId: row.jobId,
    jobTitle: row.jobTitle,
    jobCompany: row.jobCompany,
    jobUrl: row.jobUrl,
    jobStatus: row.jobStatus,
    status: row.status,
    submittedAt: row.submittedAt ? row.submittedAt.toISOString() : null,
    updatedAt: row.updatedAt.toISOString(),
    screenshotPath: row.confirmationScreenshotPath,
    errorMessage: row.errorMessage,
  }));
}

/**
 * Возвращает вакансию с неподтверждённой отправкой в работу.
 * Пользователь должен сначала вручную проверить, что отклик не ушёл.
 */
export async function retryUnconfirmedApplication(
  jobId: string,
): Promise<{ ok: boolean; message: string }> {
  const db = getDatabase().db;
  const job = await getJob(db, jobId);
  if (!job) throw new HandlerError('NOT_FOUND', 'Вакансия не найдена');
  if (job.status !== 'SUBMISSION_UNCONFIRMED') {
    throw new HandlerError('UNAVAILABLE', 'Вакансия не находится в статусе «Не подтверждён»');
  }

  await setJobStatus(db, jobId, 'REVIEW');
  await saveApplication(db, jobId, {
    status: 'FAILED',
    errorCode: 'USER_RESET_UNCONFIRMED',
    errorMessage: 'Пользователь подтвердил, что отклик не был отправлен',
    submittedAt: null,
    confirmationText: null,
    confirmationScreenshotPath: null,
  });
  logger.info('unconfirmed application returned to work', { jobId });
  return { ok: true, message: 'Вакансия возвращена в работу' };
}

/**
 * Проверяет страницу вакансии со статусом SUBMISSION_UNCONFIRMED.
 * Если Djinni уже показывает диалог — подтверждает отклик; иначе оставляет
 * решение пользователю (вернуть в работу).
 */
export async function reconcileUnconfirmedApplication(
  jobId: string,
): Promise<{ status: 'APPLIED' | 'NOT_SENT'; message: string }> {
  const db = getDatabase().db;
  const job = await getJob(db, jobId);
  if (!job) throw new HandlerError('NOT_FOUND', 'Вакансия не найдена');
  if (job.status !== 'SUBMISSION_UNCONFIRMED') {
    throw new HandlerError('UNAVAILABLE', 'Вакансия не находится в статусе «Не подтверждён»');
  }

  const page = await readBrowserPage(job.canonicalUrl, {
    headless: await backgroundHeadless(),
  });
  const analysis = analyzeDjinniApplicationForm(page.html);

  if (analysis.applicationState !== 'ALREADY_APPLIED') {
    return {
      status: 'NOT_SENT',
      message: 'Djinni не показывает отправленный отклик. Можно вернуть вакансию в работу.',
    };
  }

  const now = new Date();
  await setJobStatus(db, jobId, 'APPLIED');
  await setJobAppliedAt(db, jobId, now);
  await saveApplication(db, jobId, {
    status: 'SUBMITTED',
    submittedAt: now,
    confirmationText: 'Подтверждено при повторной проверке страницы',
    errorCode: null,
    errorMessage: null,
  });
  logger.info('unconfirmed application reconciled as applied', { jobId });
  return {
    status: 'APPLIED',
    message: 'Отклик подтверждён: Djinni показывает диалог с рекрутером.',
  };
}
