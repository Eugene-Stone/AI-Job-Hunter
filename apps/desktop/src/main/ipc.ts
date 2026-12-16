import { clipboard } from 'electron';
import { z } from 'zod';
import { IPC_CHANNELS } from '@shared/channels';
import {
  aiConnectionResultSchema,
  aiListModelsInputSchema,
  aiModelsResultSchema,
  aiSettingsSaveSchema,
  aiSettingsViewSchema,
  aiTestConnectionInputSchema,
  appInfoSchema,
  browserOpenInputSchema,
  browserRemoveInputSchema,
  browserSettingsViewSchema,
  browserStatusSchema,
  browserStorageInfoSchema,
  coverLetterSchema,
  copyTextInputSchema,
  copyTextResultSchema,
  coverLetterSaveInputSchema,
  coverLetterBatchStatusSchema,
  coverLetterBatchStartInputSchema,
  coverLetterSettingsViewSchema,
  generateCoverLetterInputSchema,
  generatedCoverLetterSchema,
  saveCoverLetterInputSchema,
  cvActionSchema,
  cvStatusSchema,
  dashboardSummarySchema,
  dataExportResultSchema,
  dataRestoreResultSchema,
  dbHealthSchema,
  detectedAnalysisSchema,
  evaluationRetryInputSchema,
  availabilityStartInputSchema,
  availabilityStatusSchema,
  evaluationRunInputSchema,
  evaluationRunStatusSchema,
  evaluationSchema,
  evaluationStartInputSchema,
  evaluationSettingsViewSchema,
  jobDetailSchema,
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
  vacancyMarkAppliedResultSchema,
} from '@shared/contracts';
import { HandlerError } from './errors';
import { logger } from './logger';
import { getAppInfo } from './services/app-info';
import { exportUserData, prepareRestoreFromZip } from './services/backup';
import { exportDiagnostics } from './services/diagnostics';
import { generateCoverLetterForJob, saveGeneratedCoverLetter } from './services/cover-letter';
import {
  getCoverLetterBatchStatus,
  startCoverLetterBatch,
  stopCoverLetterBatch,
} from './services/cover-letter-batch';
import { analyzeApplication } from './services/form-analysis';
import {
  closeBrowser,
  getBrowserStatus,
  getBrowserStorageInfo,
  installBrowser,
  openBrowser,
  openBrowserFolder,
  openFirstSourceInBrowser,
  removeBrowser,
  syncBrowserShortcut,
} from './services/browser';
import {
  getAvailabilityStatus,
  startAvailabilityCheck,
  stopAvailabilityCheck,
} from './services/availability';
import { getDashboardSummary } from './services/dashboard';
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
  getCoverLetterSettings,
  listAiModels,
  getEvaluationSettings,
  openExternalUrl,
  getLimitSettings,
  openDataDirectory,
  saveAiSettings,
  saveBrowserSettings,
  saveCoverLetterSettings,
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
  markVacancyApplied,
  openVacancy,
} from './services/vacancies';

import { expose, noInput } from './ipc-shared';

