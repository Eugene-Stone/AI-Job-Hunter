import { clipboard, ipcMain } from 'electron';
import { z, type ZodType } from 'zod';
import { BrowserError } from '@ai-job-hunter/browser';
import { IPC_CHANNELS } from '@shared/channels';
import {
  aiConnectionResultSchema,
  aiListModelsInputSchema,
  aiModelsResultSchema,
  aiSettingsSaveSchema,
  aiSettingsViewSchema,
  appInfoSchema,
  browserOpenInputSchema,
  browserSettingsViewSchema,
  browserStatusSchema,
  coverLetterSchema,
  copyTextInputSchema,
  copyTextResultSchema,
  coverLetterBatchStatusSchema,
  generateCoverLetterInputSchema,
  generatedCoverLetterSchema,
  saveCoverLetterInputSchema,
  coverLetterSaveInputSchema,
  cvActionSchema,
  cvStatusSchema,
  dashboardSummarySchema,
  dbHealthSchema,
  evaluationRetryInputSchema,
  applicationDryRunResultSchema,
  applicationReadinessSchema,
  applicationBatchStatusSchema,
  applicationListSchema,
  applicationReconcileResultSchema,
  applicationRetryResultSchema,
  applicationScreenshotResultSchema,
  applicationSubmitResultSchema,
  availabilityStatusSchema,
  evaluationRunInputSchema,
  evaluationRunStatusSchema,
  evaluationSchema,
  evaluationStartInputSchema,
  evaluationSettingsViewSchema,
  jobDetailSchema,
  reviewAnalyzeInputSchema,
  reviewItemSchema,
  reviewListSchema,
  reviewUpdateInputSchema,
  limitSettingsViewSchema,
  openDataDirResultSchema,
  openExternalInputSchema,
  profileSchema,
  scanStartSourceInputSchema,
  scanStatusSchema,
  sourceCreateSchema,
  sourceDeleteResultSchema,
  sourceDtoSchema,
  sourceIdSchema,
  sourceListSchema,
  sourceReorderSchema,
  sourceTestInputSchema,
  sourceTestResultSchema,
  sourceUpdateSchema,
  vacancyIdSchema,
  vacancyListInputSchema,
  vacancyListResultSchema,
  vacancyClearResultSchema,
  vacancyExcludeResultSchema,
  vacancyOpenResultSchema,
  type IpcErrorCode,
  type IpcResult,
} from '@shared/contracts';
import { HandlerError } from './errors';
import { logger } from './logger';
import { getAppInfo } from './services/app-info';
import { generateCoverLetterForJob, saveGeneratedCoverLetter } from './services/cover-letter';
import {
  getCoverLetterBatchStatus,
  startCoverLetterBatch,
  stopCoverLetterBatch,
} from './services/cover-letter-batch';
import {
  closeBrowser,
  getBrowserStatus,
  installBrowser,
  openBrowser,
  openFirstSourceInBrowser,
} from './services/browser';
import {
  getAvailabilityStatus,
  startAvailabilityCheck,
  stopAvailabilityCheck,
} from './services/availability';
import {
  getApplicationBatchStatus,
  startApplicationBatch,
  stopApplicationBatch,
} from './services/application-batch';
import {
  checkApplicationReadiness,
  dryRunApplication,
  getApplicationHistory,
  openApplicationScreenshot,
  reconcileUnconfirmedApplication,
  retryUnconfirmedApplication,
  submitApplication,
} from './services/applications';
import { getDashboardSummary } from './services/dashboard';
import { analyzeApplication, getReviewQueue, updateReview } from './services/reviews';
import {
  evaluateJob,
  getEvaluationRunStatus,
  retryEvaluation,
  startEvaluationRun,
  stopEvaluationRun,
} from './services/evaluation';
import { getDbHealth } from './services/database';
import { getScanStatus, startScanAll, startScanSource, stopScan } from './services/scans';
import {
  getCoverLetter,
  getCvStatus,
  pickCv,
  removeCv,
  saveCoverLetter,
} from './services/documents';
import { getProfile, saveProfile } from './services/profile';
import {
  getAiSettings,
  getBrowserSettings,
  listAiModels,
  getEvaluationSettings,
  openExternalUrl,
  getLimitSettings,
  openDataDirectory,
  saveAiSettings,
  saveBrowserSettings,
  saveEvaluationSettings,
  saveLimitSettings,
  testAiConnection,
} from './services/settings';
import {
  addSource,
  applySourceOrder,
  editSource,
  getSources,
  removeSource,
  testSourceUrl,
} from './services/sources';
import {
  clearVacancyHistory,
  excludeVacancy,
  getVacancy,
  listVacancies,
  openVacancy,
} from './services/vacancies';

