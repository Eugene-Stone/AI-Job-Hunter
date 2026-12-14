import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { ReactElement } from 'react';
import type { ScanStatus } from '@shared/contracts';
import { getIntlLocale, t, type MessageKey } from '@/i18n';
import { isPersonalEdition } from '@shared/edition';
import { hasDonationDetails } from '@/config/donation';
import { Badge } from '@/components/Badge';
import { PageHeader } from '@/components/PageHeader';
import { StatCard } from '@/components/StatCard';
import { useIpcData } from '@/app/useIpcData';
import { errorMessage, unwrap } from '@/lib/ipc';

const loadInfo = () => window.api.app.getInfo();
const loadDbHealth = () => window.api.db.getHealth();
const loadSummary = () => window.api.dashboard.getSummary();

const ADAPTER_LABEL_KEYS: Record<string, MessageKey> = {
  djinni: 'sources.adapter.djinni',
  dou: 'sources.adapter.dou',
  robota: 'sources.adapter.robota',
  workua: 'sources.adapter.workua',
  generic: 'sources.adapter.generic',
};

function adapterLabel(key: string): string {
  const translationKey = ADAPTER_LABEL_KEYS[key];
  return translationKey ? t(translationKey) : key;
}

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

function formatTime(value: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString(getIntlLocale());
}