export async function registerIpcHandlers(): Promise<void> {
  expose(IPC_CHANNELS.appGetInfo, noInput, appInfoSchema, getAppInfo);
  expose(IPC_CHANNELS.appOpenDataDir, noInput, openDataDirResultSchema, openDataDirectory);
  expose(IPC_CHANNELS.appOpenExternal, openExternalInputSchema, openDataDirResultSchema, (input) =>
    openExternalUrl(input.url),
  );
  expose(IPC_CHANNELS.appCopyText, copyTextInputSchema, copyTextResultSchema, (input) => {
    clipboard.writeText(input.text);
    return { copied: true };
  });
  expose(IPC_CHANNELS.appExportData, noInput, dataExportResultSchema, exportUserData);
  expose(IPC_CHANNELS.appExportDiagnostics, noInput, dataExportResultSchema, exportDiagnostics);
  expose(IPC_CHANNELS.appRestoreData, noInput, dataRestoreResultSchema, prepareRestoreFromZip);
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
  expose(
    IPC_CHANNELS.aiTestConnection,
    aiTestConnectionInputSchema,
    aiConnectionResultSchema,
    (input) => testAiConnection(input),
  );
  expose(IPC_CHANNELS.aiListModels, aiListModelsInputSchema, aiModelsResultSchema, listAiModels);

  expose(IPC_CHANNELS.browserGetSettings, noInput, browserSettingsViewSchema, getBrowserSettings);
  expose(
    IPC_CHANNELS.browserSaveSettings,
    browserSettingsViewSchema,
    browserSettingsViewSchema,
    async (input) => {
      const saved = await saveBrowserSettings(input);
      await syncBrowserShortcut();
      return saved;
    },
  );
  expose(IPC_CHANNELS.browserGetStatus, noInput, browserStatusSchema, getBrowserStatus);
  expose(IPC_CHANNELS.browserInstall, noInput, browserStatusSchema, installBrowser);
  expose(IPC_CHANNELS.browserOpen, browserOpenInputSchema, browserStatusSchema, (input) =>
    openBrowser(input.url),
  );
  expose(IPC_CHANNELS.browserOpenFirst, noInput, browserStatusSchema, openFirstSourceInBrowser);
  expose(IPC_CHANNELS.browserClose, noInput, browserStatusSchema, closeBrowser);
  expose(IPC_CHANNELS.browserOpenFolder, noInput, openDataDirResultSchema, openBrowserFolder);
  expose(
    IPC_CHANNELS.browserGetStorageInfo,
    noInput,
    browserStorageInfoSchema,
    getBrowserStorageInfo,
  );
  expose(IPC_CHANNELS.browserRemove, browserRemoveInputSchema, browserStatusSchema, (input) =>
    removeBrowser(input.deleteProfile),
  );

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
  expose(IPC_CHANNELS.vacanciesAnalyzeForm, vacancyIdSchema, detectedAnalysisSchema, (input) =>
    analyzeApplication(input.id),
  );
  expose(
    IPC_CHANNELS.vacanciesMarkApplied,
    vacancyIdSchema,
    vacancyMarkAppliedResultSchema,
    (input) => markVacancyApplied(input.id),
  );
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
    coverLetterBatchStartInputSchema,
    coverLetterBatchStatusSchema,
    (input) => startCoverLetterBatch(input.language, input.scope),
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
    IPC_CHANNELS.applicationsCoverLetterGetSettings,
    noInput,
    coverLetterSettingsViewSchema,
    getCoverLetterSettings,
  );
  expose(
    IPC_CHANNELS.applicationsCoverLetterSaveSettings,
    coverLetterSettingsViewSchema,
    coverLetterSettingsViewSchema,
    saveCoverLetterSettings,
  );

  expose(
    IPC_CHANNELS.availabilityStart,
    availabilityStartInputSchema,
    availabilityStatusSchema,
    (input) => startAvailabilityCheck(input.limit, { onlyUnchecked: input.onlyUnchecked === true }),
  );
  expose(IPC_CHANNELS.availabilityStop, noInput, availabilityStatusSchema, stopAvailabilityCheck);
  expose(
    IPC_CHANNELS.availabilityGetStatus,
    noInput,
    availabilityStatusSchema,
    getAvailabilityStatus,
  );

  expose(IPC_CHANNELS.evaluationRun, evaluationRunInputSchema, evaluationSchema, (input) =>
    evaluateJob(input.id, input.locale),
  );
  expose(IPC_CHANNELS.evaluationRetry, evaluationRetryInputSchema, evaluationSchema, (input) =>
    retryEvaluation(input.id, input.locale),
  );
  expose(
    IPC_CHANNELS.evaluationStart,
    evaluationStartInputSchema,
    evaluationRunStatusSchema,
    (input) => startEvaluationRun(input.limit, input.scope, input.repeat, input.locale),
  );
  expose(IPC_CHANNELS.evaluationStop, noInput, evaluationRunStatusSchema, stopEvaluationRun);
  expose(
    IPC_CHANNELS.evaluationGetStatus,
    noInput,
    evaluationRunStatusSchema,
    getEvaluationRunStatus,
  );

  if (__APP_EDITION__ === 'personal') {
    const { registerPersonalIpcHandlers } = await import('./ipc-personal');
    registerPersonalIpcHandlers();
  }

  logger.info('ipc handlers registered', { count: Object.keys(IPC_CHANNELS).length });
}
