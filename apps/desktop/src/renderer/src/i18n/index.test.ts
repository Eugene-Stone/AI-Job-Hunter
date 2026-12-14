import { describe, expect, it } from 'vitest';
import { errorMessage, unwrap } from '../lib/ipc';
import { getLocale, localizeBackendError, setLocale, t } from './index';
import { ru } from './ru';
import { uk } from './uk';

describe('interface localization', () => {
  it('defaults to Ukrainian when no saved preference exists', () => {
    expect(getLocale()).toBe('uk');
  });

  it('provides a Ukrainian translation for every Russian message key', () => {
    expect(Object.keys(uk).sort()).toEqual(Object.keys(ru).sort());
  });

  it('switches translations and persists the selected language', () => {
    setLocale('ru');
    expect(t('nav.dashboard')).toBe('Обзор');
    expect(window.localStorage.getItem('avh.locale')).toBe('ru');

    setLocale('uk');
    expect(t('nav.dashboard')).toBe('Огляд');
    expect(window.localStorage.getItem('avh.locale')).toBe('uk');
  });

  it('localizes AI configuration errors from the main process', async () => {
    const message = 'AI-ключ не задан. Укажите его в Настройках.';
    const localizedMessage = 'AI-ключ не задано. Вкажіть його в налаштуваннях.';

    setLocale('uk');
    expect(localizeBackendError(message)).toBe(localizedMessage);
    expect(errorMessage(new Error(message))).toBe(localizedMessage);
    await expect(
      unwrap(
        Promise.resolve({
          ok: false as const,
          error: { code: 'UNAVAILABLE' as const, message },
        }),
      ),
    ).rejects.toThrow(localizedMessage);

    setLocale('ru');
    expect(localizeBackendError(message)).toBe(message);
    expect(errorMessage(new Error(message))).toBe(message);
  });
});
