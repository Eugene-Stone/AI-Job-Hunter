import { describe, expect, it } from 'vitest';
import { errorMessage, unwrap } from '../lib/ipc';
import { en, getIntlLocale, getLocale, localizeBackendError, ru, setLocale, t, uk } from './index';

const CYRILLIC = /[А-Яа-яЁёІіЇїЄєҐґ]/;
const AUTONYM_KEYS = new Set([
  'settings.appearance.language.uk',
  'settings.appearance.language.ru',
]);

describe('interface localization', () => {
  it('defaults to Ukrainian when no saved preference exists', () => {
    expect(getLocale()).toBe('uk');
  });

  it('provides Ukrainian and English translations for every Russian message key', () => {
    const ruKeys = Object.keys(ru).sort();
    expect(Object.keys(uk).sort()).toEqual(ruKeys);
    expect(Object.keys(en).sort()).toEqual(ruKeys);
  });

  it('has non-empty English translations without accidental Cyrillic leaks', () => {
    for (const [key, value] of Object.entries(en)) {
      expect(value.trim().length, `Empty translation for ${key}`).toBeGreaterThan(0);
      if (!AUTONYM_KEYS.has(key)) {
        expect(CYRILLIC.test(value), `Unexpected Cyrillic in en[${key}]: ${value}`).toBe(false);
      }
    }
  });

  it('switches translations across uk, ru, and en and persists the selected language', () => {
    setLocale('ru');
    expect(t('nav.dashboard')).toBe('Обзор');
    expect(getIntlLocale()).toBe('ru-RU');
    expect(window.localStorage.getItem('avh.locale')).toBe('ru');

    setLocale('en');
    expect(t('nav.dashboard')).toBe('Overview');
    expect(getIntlLocale()).toBe('en-US');
    expect(window.localStorage.getItem('avh.locale')).toBe('en');

    setLocale('uk');
    expect(t('nav.dashboard')).toBe('Огляд');
    expect(getIntlLocale()).toBe('uk-UA');
    expect(window.localStorage.getItem('avh.locale')).toBe('uk');
  });

  it('localizes backend errors across all supported languages', async () => {
    const message = 'AI-ключ не задан. Укажите его в Настройках.';
    const ukMessage = 'AI-ключ не задано. Вкажіть його в налаштуваннях.';
    const enMessage = 'AI API key is not configured. Specify it in Settings.';

    setLocale('uk');
    expect(localizeBackendError(message)).toBe(ukMessage);
    expect(errorMessage(new Error(message))).toBe(ukMessage);
    await expect(
      unwrap(
        Promise.resolve({
          ok: false as const,
          error: { code: 'UNAVAILABLE' as const, message },
        }),
      ),
    ).rejects.toThrow(ukMessage);

    setLocale('en');
    expect(localizeBackendError(message)).toBe(enMessage);
    expect(errorMessage(new Error(message))).toBe(enMessage);

    setLocale('ru');
    expect(localizeBackendError(message)).toBe(message);
    expect(errorMessage(new Error(message))).toBe(message);
  });
});