export function DashboardPage(): ReactElement {
  const info = useIpcData(loadInfo);
  const dbHealth = useIpcData(loadDbHealth);

  const [summaryVersion, setSummaryVersion] = useState(0);
  const summary = useIpcData(loadSummary, summaryVersion);

  const [scan, setScan] = useState<ScanStatus | null>(null);
  const [scanBusy, setScanBusy] = useState(false);
  const [scanError, setScanError] = useState('');
  const noEnabledSources = summary.status === 'ready' && summary.data.sourcesEnabled === 0;

  useEffect(() => {
    let active = true;
    let previouslyRunning = false;

    const tick = async (): Promise<void> => {
      try {
        const result = await window.api.scan.getStatus();
        if (!active || !result.ok) return;

        setScan(result.data);
        if (previouslyRunning && !result.data.running) {
          setSummaryVersion((value) => value + 1);
        }
        previouslyRunning = result.data.running;
      } catch {
        // Фоновый опрос статуса не должен ломать страницу.
      }
    };

    void tick();
    const timer = setInterval(() => void tick(), 2000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  const startScan = async (): Promise<void> => {
    setScanBusy(true);
    setScanError('');
    try {
      setScan(await unwrap(window.api.scan.startAll()));
    } catch (caught) {
      setScanError(errorMessage(caught));
    } finally {
      setScanBusy(false);
    }
  };

  const stopScan = async (): Promise<void> => {
    setScanBusy(true);
    try {
      setScan(await unwrap(window.api.scan.stop()));
    } catch (caught) {
      setScanError(errorMessage(caught));
    } finally {
      setScanBusy(false);
    }
  };

  return (
    <div className="page-stack">
      <PageHeader title={t('dashboard.title')} subtitle={t('dashboard.subtitle')} />

      <section className="stats-grid" aria-label={t('dashboard.title')}>
        <StatCard
          label={t('dashboard.stat.jobs')}
          value={summary.status === 'ready' ? summary.data.jobsTotal : '—'}
        />
        <StatCard
          label={t('dashboard.stat.available')}
          value={summary.status === 'ready' ? summary.data.jobsAvailable : '—'}
        />
        <StatCard
          label={t('dashboard.stat.review')}
          value={summary.status === 'ready' ? summary.data.reviewPending : '—'}
        />
        {isPersonalEdition ? (
          <StatCard
            label={t('dashboard.stat.applications')}
            value={summary.status === 'ready' ? summary.data.applicationsSubmitted : '—'}
          />
        ) : null}
        <StatCard
          label={t('dashboard.stat.sources')}
          value={
            summary.status === 'ready'
              ? `${summary.data.sourcesEnabled} / ${summary.data.sourcesTotal}`
              : '—'
          }
        />
      </section>

      <section className="panel">
        <div className="toolbar">
          <div>
            <h2 className="panel__title">{t('dashboard.action.scan')}</h2>
            <p className="muted">
              {scan?.running ? t('dashboard.scan.running') : t('dashboard.action.scanHint')}
            </p>
          </div>

          <div className="inline-actions">
            {scan?.running ? (
              <button
                type="button"
                className="button button--danger"
                onClick={() => void stopScan()}
                disabled={scanBusy}
              >
                {t('dashboard.scan.stop')}
              </button>
            ) : (
              <button
                type="button"
                className="button button--primary"
                onClick={() => void startScan()}
                disabled={scanBusy || noEnabledSources}
                title={noEnabledSources ? t('dashboard.scan.noSources') : undefined}
              >
                {scanBusy ? t('dashboard.scan.starting') : t('dashboard.action.scan')}
              </button>
            )}
          </div>
        </div>

        {scan ? (
          <div className="scan-summary">
            <span className="scan-summary__item">
              <span className="scan-summary__value">{scan.pagesScanned}</span>
              {t('dashboard.scan.pagesShort')}
            </span>
            <span className="scan-summary__item">
              <span className="scan-summary__value">{scan.jobsFound}</span>
              {t('dashboard.scan.foundShort')}
            </span>
            <span className="scan-summary__item">
              <span className="scan-summary__value">{scan.jobsCreated}</span>
              {t('dashboard.scan.created')}
            </span>
            <span className="scan-summary__item">
              <span className="scan-summary__value">{scan.jobsUpdated}</span>
              {t('dashboard.scan.updated')}
            </span>
            {scan.skippedSources > 0 ? (
              <span className="scan-summary__item">
                <span className="scan-summary__value">{scan.skippedSources}</span>
                {t('dashboard.scan.skipped')}
              </span>
            ) : null}
            {scan.finishedAt ? (
              <span className="scan-summary__item muted-small">
                {t('dashboard.scan.finished')}: {formatTime(scan.finishedAt)}
              </span>
            ) : null}
          </div>
        ) : null}

        {scan?.running && scan.currentSourceName ? (
          <p className="muted-small" style={{ marginTop: 6 }}>
            {t('dashboard.scan.current')}: {scan.currentSourceName}
          </p>
        ) : null}

        {scan ? (
          <p className="muted-small" style={{ marginTop: 8 }}>
            {t('dashboard.scan.countHint')}
          </p>
        ) : null}

        {scan?.lastError ? (
          <div className="status-line status-line--error" style={{ marginTop: 8 }}>
            {scan.lastError}
          </div>
        ) : null}

        {scanError ? (
          <div className="status-line status-line--error" style={{ marginTop: 12 }}>
            {scanError}
          </div>
        ) : null}

        {!scan?.running && noEnabledSources ? (
          <div className="status-line status-line--info" style={{ marginTop: 12 }}>
            <span>{t('dashboard.scan.noSources')}</span>{' '}
            <Link className="status-line__link" to="/sources">
              {t('dashboard.scan.goSources')}
            </Link>
          </div>
        ) : null}
      </section>

      <section className="panel" aria-labelledby="adapters-panel-title">
        <h2 className="panel__title" id="adapters-panel-title">
          {t('dashboard.adapters.title')}
        </h2>
        <p className="muted-small">{t('dashboard.adapters.hint')}</p>
        {summary.status === 'loading' ? (
          <p className="muted">{t('dashboard.loading')}</p>
        ) : summary.status === 'error' ? (
          <p className="error-text">
            {t('dashboard.error')}: {summary.message}
          </p>
        ) : summary.data.jobsByAdapter.length === 0 ? (
          <p className="muted">{t('dashboard.adapters.empty')}</p>
        ) : (
          <div className="adapter-stats" style={{ marginTop: 10 }}>
            {summary.data.jobsByAdapter.map((row) => (
              <div className="adapter-stats__row" key={row.adapterKey}>
                <span className="adapter-stats__label">{adapterLabel(row.adapterKey)}</span>
                <div className="adapter-stats__bar" aria-hidden="true">
                  <span
                    style={{
                      width: `${
                        summary.data.jobsTotal > 0
                          ? Math.round((row.count / summary.data.jobsTotal) * 100)
                          : 0
                      }%`,
                    }}
                  />
                </div>
                <strong className="adapter-stats__count">{row.count}</strong>
              </div>
            ))}
          </div>
        )}
      </section>

      {hasDonationDetails ? (
        <section className="panel support-callout">
          <div className="support-callout__icon" aria-hidden="true">
            ♥
          </div>
          <div className="support-callout__body">
            <h2 className="panel__title">{t('dashboard.support.title')}</h2>
            <p className="muted-small">{t('dashboard.support.text')}</p>
          </div>
          <Link className="button button--small" to="/support">
            {t('dashboard.support.button')}
          </Link>
        </section>
      ) : null}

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
      </div>
    </div>
  );
}
