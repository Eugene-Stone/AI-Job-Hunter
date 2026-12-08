import type { ReactElement } from 'react';
import { PageHeader } from '@/components/PageHeader';
import { useTheme, type ThemeMode } from '@/app/theme';
import { t } from '@/i18n';

const OPTIONS: Array<{ value: ThemeMode; label: string }> = [
  { value: 'system', label: t('theme.system') },
  { value: 'light', label: t('theme.light') },
  { value: 'dark', label: t('theme.dark') },
];

export function SettingsPage(): ReactElement {
  const { mode, setMode } = useTheme();

  return (
    <div className="page-stack">
      <PageHeader title={t('settings.title')} subtitle={t('settings.subtitle')} />

      <section className="panel" aria-labelledby="appearance-title">
        <h2 className="panel__title" id="appearance-title">
          {t('settings.appearance.title')}
        </h2>

        <div className="field">
          <span className="field__label" id="theme-label">
            {t('settings.appearance.theme')}
          </span>
          <div className="segmented" role="radiogroup" aria-labelledby="theme-label">
            {OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={mode === option.value}
                className={
                  mode === option.value
                    ? 'segmented__item segmented__item--active'
                    : 'segmented__item'
                }
                onClick={() => setMode(option.value)}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="panel">
        <h2 className="panel__title">{t('settings.later.title')}</h2>
        <p className="muted">{t('settings.later.text')}</p>
      </section>
    </div>
  );
}
