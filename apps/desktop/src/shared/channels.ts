/**
 * Имена IPC-каналов. Модуль не должен импортировать ничего, кроме типов:
 * его использует preload, который работает в sandbox и должен оставаться маленьким.
 */
export const IPC_CHANNELS = {
  appGetInfo: 'app:get-info',
  dbGetHealth: 'db:get-health',
  dashboardGetSummary: 'dashboard:get-summary',
} as const;

export type IpcChannel = (typeof IPC_CHANNELS)[keyof typeof IPC_CHANNELS];
