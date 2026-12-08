import { contextBridge, ipcRenderer } from 'electron';
import { IPC_CHANNELS } from '@shared/channels';
import type { DesktopApi } from '@shared/contracts';

/**
 * Единственный мост между renderer и main.
 * Наружу отдаются только конкретные методы — ipcRenderer и Node API недоступны.
 */
const api: DesktopApi = {
  app: {
    getInfo: () => ipcRenderer.invoke(IPC_CHANNELS.appGetInfo),
  },
  db: {
    getHealth: () => ipcRenderer.invoke(IPC_CHANNELS.dbGetHealth),
  },
  dashboard: {
    getSummary: () => ipcRenderer.invoke(IPC_CHANNELS.dashboardGetSummary),
  },
};

contextBridge.exposeInMainWorld('api', api);
