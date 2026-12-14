import { useCallback, useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import type { ApplicationListItem } from '@shared/contracts';
import { Badge } from '@/components/Badge';
import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { getIntlLocale, t, type MessageKey } from '@/i18n';
import { errorMessage, unwrap } from '@/lib/ipc';

function statusLabel(status: string): string {
  return t(`applications.status.${status}` as MessageKey);
}

function statusTone(status: string): 'neutral' | 'success' | 'warning' | 'danger' {
  switch (status) {
    case 'SUBMITTED':
      return 'success';
    case 'UNCONFIRMED':
    case 'IN_PROGRESS':
      return 'warning';
    case 'FAILED':
      return 'danger';
    default:
      return 'neutral';
  }
}

function formatDate(value: string): string {
  return new Date(value).toLocaleString(getIntlLocale(), {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export function ApplicationsPage(): ReactElement {
  const [items, setItems] = useState<ApplicationListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async (): Promise<void> => {
    setLoading(true);
    setError('');
    try {
      const result = await unwrap(window.api.applications.list());
      setItems(result.filter((item) => item.status !== 'READY' && item.status !== 'NOT_STARTED'));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const openScreenshot = async (jobId: string): Promise<void> => {
    try {
      const result = await unwrap(window.api.applications.openScreenshot(jobId));
      if (!result.opened) setError(result.message ?? t('common.error'));
    } catch (caught) {
      setError(errorMessage(caught));
    }
  };

  const openOriginal = async (jobId: string): Promise<void> => {
    try {
      const result = await unwrap(window.api.vacancies.open(jobId));
      if (!result.opened) setError(result.message ?? t('common.error'));
    } catch (caught) {
      setError(errorMessage(caught));
    }
  };

  return (
    <div className="page-stack">
      <PageHeader title={t('applications.title')} subtitle={t('applications.subtitle')} />

      <div className="inline-actions">
        <Badge tone="neutral">{`${t('applications.total')}: ${items.length}`}</Badge>
        <button
          type="button"
          className="button button--small"
          onClick={() => void load()}
          disabled={loading}
        >
          {t('applications.refresh')}
        </button>
      </div>

      {error ? <div className="status-line status-line--error">{error}</div> : null}

      {loading ? (
        <p className="muted">{t('common.loading')}</p>
      ) : items.length === 0 ? (
        <EmptyState title={t('applications.empty.title')} text={t('applications.empty.text')} />
      ) : (
        <div className="application-list">
          {items.map((item) => (
            <div key={item.id} className="application-row">
              <div className="application-row__main">
                <button
                  type="button"
                  className="application-row__title application-row__title--link"
                  onClick={() => void openOriginal(item.jobId)}
                  title={t('applications.openOriginalHint')}
                >
                  {item.jobTitle}
                </button>
                <span className="application-row__meta">
                  {[item.jobSourceName, item.jobCompany ?? t('vacancies.companyMissing')]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
                {item.errorMessage ? (
                  <span className="application-row__error">{item.errorMessage}</span>
                ) : null}
              </div>
              <div className="application-row__side">
                <Badge tone={statusTone(item.status)}>{statusLabel(item.status)}</Badge>
                <span className="muted-small">
                  {item.submittedAt
                    ? `${t('applications.submittedAt')}: ${formatDate(item.submittedAt)}`
                    : `${t('applications.updatedAt')}: ${formatDate(item.updatedAt)}`}
                </span>
                {item.screenshotPath ? (
                  <button
                    type="button"
                    className="button button--small"
                    onClick={() => void openScreenshot(item.jobId)}
                  >
                    {t('applications.openScreenshot')}
                  </button>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
