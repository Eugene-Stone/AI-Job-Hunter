import { IPC_CHANNELS } from '@shared/channels';
import { ipcRenderer } from 'electron';
import type { PersonalDesktopApi } from '@shared/contracts';

/** Только Personal Edition: отклики и пакетные операции. */
export const personalApi: PersonalDesktopApi = {
  applications: {
    check: (jobId) => ipcRenderer.invoke(IPC_CHANNELS.applicationsCheck, { jobId }),
    dryRun: (jobId) => ipcRenderer.invoke(IPC_CHANNELS.applicationsDryRun, { jobId }),
    submit: (jobId) => ipcRenderer.invoke(IPC_CHANNELS.applicationsSubmit, { jobId }),
    list: () => ipcRenderer.invoke(IPC_CHANNELS.applicationsList),
    retry: (jobId) => ipcRenderer.invoke(IPC_CHANNELS.applicationsRetry, { jobId }),
    reconcile: (jobId) => ipcRenderer.invoke(IPC_CHANNELS.applicationsReconcile, { jobId }),
    batchStart: (limit, aiApprovedOnly) =>
      ipcRenderer.invoke(IPC_CHANNELS.applicationsBatchStart, {
        ...(limit === undefined ? {} : { limit }),
        ...(aiApprovedOnly ? { aiApprovedOnly: true } : {}),
      }),
    batchStop: () => ipcRenderer.invoke(IPC_CHANNELS.applicationsBatchStop),
    batchStatus: () => ipcRenderer.invoke(IPC_CHANNELS.applicationsBatchStatus),
    openScreenshot: (jobId) =>
      ipcRenderer.invoke(IPC_CHANNELS.applicationsOpenScreenshot, { jobId }),
  },
};
