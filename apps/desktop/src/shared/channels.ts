/**
 * Имена IPC-каналов. Модуль не должен импортировать ничего, кроме типов:
 * его использует preload, который работает в sandbox и должен оставаться маленьким.
 */
export const IPC_CHANNELS = {
  appGetInfo: 'app:get-info',
  appOpenDataDir: 'app:open-data-dir',
  appOpenExternal: 'app:open-external',
  appCopyText: 'app:copy-text',
  appExportData: 'app:export-data',
  appExportDiagnostics: 'app:export-diagnostics',
  appRestoreData: 'app:restore-data',
  dbGetHealth: 'db:get-health',
  dashboardGetSummary: 'dashboard:get-summary',

  sourcesList: 'sources:list',
  sourcesCreate: 'sources:create',
  sourcesUpdate: 'sources:update',
  sourcesDelete: 'sources:delete',
  sourcesReorder: 'sources:reorder',
  sourcesTestUrl: 'sources:test-url',

  profileGet: 'profile:get',
  profileSave: 'profile:save',

  documentsGetCv: 'documents:get-cv',
  documentsPickCv: 'documents:pick-cv',
  documentsRemoveCv: 'documents:remove-cv',
  documentsGetCoverLetter: 'documents:get-cover-letter',
  documentsSaveCoverLetter: 'documents:save-cover-letter',

  aiGetSettings: 'ai:get-settings',
  aiSaveSettings: 'ai:save-settings',
  aiTestConnection: 'ai:test-connection',
  aiListModels: 'ai:list-models',

  browserGetSettings: 'browser:get-settings',
  browserSaveSettings: 'browser:save-settings',
  browserGetStatus: 'browser:get-status',
  browserInstall: 'browser:install',
  browserOpen: 'browser:open',
  browserOpenFirst: 'browser:open-first',
  browserClose: 'browser:close',
  browserOpenFolder: 'browser:open-folder',
  browserGetStorageInfo: 'browser:get-storage-info',
  browserRemove: 'browser:remove',

  limitsGetSettings: 'limits:get-settings',
  limitsSaveSettings: 'limits:save-settings',

  scanStartAll: 'scan:start-all',
  scanStartSource: 'scan:start-source',
  scanStop: 'scan:stop',
  scanGetStatus: 'scan:get-status',

  vacanciesList: 'vacancies:list',
  vacanciesGet: 'vacancies:get',
  vacanciesOpen: 'vacancies:open',
  vacanciesClear: 'vacancies:clear',
  vacanciesExclude: 'vacancies:exclude',
  vacanciesAnalyzeForm: 'vacancies:analyze-form',
  vacanciesMarkApplied: 'vacancies:mark-applied',
  applicationsCheck: 'applications:check',
  applicationsDryRun: 'applications:dryRun',
  applicationsGenerateCoverLetter: 'applications:generate-cover-letter',
  applicationsCoverLetterBatchStart: 'applications:coverLetterBatchStart',
  applicationsCoverLetterBatchStop: 'applications:coverLetterBatchStop',
  applicationsCoverLetterBatchStatus: 'applications:coverLetterBatchStatus',
  applicationsCoverLetterGetSettings: 'applications:coverLetterGetSettings',
  applicationsCoverLetterSaveSettings: 'applications:coverLetterSaveSettings',
  applicationsSaveCoverLetter: 'applications:save-cover-letter',
  applicationsSubmit: 'applications:submit',
  applicationsList: 'applications:list',
  applicationsRetry: 'applications:retry',
  applicationsReconcile: 'applications:reconcile',
  applicationsBatchStart: 'applications:batchStart',
  applicationsBatchStop: 'applications:batchStop',
  applicationsBatchStatus: 'applications:batchStatus',
  applicationsOpenScreenshot: 'applications:openScreenshot',

  availabilityStart: 'availability:start',
  availabilityStop: 'availability:stop',
  availabilityGetStatus: 'availability:get-status',

  evaluationRun: 'evaluation:run',
  evaluationStart: 'evaluation:start',
  evaluationRetry: 'evaluation:retry',
  evaluationStop: 'evaluation:stop',
  evaluationGetStatus: 'evaluation:get-status',
  settingsEvaluationGet: 'settings:evaluation-get',
  settingsEvaluationSave: 'settings:evaluation-save',
} as const;

export type IpcChannel = (typeof IPC_CHANNELS)[keyof typeof IPC_CHANNELS];
