import { useEffect, useState } from 'react';
import type { IpcResult } from '@shared/contracts';

export type AsyncState<T> =
  { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; data: T };

/**
 * Загружает данные один раз при монтировании. Все ошибки IPC уже приходят
 * как данные ({ ok: false }), поэтому отдельная обработка исключений нужна
 * только на случай сбоя самого моста.
 */
export function useIpcData<T>(load: () => Promise<IpcResult<T>>, refreshKey = 0): AsyncState<T> {
  const [state, setState] = useState<AsyncState<T>>({ status: 'loading' });

  useEffect(() => {
    // refreshKey — явный триггер повторной загрузки; в логике не участвует.
    void refreshKey;
    let active = true;

    load()
      .then((result) => {
        if (!active) return;
        if (result.ok) {
          setState({ status: 'ready', data: result.data });
        } else {
          setState({ status: 'error', message: result.error.message });
        }
      })
      .catch((error: unknown) => {
        if (!active) return;
        setState({
          status: 'error',
          message: error instanceof Error ? error.message : String(error),
        });
      });

    return () => {
      active = false;
    };
  }, [load, refreshKey]);

  return state;
}
