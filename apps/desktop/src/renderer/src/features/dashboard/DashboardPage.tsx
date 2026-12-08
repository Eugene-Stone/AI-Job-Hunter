import type { ReactElement } from 'react';
import { t } from '@/i18n';
import { Badge } from '@/components/Badge';
import { PageHeader } from '@/components/PageHeader';
import { SafetyBanner } from '@/components/SafetyBanner';
import { StatCard } from '@/components/StatCard';
import { useIpcData } from '@/app/useIpcData';

const loadInfo = () => window.api.app.getInfo();
const loadDbHealth = () => window.api.db.getHealth();
const loadSummary = () => window.api.dashboard.getSummary();

function platformLabel(platform: string): string {
  switch (platform) {
    case 'darwin':
      return 'macOS';
    case 'win32':
      return 'Windows';
    case 'linux':
      return 'Linux';
    default:
      return platform;
  }
}

export function DashboardPage(): ReactElement {
  const info = useIpcData(loadInfo);
  const dbHealth = useIpcData(loadDbHealth);
  const summary = useIpcData(loadSummary);

  return (
    <div className="page-stack">
      <PageHeader title={t('dashboard.title')} subtitle={t('dashboard.subtitle')} />

      <SafetyBanner />

      <section className="stats-grid" aria-label={t('dashboard.title')}>
        <StatCard
          label={t('dashboard.stat.jobs')}
          value={summary.status === 'ready' ? summary.data.jobsTotal : '—'}
        />
        <StatCard
          label={t('dashboard.stat.review')}
          value={summary.status === 'ready' ? summary.data.reviewPending : '—'}
        />
        <StatCard
          label={t('dashboard.stat.applications')}
          value={summary.status === 'ready' ? summary.data.applicationsSubmitted : '—'}
        />
        <StatCard
          label={t('dashboard.stat.sources')}
          value={
            summary.status === 'ready'
              ? `${summary.data.sourcesEnabled} / ${summary.data.sourcesTotal}`
              : '—'
          }
        />
      </section>

      <div className="panel-grid">
        <section className="panel" aria-labelledby="system-panel-title">
          <h2 className="panel__title" id="system-panel-title">
            {t('dashboard.system.title')}
          </h2>

          {info.status === 'loading' ? (
            <p className="muted">{t('dashboard.loading')}</p>
          ) : info.status === 'error' ? (
            <p className="error-text">
              {t('dashboard.error')}: {info.message}
            </p>
          ) : (
            <dl className="details-list">
              <div className="details-list__row">
                <dt>{t('dashboard.system.version')}</dt>
                <dd>{info.data.version}</dd>
              </div>
              <div className="details-list__row">
                <dt>{t('dashboard.system.electron')}</dt>
                <dd>{info.data.electronVersion}</dd>
              </div>
              <div className="details-list__row">
                <dt>{t('dashboard.system.chrome')}</dt>
                <dd>{info.data.chromeVersion}</dd>
              </div>
              <div className="details-list__row">
                <dt>{t('dashboard.system.node')}</dt>
                <dd>{info.data.nodeVersion}</dd>
              </div>
              <div className="details-list__row">
                <dt>{t('dashboard.system.platform')}</dt>
                <dd>
                  {platformLabel(info.data.platform)} · {info.data.arch}
                </dd>
              </div>
              <div className="details-list__row">
                <dt>{t('dashboard.system.mode')}</dt>
                <dd>
                  {info.data.isPackaged
                    ? t('dashboard.system.mode.prod')
                    : t('dashboard.system.mode.dev')}
                </dd>
              </div>
              <div className="details-list__row details-list__row--wide">
                <dt>{t('dashboard.system.dataPath')}</dt>
                <dd className="mono">{info.data.userDataPath}</dd>
              </div>
            </dl>
          )}
        </section>

        <section className="panel" aria-labelledby="db-panel-title">
          <h2 className="panel__title" id="db-panel-title">
            {t('dashboard.db.title')}
          </h2>

          {dbHealth.status === 'loading' ? (
            <p className="muted">{t('dashboard.loading')}</p>
          ) : dbHealth.status === 'error' ? (
            <p className="error-text">
              {t('dashboard.error')}: {dbHealth.message}
            </p>
          ) : (
            <dl className="details-list">
              <div className="details-list__row">
                <dt>{t('dashboard.db.status')}</dt>
                <dd>
                  {dbHealth.data.status === 'ok' ? (
                    <Badge tone="success">{t('dashboard.db.status.ok')}</Badge>
                  ) : (
                    <Badge tone="danger">{t('dashboard.db.status.error')}</Badge>
                  )}
                </dd>
              </div>
              <div className="details-list__row">
                <dt>{t('dashboard.db.schema')}</dt>
                <dd>v{dbHealth.data.schemaVersion}</dd>
              </div>
              <div className="details-list__row">
                <dt>{t('dashboard.db.migrations')}</dt>
                <dd>{dbHealth.data.schemaVersion}</dd>
              </div>
              <div className="details-list__row details-list__row--wide">
                <dt>{t('dashboard.db.file')}</dt>
                <dd className="mono">{dbHealth.data.file || '—'}</dd>
              </div>
            </dl>
          )}
        </section>
      </div>

      <section className="panel panel--row">
        <div>
          <h2 className="panel__title">{t('dashboard.action.scan')}</h2>
          <p className="muted">{t('dashboard.action.scanHint')}</p>
        </div>
        <button type="button" className="button button--primary" disabled>
          {t('dashboard.action.scan')}
        </button>
      </section>
    </div>
  );
}