function failure<T>(code: IpcErrorCode, message: string): IpcResult<T> {
  return { ok: false, error: { code, message } };
}

/**
 * Оборачивает обработчик: валидирует вход и выход Zod-схемами, ловит исключения
 * и всегда возвращает дискриминированный результат. Renderer не получает
 * stack trace или произвольный текст системных ошибок.
 */
function expose<TIn, TOut>(
  channel: string,
  inputSchema: ZodType<TIn>,
  outputSchema: ZodType<TOut>,
  handler: (input: TIn) => TOut | Promise<TOut>,
): void {
  ipcMain.handle(channel, async (_event, rawInput: unknown): Promise<IpcResult<TOut>> => {
    const parsedInput = inputSchema.safeParse(rawInput);
    if (!parsedInput.success) {
      logger.warn('ipc input validation failed', { channel });
      return failure('VALIDATION_ERROR', 'Некорректные данные запроса');
    }

    try {
      const value = await handler(parsedInput.data);
      const parsedOutput = outputSchema.safeParse(value);

      if (!parsedOutput.success) {
        logger.error('ipc response failed validation', {
          channel,
          issues: parsedOutput.error.issues,
        });
        return failure('INTERNAL_ERROR', 'Внутренняя ошибка: неверный формат данных');
      }

      return { ok: true, data: parsedOutput.data };
    } catch (error) {
      if (error instanceof HandlerError) {
        return failure(error.code, error.message);
      }
      if (error instanceof BrowserError) {
        return failure('UNAVAILABLE', error.message);
      }
      logger.error('ipc handler failed', {
        channel,
        error: error instanceof Error ? error.message : String(error),
      });
      return failure('INTERNAL_ERROR', 'Внутренняя ошибка приложения');
    }
  });
}

const noInput = z.undefined();

