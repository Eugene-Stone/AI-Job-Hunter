import type { ReactElement } from 'react';
import type { AppInfo, DbHealth } from '@shared/contracts';
import type { AsyncState } from '@/app/useIpcData';
import { Badge } from '@/components/Badge';
import { t } from '@/i18n';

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

interface SystemInfoPanelsProps {
  info: AsyncState<AppInfo>;
  dbHealth: AsyncState<DbHealth>;
}

export function SystemInfoPanels({ info, dbHealth }: SystemInfoPanelsProps): ReactElement {
  return (
    <>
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
              <dt>{t('dashboard.system.edition')}</dt>
              <dd>{info.data.edition === 'production' ? 'Production' : 'Personal'}</dd>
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
    </>
  );
}
