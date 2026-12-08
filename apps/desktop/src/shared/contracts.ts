import { z } from 'zod';

/**
 * Контракт IPC. Один и тот же модуль используют main (валидация), preload
 * (типы методов) и renderer (тип window.api). Любой новый метод обязан иметь
 * Zod-схему результата.
 */

export const IPC_ERROR_CODES = [
  'VALIDATION_ERROR',
  'NOT_FOUND',
  'UNAVAILABLE',
  'INTERNAL_ERROR',
] as const;

export const ipcErrorSchema = z.object({
  code: z.enum(IPC_ERROR_CODES),
  message: z.string().min(1),
});

export type IpcError = z.infer<typeof ipcErrorSchema>;
export type IpcErrorCode = (typeof IPC_ERROR_CODES)[number];

export type IpcResult<T> = { ok: true; data: T } | { ok: false; error: IpcError };

export const appInfoSchema = z.object({
  name: z.string(),
  version: z.string(),
  electronVersion: z.string(),
  chromeVersion: z.string(),
  nodeVersion: z.string(),
  platform: z.string(),
  arch: z.string(),
  isPackaged: z.boolean(),
  userDataPath: z.string(),
});

export type AppInfo = z.infer<typeof appInfoSchema>;

export const dbHealthSchema = z.object({
  status: z.enum(['ok', 'error']),
  file: z.string(),
  schemaVersion: z.number().int().nonnegative(),
  appliedMigrations: z.array(z.string()),
  message: z.string().optional(),
});

export type DbHealth = z.infer<typeof dbHealthSchema>;

export const dashboardSummarySchema = z.object({
  jobsTotal: z.number().int().nonnegative(),
  reviewPending: z.number().int().nonnegative(),
  applicationsSubmitted: z.number().int().nonnegative(),
  sourcesTotal: z.number().int().nonnegative(),
  sourcesEnabled: z.number().int().nonnegative(),
});

export type DashboardSummary = z.infer<typeof dashboardSummarySchema>;

export interface DesktopApi {
  app: {
    getInfo(): Promise<IpcResult<AppInfo>>;
  };
  db: {
    getHealth(): Promise<IpcResult<DbHealth>>;
  };
  dashboard: {
    getSummary(): Promise<IpcResult<DashboardSummary>>;
  };
}
