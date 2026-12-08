import type { IpcResult } from '@shared/contracts';

/** Превращает IPC-результат в значение или бросает ошибку с понятным текстом. */
export async function unwrap<T>(promise: Promise<IpcResult<T>>): Promise<T> {
  const result = await promise;
  if (!result.ok) {
    throw new Error(result.error.message);
  }
  return result.data;
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
