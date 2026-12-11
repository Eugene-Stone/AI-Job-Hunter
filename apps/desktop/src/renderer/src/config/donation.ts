/**
 * Реквизиты для доната.
 *
 * В публичном репозитории LOCAL_* пустые. Для релизной сборки значения можно
 * передать через AJH_DONATION_URL и AJH_DONATION_CARD — они подставляются
 * electron-vite только в renderer-бандл и не попадают в Git.
 * Локальные личные значения можно держать в LOCAL_* и не коммитить.
 */
declare const __DONATION_URL__: string | undefined;
declare const __DONATION_CARD__: string | undefined;

const LOCAL_DONATION_URL = '';
const LOCAL_DONATION_CARD = '';

export const DONATION_URL =
  typeof __DONATION_URL__ === 'string' && __DONATION_URL__.length > 0
    ? __DONATION_URL__
    : LOCAL_DONATION_URL;

export const DONATION_CARD =
  typeof __DONATION_CARD__ === 'string' && __DONATION_CARD__.length > 0
    ? __DONATION_CARD__
    : LOCAL_DONATION_CARD;
