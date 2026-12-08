import type { ReactElement } from 'react';
import { t } from '@/i18n';

export function SafetyBanner(): ReactElement {
  return (
    <section className="safety-banner" aria-label={t('dashboard.safety.title')}>
      <div className="safety-banner__icon" aria-hidden="true">
        !
      </div>
      <div>
        <h2 className="safety-banner__title">{t('dashboard.safety.title')}</h2>
        <p className="safety-banner__text">{t('dashboard.safety.text')}</p>
      </div>
    </section>
  );
}
