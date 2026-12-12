/**
 * Реквизиты для доната.
 *
 * Значения приходят только на этапе сборки: из gitignored `.env.local`
 * (AJH_DONATION_URL / AJH_DONATION_CARD) или из переменных окружения.
 * В репозитории и в git-истории реальных значений нет.
 */
declare const __DONATION_URL__: string | undefined;
declare const __DONATION_CARD__: string | undefined;

export const DONATION_URL = typeof __DONATION_URL__ === 'string' ? __DONATION_URL__ : '';
export const DONATION_CARD = typeof __DONATION_CARD__ === 'string' ? __DONATION_CARD__ : '';

export const hasDonationDetails = DONATION_URL.length > 0 || DONATION_CARD.length > 0;
