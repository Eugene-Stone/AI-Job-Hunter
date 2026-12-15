import type { ReactElement } from 'react';
import type { ScanStatus } from '@shared/contracts';
import { t } from '@/i18n';

/**
 * Плавный прогресс: страницы/вакансии дают движение внутри источника,
 * processedSources — между источниками. Не ждём только конца источника.
 */
export function scanProgressPercent(scanStatus: ScanStatus): number {
  if (scanStatus.running) {
    return Math.min(
      95,
      Math.round(
        ((scanStatus.processedSources +
          Math.min(0.9, scanStatus.pagesScanned * 0.08 + scanStatus.jobsFound * 0.012)) /
          Math.max(1, scanStatus.totalSources)) *
          100,
      ),
    );
  }
  return scanStatus.finishedAt ? 100 : 0;
}

export function ScanProgressPanel({ status }: { status: ScanStatus }): ReactElement | null {
  if (!status.running) return null;
  const percent = scanProgressPercent(status);

  return (
    <div className="scan-progress panel" role="status" aria-live="polite">
      <div className="scan-progress__top">
        <span className="spinner" aria-hidden="true" />
        <strong>
          {t('sources.scanning')}: {status.currentSourceName ?? t('sources.scanPreparing')}
        </strong>
        <span className="muted-small">
          {status.processedSources} / {status.totalSources}
        </span>
      </div>
      <div className="scan-progress__bar scan-progress__bar--running">
        <span style={{ width: `${percent}%` }} />
      </div>
      <p className="muted-small">
        {t('sources.scanPages')}: {status.pagesScanned} · {t('sources.scanFound')}:{' '}
        {status.jobsFound} · {t('sources.scanCreated')}: {status.jobsCreated} ·{' '}
        {t('sources.scanUpdated')}: {status.jobsUpdated}
      </p>
      {status.lastError ? (
        <div className="status-line status-line--error">{status.lastError}</div>
      ) : null}
    </div>
  );
}

/**
 * Глобальный компактный индикатор сканирования в верхней панели:
 * виден на любой вкладке, пока идёт сбор вакансий.
 */
export function GlobalScanIndicator({
  status,
  onStop,
  stopping = false,
}: {
  status: ScanStatus | null;
  onStop?: () => void;
  stopping?: boolean;
}): ReactElement | null {
  if (!status?.running) return null;
  const percent = scanProgressPercent(status);

  return (
    <div
      className="scan-global"
      role="status"
      aria-live="polite"
      title={`${t('sources.scanning')}: ${
        status.currentSourceName ?? t('sources.scanPreparing')
      } · ${status.processedSources} / ${status.totalSources}`}
    >
      <div className="scan-global__row">
        <span className="spinner spinner--small" aria-hidden="true" />
        <span className="scan-global__label">
          {t('sources.scanning')}: {status.currentSourceName ?? t('sources.scanPreparing')}
        </span>
        <span className="muted-small">
          {status.processedSources} / {status.totalSources}
        </span>
        {onStop ? (
          <button
            type="button"
            className="button button--small button--danger scan-global__stop"
            onClick={onStop}
            disabled={stopping}
            title={t('shell.scanStop')}
            aria-label={t('shell.scanStop')}
          >
            {t('dashboard.scan.stop')}
          </button>
        ) : null}
      </div>
      <div
        className="scan-progress__bar scan-progress__bar--running scan-global__bar"
        aria-hidden="true"
      >
        <span style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}
