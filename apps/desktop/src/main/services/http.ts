import { net } from 'electron';
import type { FetchPage } from '@ai-vacancy-hunter/source-adapters';

export const USER_AGENT = 'AI Vacancy Hunter/0.1 (local desktop app)';

/** Единый HTTP-клиент для сбора данных: фиксированный UA, без маскировки. */
export const fetchPage: FetchPage = async (url, options) => {
  const response = await net.fetch(url, {
    redirect: 'follow',
    method: options?.method ?? 'GET',
    headers: {
      Accept: 'text/html,application/xhtml+xml',
      'User-Agent': USER_AGENT,
      ...(options?.headers ?? {}),
    },
    ...(options?.body ? { body: options.body } : {}),
    ...(options?.signal ? { signal: options.signal } : {}),
  });

  return {
    status: response.status,
    url: response.url || url,
    body: await response.text(),
  };
};
