import { useSyncExternalStore } from 'react';
import { ru, type MessageKey } from './ru';
import { uk } from './uk';

export { ru, type MessageKey } from './ru';
export { uk } from './uk';

export type Locale = 'uk' | 'ru';

const STORAGE_KEY = 'avh.locale';
const dictionaries = { uk, ru } satisfies Record<Locale, Record<MessageKey, string>>;
const backendErrorKeys: Partial<Record<string, MessageKey>> = {
  'AI-ключ не задан. Укажите его в Настройках.': 'error.aiKeyMissing',
  'Нет включённых источников': 'error.noEnabledSources',
  'Нет включённых источников с реализованным адаптером (сейчас поддерживаются Djinni, DOU, Robota.ua и Work.ua)':
    'error.noSupportedSources',
  'Сканирование уже выполняется': 'error.scanAlreadyRunning',
  'Источник не найден': 'error.sourceNotFound',
  'Источник выключен': 'error.sourceDisabled',
  'Нет включённых источников для входа': 'error.noSourcesForLogin',
  'AI не смог сформировать корректное письмо: ответ получился незавершённым, слишком длинным или не на языке вакансии. Попробуйте ещё раз или измените максимальную длину письма в настройках.':
    'error.coverLetterRejected',
  'Системный браузер нельзя удалить из приложения — удалите его средствами ОС':
    'error.systemBrowserRemove',
};
const listeners = new Set<() => void>();

function isLocale(value: string | null): value is Locale {
  return value === 'uk' || value === 'ru';
}

function readLocale(): Locale {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return isLocale(stored) ? stored : 'uk';
  } catch {
    return 'uk';
  }
}

let locale = readLocale();

export function getLocale(): Locale {
  return locale;
}

export function setLocale(next: Locale): void {
  const changed = locale !== next;
  locale = next;
  document.documentElement.lang = next;

  try {
    window.localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // Keep the selected language for this session if storage is unavailable.
  }

  if (changed) {
    listeners.forEach((listener) => listener());
  }
}

export function useLocale(): Locale {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getLocale,
    getLocale,
  );
}

export function getIntlLocale(): string {
  return locale === 'uk' ? 'uk-UA' : 'ru-RU';
}

export function t(key: MessageKey): string {
  return dictionaries[locale][key];
}

export function localizeBackendError(message: string): string {
  const key = backendErrorKeys[message];
  return key ? t(key) : message;
}
