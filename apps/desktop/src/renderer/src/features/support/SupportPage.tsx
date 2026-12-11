import { useState } from 'react';
import type { ReactElement } from 'react';
import { PageHeader } from '@/components/PageHeader';
import { DONATION_CARD, DONATION_URL } from '@/config/donation';
import { t } from '@/i18n';
import { errorMessage, unwrap } from '@/lib/ipc';

function HeartIcon(): ReactElement {
  return (
    <svg
      width="28"
      height="28"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z" />
    </svg>
  );
}

function formatCardNumber(value: string): string {
  return value.replace(/(\d{4})(?=\d)/g, '$1 ');
}

export function SupportPage(): ReactElement {
  const [error, setError] = useState('');
  const [cardCopied, setCardCopied] = useState(false);

  const openDonation = async (): Promise<void> => {
    if (!DONATION_URL) return;
    setError('');
    try {
      const result = await unwrap(window.api.app.openExternal(DONATION_URL));
      if (!result.opened) setError(result.message ?? t('common.error'));
    } catch (caught) {
      setError(errorMessage(caught));
    }
  };

  const copyCard = async (): Promise<void> => {
    if (!DONATION_CARD) return;
    setError('');
    try {
      const result = await unwrap(window.api.app.copyText(DONATION_CARD));
      if (result.copied) {
        setCardCopied(true);
        window.setTimeout(() => setCardCopied(false), 1600);
      }
    } catch (caught) {
      setError(errorMessage(caught));
    }
  };

  return (
    <div className="page-stack">
      <PageHeader title={t('support.title')} subtitle={t('support.subtitle')} />

      <section className="panel support-card">
        <div className="support-card__icon">
          <HeartIcon />
        </div>
        <h2 className="support-card__title">{t('support.heading')}</h2>
        <p className="muted">{t('support.intro')}</p>
        <p className="muted">{t('support.purpose')}</p>

        <div className="support-card__box">
          <h3 className="support-card__box-title">{t('support.boxTitle')}</h3>
          <p className="muted-small">{t('support.boxHint')}</p>
          <button
            type="button"
            className="button button--primary support-card__button"
            onClick={() => void openDonation()}
            disabled={!DONATION_URL}
          >
            {DONATION_URL ? t('support.open') : t('support.pending')}
          </button>
          {!DONATION_URL ? <p className="muted-small">{t('support.linkPending')}</p> : null}

          {DONATION_CARD ? (
            <div className="support-card__card">
              <span className="field__label">{t('support.cardLabel')}</span>
              <div className="support-card__card-row">
                <code className="support-card__card-number">{formatCardNumber(DONATION_CARD)}</code>
                <button
                  type="button"
                  className="button button--small"
                  onClick={() => void copyCard()}
                >
                  {cardCopied ? t('support.cardCopied') : t('support.cardCopy')}
                </button>
              </div>
              <p className="muted-small">{t('support.cardHint')}</p>
            </div>
          ) : null}
        </div>

        {error ? <div className="status-line status-line--error">{error}</div> : null}
      </section>
    </div>
  );
}
