import { ipcMain } from 'electron';
import type { ZodType } from 'zod';
import { IPC_CHANNELS } from '@shared/channels';
import {
  appInfoSchema,
  dashboardSummarySchema,
  dbHealthSchema,
  type AppInfo,
  type DashboardSummary,
  type DbHealth,
  type IpcErrorCode,
  type IpcResult,
} from '@shared/contracts';
import { logger } from './logger';

export interface IpcDependencies {
  getAppInfo(): AppInfo;
  getDbHealth(): DbHealth;
  getDashboardSummary(): Promise<DashboardSummary>;
}

function failure<T>(code: IpcErrorCode, message: string): IpcResult<T> {
  return { ok: false, error: { code, message } };
}

/**
 * Оборачивает обработчик: ловит исключения, валидирует ответ схемой и всегда
 * возвращает дискриминированный результат. Renderer никогда не получает
 * «сырое» исключение или stack trace.
 */
function expose<T>(channel: string, schema: ZodType<T>, resolveValue: () => T | Promise<T>): void {
  ipcMain.handle(channel, async (): Promise<IpcResult<T>> => {
    try {
      const value = await resolveValue();
      const parsed = schema.safeParse(value);

      if (!parsed.success) {
        logger.error('ipc response failed validation', {
          channel,
          issues: parsed.error.issues,
        });
        return failure('INTERNAL_ERROR', 'Внутренняя ошибка: неверный формат данных');
      }

      return { ok: true, data: parsed.data };
    } catch (error) {
      logger.error('ipc handler failed', {
        channel,
        error: error instanceof Error ? error.message : String(error),
      });
      return failure('INTERNAL_ERROR', 'Внутренняя ошибка приложения');
    }
  });
}

export function registerIpcHandlers(dependencies: IpcDependencies): void {
  expose(IPC_CHANNELS.appGetInfo, appInfoSchema, () => dependencies.getAppInfo());
  expose(IPC_CHANNELS.dbGetHealth, dbHealthSchema, () => dependencies.getDbHealth());
  expose(IPC_CHANNELS.dashboardGetSummary, dashboardSummarySchema, () =>
    dependencies.getDashboardSummary(),
  );

  logger.info('ipc handlers registered', { count: 3 });
}
