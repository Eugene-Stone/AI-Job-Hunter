import type { IpcErrorCode } from '@shared/contracts';

/**
 * Ожидаемая ошибка обработчика IPC: код и безопасный для UI текст.
 * Всё остальное трактуется как INTERNAL_ERROR и не раскрывается renderer'у.
 */
export class HandlerError extends Error {
  readonly code: IpcErrorCode;

  constructor(code: IpcErrorCode, message: string) {
    super(message);
    this.name = 'HandlerError';
    this.code = code;
  }
}
