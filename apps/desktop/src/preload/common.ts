import { IPC_CHANNELS } from '@shared/channels';
import { ipcRenderer } from 'electron';
import type { CommonDesktopApi } from '@shared/contracts';

/** Общие методы, доступные в обеих редакциях. */
export const commonApi: CommonDesktopApi = {
  app: {
    getInfo: () => ipcRenderer.invoke(IPC_CHANNELS.appGetInfo),
    openDataDir: () => ipcRenderer.invoke(IPC_CHANNELS.appOpenDataDir),
    openExternal: (url) => ipcRenderer.invoke(IPC_CHANNELS.appOpenExternal, { url }),
    copyText: (text) => ipcRenderer.invoke(IPC_CHANNELS.appCopyText, { text }),
    exportData: () => ipcRenderer.invoke(IPC_CHANNELS.appExportData),
    exportDiagnostics: () => ipcRenderer.invoke(IPC_CHANNELS.appExportDiagnostics),
    restoreData: () => ipcRenderer.invoke(IPC_CHANNELS.appRestoreData),
  },
  db: {
    getHealth: () => ipcRenderer.invoke(IPC_CHANNELS.dbGetHealth),
  },
  dashboard: {
    getSummary: () => ipcRenderer.invoke(IPC_CHANNELS.dashboardGetSummary),
  },
  sources: {
    list: () => ipcRenderer.invoke(IPC_CHANNELS.sourcesList),
    create: (input) => ipcRenderer.invoke(IPC_CHANNELS.sourcesCreate, input),
    update: (input) => ipcRenderer.invoke(IPC_CHANNELS.sourcesUpdate, input),
    remove: (id) => ipcRenderer.invoke(IPC_CHANNELS.sourcesDelete, { id }),
    reorder: (ids) => ipcRenderer.invoke(IPC_CHANNELS.sourcesReorder, { ids }),
    testUrl: (url) => ipcRenderer.invoke(IPC_CHANNELS.sourcesTestUrl, { url }),
  },
  profile: {
    get: () => ipcRenderer.invoke(IPC_CHANNELS.profileGet),
    save: (profile) => ipcRenderer.invoke(IPC_CHANNELS.profileSave, profile),
  },
  documents: {
    getCv: () => ipcRenderer.invoke(IPC_CHANNELS.documentsGetCv),
    pickCv: () => ipcRenderer.invoke(IPC_CHANNELS.documentsPickCv),
    removeCv: () => ipcRenderer.invoke(IPC_CHANNELS.documentsRemoveCv),
    getCoverLetter: () => ipcRenderer.invoke(IPC_CHANNELS.documentsGetCoverLetter),
    saveCoverLetter: (text) => ipcRenderer.invoke(IPC_CHANNELS.documentsSaveCoverLetter, { text }),
  },
  ai: {
    getSettings: () => ipcRenderer.invoke(IPC_CHANNELS.aiGetSettings),
    saveSettings: (input) => ipcRenderer.invoke(IPC_CHANNELS.aiSaveSettings, input),
    testConnection: (input) => ipcRenderer.invoke(IPC_CHANNELS.aiTestConnection, input ?? {}),
    listModels: (input) => ipcRenderer.invoke(IPC_CHANNELS.aiListModels, input ?? { baseUrl: '' }),
  },
  browser: {
    getSettings: () => ipcRenderer.invoke(IPC_CHANNELS.browserGetSettings),
    saveSettings: (input) => ipcRenderer.invoke(IPC_CHANNELS.browserSaveSettings, input),
    getStatus: () => ipcRenderer.invoke(IPC_CHANNELS.browserGetStatus),
    install: () => ipcRenderer.invoke(IPC_CHANNELS.browserInstall),
    open: (url) => ipcRenderer.invoke(IPC_CHANNELS.browserOpen, { url }),
    openFirst: () => ipcRenderer.invoke(IPC_CHANNELS.browserOpenFirst),
    close: () => ipcRenderer.invoke(IPC_CHANNELS.browserClose),
    openFolder: () => ipcRenderer.invoke(IPC_CHANNELS.browserOpenFolder),
    getStorageInfo: () => ipcRenderer.invoke(IPC_CHANNELS.browserGetStorageInfo),
    remove: (deleteProfile) => ipcRenderer.invoke(IPC_CHANNELS.browserRemove, { deleteProfile }),
  },
  coverLetters: {
    generate: (jobId, language) =>
      ipcRenderer.invoke(IPC_CHANNELS.applicationsGenerateCoverLetter, { jobId, language }),
    save: (jobId, text) =>
      ipcRenderer.invoke(IPC_CHANNELS.applicationsSaveCoverLetter, { jobId, text }),
    batchStart: (language, scope) =>
      ipcRenderer.invoke(IPC_CHANNELS.applicationsCoverLetterBatchStart, {
        language: language ?? 'auto',
        scope: scope ?? 'all',
      }),
    batchStop: () => ipcRenderer.invoke(IPC_CHANNELS.applicationsCoverLetterBatchStop),
    batchStatus: () => ipcRenderer.invoke(IPC_CHANNELS.applicationsCoverLetterBatchStatus),
    getSettings: () => ipcRenderer.invoke(IPC_CHANNELS.applicationsCoverLetterGetSettings),
    saveSettings: (input) =>
      ipcRenderer.invoke(IPC_CHANNELS.applicationsCoverLetterSaveSettings, input),
  },
  availability: {
    start: (limit, onlyUnchecked) =>
      ipcRenderer.invoke(IPC_CHANNELS.availabilityStart, {
        ...(limit ? { limit } : {}),
        ...(onlyUnchecked ? { onlyUnchecked: true } : {}),
      }),
    stop: () => ipcRenderer.invoke(IPC_CHANNELS.availabilityStop),
    getStatus: () => ipcRenderer.invoke(IPC_CHANNELS.availabilityGetStatus),
  },
  evaluation: {
    run: (id, locale) =>
      ipcRenderer.invoke(IPC_CHANNELS.evaluationRun, {
        id,
        ...(locale ? { locale } : {}),
      }),
    retry: (id, locale) =>
      ipcRenderer.invoke(IPC_CHANNELS.evaluationRetry, {
        id,
        ...(locale ? { locale } : {}),
      }),
    start: (limit, scope, repeat, locale) =>
      ipcRenderer.invoke(IPC_CHANNELS.evaluationStart, {
        ...(limit ? { limit } : {}),
        ...(scope ? { scope } : {}),
        ...(repeat ? { repeat: true } : {}),
        ...(locale ? { locale } : {}),
      }),
    stop: () => ipcRenderer.invoke(IPC_CHANNELS.evaluationStop),
    getStatus: () => ipcRenderer.invoke(IPC_CHANNELS.evaluationGetStatus),
    getSettings: () => ipcRenderer.invoke(IPC_CHANNELS.settingsEvaluationGet),
    saveSettings: (input) => ipcRenderer.invoke(IPC_CHANNELS.settingsEvaluationSave, input),
  },
  limits: {
    getSettings: () => ipcRenderer.invoke(IPC_CHANNELS.limitsGetSettings),
    saveSettings: (input) => ipcRenderer.invoke(IPC_CHANNELS.limitsSaveSettings, input),
  },
  scan: {
    startAll: () => ipcRenderer.invoke(IPC_CHANNELS.scanStartAll),
    startSource: (sourceId) => ipcRenderer.invoke(IPC_CHANNELS.scanStartSource, { sourceId }),
    stop: () => ipcRenderer.invoke(IPC_CHANNELS.scanStop),
    getStatus: () => ipcRenderer.invoke(IPC_CHANNELS.scanGetStatus),
  },
  vacancies: {
    list: (filters) => ipcRenderer.invoke(IPC_CHANNELS.vacanciesList, filters),
    get: (id) => ipcRenderer.invoke(IPC_CHANNELS.vacanciesGet, { id }),
    open: (id) => ipcRenderer.invoke(IPC_CHANNELS.vacanciesOpen, { id }),
    clearHistory: () => ipcRenderer.invoke(IPC_CHANNELS.vacanciesClear),
    exclude: (id) => ipcRenderer.invoke(IPC_CHANNELS.vacanciesExclude, { id }),
    analyzeForm: (id) => ipcRenderer.invoke(IPC_CHANNELS.vacanciesAnalyzeForm, { id }),
    markApplied: (id) => ipcRenderer.invoke(IPC_CHANNELS.vacanciesMarkApplied, { id }),
  },
};
