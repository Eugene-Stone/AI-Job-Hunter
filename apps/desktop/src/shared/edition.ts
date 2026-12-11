/**
 * Редакция приложения задаётся на этапе сборки и не переключается в рантайме.
 * В dev и тестах по умолчанию используется personal.
 */
export const EDITIONS = ['personal', 'production'] as const;

export type AppEdition = (typeof EDITIONS)[number];

declare global {
  // Подставляется electron-vite/vitest через define.
  const __APP_EDITION__: AppEdition | undefined;
}

export const APP_EDITION: AppEdition =
  typeof __APP_EDITION__ === 'undefined' ? 'personal' : __APP_EDITION__;

export const isPersonalEdition = APP_EDITION === 'personal';
export const isProductionEdition = APP_EDITION === 'production';
