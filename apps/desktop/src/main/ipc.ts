import { ipcMain } from 'electron';
import { z, type ZodType } from 'zod';
import { IPC_CHANNELS } from '@shared/channels';
import {
  aiConnectionResultSchema,
  aiSettingsSaveSchema,
  aiSettingsViewSchema,
  appInfoSchema,
  browserSettingsViewSchema,
  coverLetterSchema,
  coverLetterSaveInputSchema,
  cvActionSchema,
  cvStatusSchema,
  dashboardSummarySchema,
  dbHealthSchema,
  limitSettingsViewSchema,
  openDataDirResultSchema,
  profileSchema,
  sourceCreateSchema,
  sourceDeleteResultSchema,
  sourceDtoSchema,
  sourceIdSchema,
  sourceListSchema,
  sourceReorderSchema,
  sourceTestInputSchema,
  sourceTestResultSchema,
  sourceUpdateSchema,
  type IpcErrorCode,
  type IpcResult,
} from '@shared/contracts';
import { logger } from './logger';
import { getAppInfo } from './services/app-info';
import { getDashboardSummary } from './services/dashboard';
import { getDbHealth } from './services/database';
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
  getLimitSettings,
  openDataDirectory,
  saveAiSettings,
  saveBrowserSettings,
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

class HandlerError extends Error {
  readonly code: IpcErrorCode;

  constructor(code: IpcErrorCode, message: string) {
    super(message);
    this.name = 'HandlerError';
    this.code = code;
  }
}

function failure<T>(code: IpcErrorCode, message: string): IpcResult<T> {
  return { ok: false, error: { code, message } };
}

/**
 * Оборачивает обработчик: валидирует вход и выход Zod-схемами, ловит исключения
 * и всегда возвращает дискриминированный результат. Renderer не получает
 * stack trace или произвольный текст системных ошибок.
 */
function expose<TIn, TOut>(
  channel: string,
  inputSchema: ZodType<TIn>,
  outputSchema: ZodType<TOut>,
  handler: (input: TIn) => TOut | Promise<TOut>,
): void {
  ipcMain.handle(channel, async (_event, rawInput: unknown): Promise<IpcResult<TOut>> => {
    const parsedInput = inputSchema.safeParse(rawInput);
    if (!parsedInput.success) {
      logger.warn('ipc input validation failed', { channel });
      return failure('VALIDATION_ERROR', 'Некорректные данные запроса');
    }

    try {
      const value = await handler(parsedInput.data);
      const parsedOutput = outputSchema.safeParse(value);

      if (!parsedOutput.success) {
        logger.error('ipc response failed validation', {
          channel,
          issues: parsedOutput.error.issues,
        });
        return failure('INTERNAL_ERROR', 'Внутренняя ошибка: неверный формат данных');
      }

      return { ok: true, data: parsedOutput.data };
    } catch (error) {
      if (error instanceof HandlerError) {
        return failure(error.code, error.message);
      }
      logger.error('ipc handler failed', {
        channel,
        error: error instanceof Error ? error.message : String(error),
      });
      return failure('INTERNAL_ERROR', 'Внутренняя ошибка приложения');
    }
  });
}

const noInput = z.undefined();

export function registerIpcHandlers(): void {
  expose(IPC_CHANNELS.appGetInfo, noInput, appInfoSchema, getAppInfo);
  expose(IPC_CHANNELS.appOpenDataDir, noInput, openDataDirResultSchema, openDataDirectory);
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
  expose(IPC_CHANNELS.aiTestConnection, noInput, aiConnectionResultSchema, testAiConnection);

  expose(IPC_CHANNELS.browserGetSettings, noInput, browserSettingsViewSchema, getBrowserSettings);
  expose(
    IPC_CHANNELS.browserSaveSettings,
    browserSettingsViewSchema,
    browserSettingsViewSchema,
    saveBrowserSettings,
  );

  expose(IPC_CHANNELS.limitsGetSettings, noInput, limitSettingsViewSchema, getLimitSettings);
  expose(
    IPC_CHANNELS.limitsSaveSettings,
    limitSettingsViewSchema,
    limitSettingsViewSchema,
    saveLimitSettings,
  );

  logger.info('ipc handlers registered', { count: Object.keys(IPC_CHANNELS).length });
}
