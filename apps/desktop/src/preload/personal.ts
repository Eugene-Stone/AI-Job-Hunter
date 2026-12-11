import { IPC_CHANNELS } from '@shared/channels';
import { ipcRenderer } from 'electron';
import type { PersonalDesktopApi } from '@shared/contracts';

/** Только Personal Edition: отклики и пакетные операции. */
export const personalApi: PersonalDesktopApi = {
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
};
