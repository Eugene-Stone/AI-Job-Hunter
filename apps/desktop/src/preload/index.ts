import { IPC_CHANNELS } from '@shared/channels';
import { contextBridge, ipcRenderer } from 'electron';
import type { DesktopApi } from '@shared/contracts';

/**
 * Единственный мост между renderer и main.
 * Наружу отдаются только конкретные методы — ipcRenderer и Node API недоступны.
 */
const api: DesktopApi = {
  app: {
    getInfo: () => ipcRenderer.invoke(IPC_CHANNELS.appGetInfo),
    openDataDir: () => ipcRenderer.invoke(IPC_CHANNELS.appOpenDataDir),
    openExternal: (url) => ipcRenderer.invoke(IPC_CHANNELS.appOpenExternal, { url }),
    copyText: (text) => ipcRenderer.invoke(IPC_CHANNELS.appCopyText, { text }),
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
    testConnection: () => ipcRenderer.invoke(IPC_CHANNELS.aiTestConnection),
    listModels: (input) => ipcRenderer.invoke(IPC_CHANNELS.aiListModels, input),
  },
  browser: {
    getSettings: () => ipcRenderer.invoke(IPC_CHANNELS.browserGetSettings),
    saveSettings: (input) => ipcRenderer.invoke(IPC_CHANNELS.browserSaveSettings, input),
    getStatus: () => ipcRenderer.invoke(IPC_CHANNELS.browserGetStatus),
    install: () => ipcRenderer.invoke(IPC_CHANNELS.browserInstall),
    open: (url) => ipcRenderer.invoke(IPC_CHANNELS.browserOpen, { url }),
    openFirst: () => ipcRenderer.invoke(IPC_CHANNELS.browserOpenFirst),
    close: () => ipcRenderer.invoke(IPC_CHANNELS.browserClose),
  },
  applications: {
    check: (jobId) => ipcRenderer.invoke(IPC_CHANNELS.applicationsCheck, { jobId }),
    dryRun: (jobId) => ipcRenderer.invoke(IPC_CHANNELS.applicationsDryRun, { jobId }),
    generateCoverLetter: (jobId, language) =>
      ipcRenderer.invoke(IPC_CHANNELS.applicationsGenerateCoverLetter, { jobId, language }),
    coverLetterBatchStart: () => ipcRenderer.invoke(IPC_CHANNELS.applicationsCoverLetterBatchStart),
    coverLetterBatchStop: () => ipcRenderer.invoke(IPC_CHANNELS.applicationsCoverLetterBatchStop),
    coverLetterBatchStatus: () =>
      ipcRenderer.invoke(IPC_CHANNELS.applicationsCoverLetterBatchStatus),
    saveCoverLetter: (jobId, text) =>
      ipcRenderer.invoke(IPC_CHANNELS.applicationsSaveCoverLetter, { jobId, text }),
    submit: (jobId) => ipcRenderer.invoke(IPC_CHANNELS.applicationsSubmit, { jobId }),
    list: () => ipcRenderer.invoke(IPC_CHANNELS.applicationsList),
    retry: (jobId) => ipcRenderer.invoke(IPC_CHANNELS.applicationsRetry, { jobId }),
    reconcile: (jobId) => ipcRenderer.invoke(IPC_CHANNELS.applicationsReconcile, { jobId }),
    batchStart: () => ipcRenderer.invoke(IPC_CHANNELS.applicationsBatchStart),
    batchStop: () => ipcRenderer.invoke(IPC_CHANNELS.applicationsBatchStop),
    batchStatus: () => ipcRenderer.invoke(IPC_CHANNELS.applicationsBatchStatus),
    openScreenshot: (jobId) =>
      ipcRenderer.invoke(IPC_CHANNELS.applicationsOpenScreenshot, { jobId }),
  },
  availability: {
    start: (limit) => ipcRenderer.invoke(IPC_CHANNELS.availabilityStart, limit ? { limit } : {}),
    stop: () => ipcRenderer.invoke(IPC_CHANNELS.availabilityStop),
    getStatus: () => ipcRenderer.invoke(IPC_CHANNELS.availabilityGetStatus),
  },
  review: {
    list: () => ipcRenderer.invoke(IPC_CHANNELS.reviewList),
    analyze: (jobId) => ipcRenderer.invoke(IPC_CHANNELS.reviewAnalyze, { jobId }),
    update: (input) => ipcRenderer.invoke(IPC_CHANNELS.reviewUpdate, input),
  },
  evaluation: {
    run: (id) => ipcRenderer.invoke(IPC_CHANNELS.evaluationRun, { id }),
    retry: (id) => ipcRenderer.invoke(IPC_CHANNELS.evaluationRetry, { id }),
    start: (limit) => ipcRenderer.invoke(IPC_CHANNELS.evaluationStart, limit ? { limit } : {}),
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
  },
};

contextBridge.exposeInMainWorld('api', api);