export function registerIpcHandlers(): void {
  expose(IPC_CHANNELS.appGetInfo, noInput, appInfoSchema, getAppInfo);
  expose(IPC_CHANNELS.appOpenDataDir, noInput, openDataDirResultSchema, openDataDirectory);
  expose(IPC_CHANNELS.appOpenExternal, openExternalInputSchema, openDataDirResultSchema, (input) =>
    openExternalUrl(input.url),
  );
  expose(IPC_CHANNELS.appCopyText, copyTextInputSchema, copyTextResultSchema, (input) => {
    clipboard.writeText(input.text);
    return { copied: true };
  });
  expose(IPC_CHANNELS.dbGetHealth, noInput, dbHealthSchema, getDbHealth);
  expose(IPC_CHANNELS.dashboardGetSummary, noInput, dashboardSummarySchema, getDashboardSummary);

  expose(IPC_CHANNELS.sourcesList, noInput, sourceListSchema, getSources);
  expose(IPC_CHANNELS.sourcesCreate, sourceCreateSchema, sourceDtoSchema, addSource);
  expose(IPC_CHANNELS.sourcesUpdate, sourceUpdateSchema, sourceDtoSchema, async (input) => {
    const updated = await editSource(input);
    if (!updated) throw new HandlerError('NOT_FOUND', 'Источник не найден');
    return updated;
  });
  expose(IPC_CHANNELS.sourcesDelete, sourceIdSchema, sourceDeleteResultSchema, async (input) => {
    const deleted = await removeSource(input.id);
    return { deleted };
  });
  expose(
    IPC_CHANNELS.sourcesReorder,
    sourceReorderSchema,
    z.object({ updated: z.number().int() }),
    async (input) => {
      return { updated: await applySourceOrder(input.ids) };
    },
  );
  expose(IPC_CHANNELS.sourcesTestUrl, sourceTestInputSchema, sourceTestResultSchema, (input) =>
    testSourceUrl(input.url),
  );

  expose(IPC_CHANNELS.profileGet, noInput, profileSchema, getProfile);
  expose(IPC_CHANNELS.profileSave, profileSchema, profileSchema, saveProfile);

  expose(IPC_CHANNELS.documentsGetCv, noInput, cvStatusSchema, getCvStatus);
  expose(IPC_CHANNELS.documentsPickCv, noInput, cvActionSchema, pickCv);
  expose(IPC_CHANNELS.documentsRemoveCv, noInput, cvActionSchema, removeCv);
  expose(IPC_CHANNELS.documentsGetCoverLetter, noInput, coverLetterSchema, getCoverLetter);
  expose(
    IPC_CHANNELS.documentsSaveCoverLetter,
    coverLetterSaveInputSchema,
    coverLetterSchema,
    (input) => saveCoverLetter(input.text),
  );

  expose(IPC_CHANNELS.aiGetSettings, noInput, aiSettingsViewSchema, getAiSettings);
  expose(IPC_CHANNELS.aiSaveSettings, aiSettingsSaveSchema, aiSettingsViewSchema, saveAiSettings);
  expose(IPC_CHANNELS.aiTestConnection, noInput, aiConnectionResultSchema, testAiConnection);
  expose(IPC_CHANNELS.aiListModels, aiListModelsInputSchema, aiModelsResultSchema, listAiModels);

  expose(IPC_CHANNELS.browserGetSettings, noInput, browserSettingsViewSchema, getBrowserSettings);
  expose(
    IPC_CHANNELS.browserSaveSettings,
    browserSettingsViewSchema,
    browserSettingsViewSchema,
    saveBrowserSettings,
  );
  expose(IPC_CHANNELS.browserGetStatus, noInput, browserStatusSchema, getBrowserStatus);
  expose(IPC_CHANNELS.browserInstall, noInput, browserStatusSchema, installBrowser);
  expose(IPC_CHANNELS.browserOpen, browserOpenInputSchema, browserStatusSchema, (input) =>
    openBrowser(input.url),
  );
  expose(IPC_CHANNELS.browserOpenFirst, noInput, browserStatusSchema, openFirstSourceInBrowser);
  expose(IPC_CHANNELS.browserClose, noInput, browserStatusSchema, closeBrowser);

  expose(IPC_CHANNELS.limitsGetSettings, noInput, limitSettingsViewSchema, getLimitSettings);
  expose(
    IPC_CHANNELS.limitsSaveSettings,
    limitSettingsViewSchema,
    limitSettingsViewSchema,
    saveLimitSettings,
  );

  expose(IPC_CHANNELS.scanStartAll, noInput, scanStatusSchema, startScanAll);
  expose(IPC_CHANNELS.scanStartSource, scanStartSourceInputSchema, scanStatusSchema, (input) =>
    startScanSource(input.sourceId),
  );
  expose(IPC_CHANNELS.scanStop, noInput, scanStatusSchema, stopScan);
  expose(IPC_CHANNELS.scanGetStatus, noInput, scanStatusSchema, getScanStatus);

  expose(
    IPC_CHANNELS.vacanciesList,
    vacancyListInputSchema,
    vacancyListResultSchema,
    listVacancies,
  );
  expose(IPC_CHANNELS.vacanciesGet, vacancyIdSchema, jobDetailSchema, (input) =>
    getVacancy(input.id),
  );
  expose(IPC_CHANNELS.vacanciesOpen, vacancyIdSchema, vacancyOpenResultSchema, (input) =>
    openVacancy(input.id),
  );
  expose(IPC_CHANNELS.vacanciesClear, noInput, vacancyClearResultSchema, clearVacancyHistory);
  expose(
    IPC_CHANNELS.vacanciesExclude,
    z.object({ id: z.string().min(1) }),
    vacancyExcludeResultSchema,
    (input) => excludeVacancy(input.id),
  );

  expose(
    IPC_CHANNELS.settingsEvaluationGet,
    noInput,
    evaluationSettingsViewSchema,
    getEvaluationSettings,
  );
  expose(
    IPC_CHANNELS.settingsEvaluationSave,
    evaluationSettingsViewSchema,
    evaluationSettingsViewSchema,
    saveEvaluationSettings,
  );
  expose(
    IPC_CHANNELS.availabilityStart,
    evaluationStartInputSchema,
    availabilityStatusSchema,
    (input) => startAvailabilityCheck(input.limit),
  );
  expose(IPC_CHANNELS.availabilityStop, noInput, availabilityStatusSchema, stopAvailabilityCheck);
  expose(
    IPC_CHANNELS.availabilityGetStatus,
    noInput,
    availabilityStatusSchema,
    getAvailabilityStatus,
  );

  expose(
    IPC_CHANNELS.applicationsCheck,
    z.object({ jobId: z.string().min(1) }),
    applicationReadinessSchema,
    (input) => checkApplicationReadiness(input.jobId),
  );
  expose(
    IPC_CHANNELS.applicationsGenerateCoverLetter,
    generateCoverLetterInputSchema,
    generatedCoverLetterSchema,
    (input) => generateCoverLetterForJob(input.jobId, input.language),
  );
  expose(
    IPC_CHANNELS.applicationsSaveCoverLetter,
    saveCoverLetterInputSchema,
    generatedCoverLetterSchema,
    (input) => saveGeneratedCoverLetter(input.jobId, input.text),
  );
  expose(
    IPC_CHANNELS.applicationsCoverLetterBatchStart,
    noInput,
    coverLetterBatchStatusSchema,
    startCoverLetterBatch,
  );
  expose(
    IPC_CHANNELS.applicationsCoverLetterBatchStop,
    noInput,
    coverLetterBatchStatusSchema,
    stopCoverLetterBatch,
  );
  expose(
    IPC_CHANNELS.applicationsCoverLetterBatchStatus,
    noInput,
    coverLetterBatchStatusSchema,
    getCoverLetterBatchStatus,
  );
  expose(
    IPC_CHANNELS.applicationsDryRun,
    z.object({ jobId: z.string().min(1) }),
    applicationDryRunResultSchema,
    (input) => dryRunApplication(input.jobId),
  );
  expose(
    IPC_CHANNELS.applicationsSubmit,
    z.object({ jobId: z.string().min(1) }),
    applicationSubmitResultSchema,
    (input) => submitApplication(input.jobId),
  );
  expose(
    IPC_CHANNELS.applicationsOpenScreenshot,
    z.object({ jobId: z.string().min(1) }),
    applicationScreenshotResultSchema,
    (input) => openApplicationScreenshot(input.jobId),
  );
  expose(IPC_CHANNELS.applicationsList, noInput, applicationListSchema, getApplicationHistory);
  expose(
    IPC_CHANNELS.applicationsRetry,
    z.object({ jobId: z.string().min(1) }),
    applicationRetryResultSchema,
    (input) => retryUnconfirmedApplication(input.jobId),
  );
  expose(
    IPC_CHANNELS.applicationsReconcile,
    z.object({ jobId: z.string().min(1) }),
    applicationReconcileResultSchema,
    (input) => reconcileUnconfirmedApplication(input.jobId),
  );
  expose(
    IPC_CHANNELS.applicationsBatchStart,
    noInput,
    applicationBatchStatusSchema,
    startApplicationBatch,
  );
  expose(
    IPC_CHANNELS.applicationsBatchStop,
    noInput,
    applicationBatchStatusSchema,
    stopApplicationBatch,
  );
  expose(
    IPC_CHANNELS.applicationsBatchStatus,
    noInput,
    applicationBatchStatusSchema,
    getApplicationBatchStatus,
  );

  expose(IPC_CHANNELS.reviewList, noInput, reviewListSchema, getReviewQueue);
  expose(IPC_CHANNELS.reviewAnalyze, reviewAnalyzeInputSchema, reviewItemSchema, (input) =>
    analyzeApplication(input.jobId),
  );
  expose(IPC_CHANNELS.reviewUpdate, reviewUpdateInputSchema, reviewItemSchema, updateReview);

  expose(IPC_CHANNELS.evaluationRun, evaluationRunInputSchema, evaluationSchema, (input) =>
    evaluateJob(input.id),
  );
  expose(IPC_CHANNELS.evaluationRetry, evaluationRetryInputSchema, evaluationSchema, (input) =>
    retryEvaluation(input.id),
  );
  expose(
    IPC_CHANNELS.evaluationStart,
    evaluationStartInputSchema,
    evaluationRunStatusSchema,
    (input) => startEvaluationRun(input.limit),
  );
  expose(IPC_CHANNELS.evaluationStop, noInput, evaluationRunStatusSchema, stopEvaluationRun);
  expose(
    IPC_CHANNELS.evaluationGetStatus,
    noInput,
    evaluationRunStatusSchema,
    getEvaluationRunStatus,
  );

  logger.info('ipc handlers registered', { count: Object.keys(IPC_CHANNELS).length });
}
