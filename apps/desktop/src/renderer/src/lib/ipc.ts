import type { IpcResult } from '@shared/contracts';
import { localizeBackendError } from '../i18n';

/** Превращает IPC-результат в значение или бросает ошибку с понятным текстом. */
export async function unwrap<T>(promise: Promise<IpcResult<T>>): Promise<T> {
  const result = await promise;
  if (!result.ok) {
    throw new Error(localizeBackendError(result.error.message));
  }
  return result.data;
}

export function errorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return localizeBackendError(message);
}
