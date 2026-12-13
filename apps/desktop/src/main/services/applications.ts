import { existsSync } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { app, shell } from 'electron';
import {
  evaluateApplicationReadiness,
  isRoleRelevant,
  type FormClassification,
  type JobStatus,
} from '@ai-vacancy-hunter/domain';
import {
  countSubmittedApplicationsSince,
  getApplicationByJob,
  getJob,
  getLatestEvaluation,
  getReviewItemByJob,
  listApplications as listApplicationRecords,
  listJobsByStatus,
  markSourceAttention,
  saveApplication,
  setJobAppliedAt,
  setJobStatus,
} from '@ai-vacancy-hunter/database';
import {
  analyzeApplicationForm,
  detectAccessBlock,
  DJINNI_FORM_ANALYSIS_VERSION,
  robotaApplyUrl,
  type AccessBlock,
} from '@ai-vacancy-hunter/source-adapters';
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
import { resolveApplicationCoverLetter } from './cover-letter';
import { analyzeApplication } from './form-analysis';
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

import {
  fillApplicationFormWithAutomation,
  fillDouApplicationFormWithAutomation,
  fillRobotaApplicationFormWithAutomation,
  fillWorkUaApplicationFormWithAutomation,
} from './application-form';

class ApplicationBlockedError extends Error {
  readonly block: AccessBlock;

  constructor(block: AccessBlock) {
    super(block.message);
    this.name = 'ApplicationBlockedError';
    this.block = block;
  }
}

