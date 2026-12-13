import { ipcMain } from 'electron';
import { z, type ZodType } from 'zod';
import { BrowserError } from '@ai-vacancy-hunter/browser';
import type { IpcErrorCode, IpcResult } from '@shared/contracts';
import { HandlerError } from './errors';
import { logger } from './logger';

export function failure<T>(code: IpcErrorCode, message: string): IpcResult<T> {
  return { ok: false, error: { code, message } };
}

/**
 * Оборачивает обработчик: валидирует вход и выход Zod-схемами, ловит исключения
 * и всегда возвращает дискриминированный результат. Renderer не получает
 * stack trace или произвольный текст системных ошибок.
 */
export function expose<TIn, TOut>(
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
      if (error instanceof BrowserError) {
        return failure('UNAVAILABLE', error.message);
      }
      logger.error('ipc handler failed', {
        channel,
        error: error instanceof Error ? error.message : String(error),
      });
      return failure('INTERNAL_ERROR', 'Внутренняя ошибка приложения');
    }
  });
}

export const noInput = z.undefined();