async function fillApplicationForm(
  job: NonNullable<Awaited<ReturnType<typeof getJob>>>,
  coverLetter: Awaited<ReturnType<typeof getCoverLetter>>,
  cv: Awaited<ReturnType<typeof getCvStatus>>,
): Promise<{ filled: string[]; skipped: string[] }> {
  const host = new URL(job.canonicalUrl).hostname;
  const isRobota = host === 'robota.ua';
  const isWorkUa = host === 'www.work.ua' || host === 'work.ua';
  const page = await readBrowserPage(
    isRobota ? robotaApplyUrl(job.canonicalUrl) : job.canonicalUrl,
    {
      headless: await backgroundHeadless(),
    },
  );
  const block = detectAccessBlock(page.html, page.url);
  if (block) throw new ApplicationBlockedError(block);

  const automation = getBrowserAutomation();

  if (host === 'jobs.dou.ua' || isRobota || isWorkUa) {
    const cvFile = cv.metadata
      ? {
          name: cv.metadata.originalName,
          mimeType: 'application/pdf',
          buffer: await readFile(
            join(app.getPath('userData'), 'files', 'cv', cv.metadata.storedName),
          ),
        }
      : null;
    if (isRobota) {
      return fillRobotaApplicationFormWithAutomation(automation, coverLetter, cvFile);
    }
    if (isWorkUa) {
      return fillWorkUaApplicationFormWithAutomation(automation, coverLetter, cvFile);
    }
    return fillDouApplicationFormWithAutomation(automation, coverLetter, cvFile);
  }

  const profile = await getProfile();
  return fillApplicationFormWithAutomation(automation, job, coverLetter, cv, profile);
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

  // Если для вакансии сформировано индивидуальное письмо ИИ — используем его,
  // иначе берём сопроводительное письмо из настроек профиля.
  const coverLetter = await resolveApplicationCoverLetter(jobId);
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
    if (error instanceof ApplicationBlockedError) {
      await markSourceAttention(db, job.sourceId, error.block.message);
      await saveApplication(db, jobId, {
        status: 'FAILED',
        errorCode: error.block.kind,
        errorMessage: error.block.message,
        confirmationScreenshotPath: screenshotPath,
        browserEngine: 'camoufox',
      });
      return {
        ok: false,
        message: error.block.message,
        filled,
        skipped,
        screenshotPath,
      };
    }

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

  // Если для вакансии сформировано индивидуальное письмо ИИ — используем его,
  // иначе берём сопроводительное письмо из настроек профиля.
  const coverLetter = await resolveApplicationCoverLetter(jobId);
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

    const host = new URL(job.canonicalUrl).hostname;
    const isDou = host === 'jobs.dou.ua';
    const isRobota = host === 'robota.ua';
    const isWorkUa = host === 'www.work.ua' || host === 'work.ua';
    await automation.click(
      isDou
        ? '.replied-btn.send'
        : isRobota
          ? '.fixed-btn-wrapper button, button:has-text("Продовжити")'
          : isWorkUa
            ? '[role="dialog"] button[type="submit"]'
            : '#apply_form button[type="submit"], #apply_form button:has-text("Надіслати відгук"), #apply_form button:has-text("Отправить отклик")',
    );

    // Djinni может показывать подтверждение с задержкой — проверяем несколько раз.
    let confirmed = false;
    let blockedAfterClick: AccessBlock | null = null;
    for (let attempt = 0; attempt < 7 && !confirmed; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      try {
        const html = await automation.content();
        const pageUrl = await automation.url();
        const block = detectAccessBlock(html, pageUrl);
        if (block) {
          blockedAfterClick = block;
          break;
        }
        confirmed =
          /(відгук (надіслано|відправлено)|дякуємо за відгук|you have (successfully )?applied|application (sent|submitted)|вже відгукнулись|Ви відгукнулись|Ви вже відгукалися|Відгукнутися повторно|вже маєте діалог|відкрити діалог|class="replied sent|id="already-sent-top)/i.test(
            html,
          ) || /inbox|messages|dialog/i.test(pageUrl);
      } catch {
        // Страница может перезагружаться.
      }
    }

    // Robota.ua после успешной отправки может вернуть на карточку вакансии.
    // Перечитываем её и проверяем отметку «Ви відгукнулись».
    if (!confirmed && (isRobota || isWorkUa)) {
      try {
        const vacancyPage = await readBrowserPage(job.canonicalUrl, {
          headless: await backgroundHeadless(),
        });
        confirmed = isWorkUa
          ? /already-sent-top|Ви вже відгукалися на цю вакансію/i.test(vacancyPage.html)
          : /Ви відгукнулись|Відгукнутися повторно/i.test(vacancyPage.html);
      } catch {
        // Проверка не удалась — отклик останется неподтверждённым.
      }
    }

    if (blockedAfterClick) {
      await markSourceAttention(db, job.sourceId, blockedAfterClick.message);
      await setJobStatus(db, jobId, 'SUBMISSION_UNCONFIRMED');
      await saveApplication(db, jobId, {
        status: 'UNCONFIRMED',
        errorCode: blockedAfterClick.kind,
        errorMessage: blockedAfterClick.message,
      });
      return {
        status: 'BLOCKED',
        message: blockedAfterClick.message,
        filled,
        skipped,
        screenshotPath,
      };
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
        'Не удалось подтвердить отправку. Проверьте вакансию на сайте источника вручную; если отклик не отправлен — верните вакансию в работу.',
      filled,
      skipped,
      screenshotPath,
    };
  } catch (error) {
    if (error instanceof ApplicationBlockedError) {
      await markSourceAttention(db, job.sourceId, error.block.message);
      await saveApplication(db, jobId, {
        status: 'MANUAL_REVIEW',
        errorCode: error.block.kind,
        errorMessage: error.block.message,
        browserEngine: 'camoufox',
      });
      return {
        status: 'BLOCKED',
        message: error.block.message,
        filled,
        skipped,
        screenshotPath,
      };
    }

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
    jobSourceName: string | null;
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
    jobSourceName: row.jobSourceName,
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
  const analysis = analyzeApplicationForm(page.html, page.url);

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

/**
 * Восстанавливает состояние после аварийного закрытия приложения.
 * APPLYING мог успеть отправить форму — считаем UNCONFIRMED, повторно не отправляем.
 * APPLICATION_PENDING ещё не отправлял — возвращаем в REVIEW.
 */
export async function recoverInterruptedApplications(): Promise<{
  unconfirmed: number;
  returned: number;
}> {
  const db = getDatabase().db;
  let unconfirmed = 0;
  let returned = 0;

  for (const job of await listJobsByStatus(db, 'APPLYING')) {
    await setJobStatus(db, job.id, 'SUBMISSION_UNCONFIRMED');
    await saveApplication(db, job.id, {
      status: 'UNCONFIRMED',
      errorCode: 'INTERRUPTED',
      errorMessage: 'Приложение было закрыто во время отправки. Проверьте вакансию вручную.',
    });
    unconfirmed += 1;
  }

  for (const job of await listJobsByStatus(db, 'APPLICATION_PENDING')) {
    await setJobStatus(db, job.id, 'REVIEW');
    await saveApplication(db, job.id, {
      status: 'FAILED',
      errorCode: 'INTERRUPTED_BEFORE_SEND',
      errorMessage: 'Отправка не начиналась: приложение было закрыто.',
    });
    returned += 1;
  }

  if (unconfirmed > 0 || returned > 0) {
    logger.info('interrupted applications recovered', { unconfirmed, returned });
  }
  return { unconfirmed, returned };
}
