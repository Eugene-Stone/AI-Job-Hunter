import { useEffect, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import { createPortal } from 'react-dom';
import type { ApplicationBatchStatus } from '@shared/contracts';
import { Badge } from '@/components/Badge';
import { Modal } from '@/components/Modal';
import { CheckboxField, SelectField, TextField } from '@/components/Form';
import { t, type MessageKey } from '@/i18n';
import { errorMessage, unwrap } from '@/lib/ipc';
import type { ApplicationBatchControlsProps } from './BatchControls.types';

const SLOT_ID = 'application-batch-slot';

function adapterLabelForKey(key: string | null | undefined): string | null {
  return key ? t(`sources.adapter.${key}` as MessageKey) : null;
}

/** Personal-only: пакетная отправка откликов и её прогресс. */
export function ApplicationBatchControls({
  totalAll,
  realSubmissionEnabled,
  evalRunning,
  availabilityRunning,
  letterBatchRunning,
  onReload,
  onError,
}: ApplicationBatchControlsProps): ReactElement {
  const [status, setStatus] = useState<ApplicationBatchStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [aiApprovedOnly, setAiApprovedOnly] = useState(false);
  const [limitMode, setLimitMode] = useState<'all' | 'custom'>('all');
  const [limitValue, setLimitValue] = useState('');
  const previousRunning = useRef(false);
  const signature = useRef('');

  useEffect(() => {
    const frame = requestAnimationFrame(() => setSlot(document.getElementById(SLOT_ID)));
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    let active = true;
    let reloadInFlight = false;

    const tick = async (): Promise<void> => {
      try {
        const result = await window.api.applications.batchStatus();
        if (!active || !result.ok) return;
        setStatus(result.data);
        if (result.data.running) setHidden(false);
        else setStopping(false);

        const nextSignature = [
          result.data.processed,
          result.data.submitted,
          result.data.unconfirmed,
          result.data.failed,
          result.data.skipped,
        ].join(':');
        const finished = previousRunning.current && !result.data.running;

        if ((result.data.running && nextSignature !== signature.current) || finished) {
          signature.current = result.data.running ? nextSignature : '';
          if (!reloadInFlight) {
            reloadInFlight = true;
            try {
              await onReload();
            } finally {
              reloadInFlight = false;
            }
          }
        }

        previousRunning.current = result.data.running;
      } catch {
        // Фоновый опрос не должен ломать страницу.
      }
    };

    void tick();
    const timer = setInterval(() => void tick(), 2000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [onReload]);

  const totalAvailable = status?.available ?? 0;
  const aiApprovedAvailable = status?.availableAiApproved ?? 0;
  const available = aiApprovedOnly ? aiApprovedAvailable : totalAvailable;
  const parsedLimit = Number(limitValue.trim());
  const customLimitValid =
    limitValue.trim().length > 0 &&
    Number.isInteger(parsedLimit) &&
    parsedLimit >= 1 &&
    parsedLimit <= available;
  const chosenCount = limitMode === 'all' ? available : customLimitValid ? parsedLimit : null;

  const openDialog = (): void => {
    setAiApprovedOnly(false);
    setLimitMode('all');
    setLimitValue(String(totalAvailable));
    setDialogOpen(true);
  };

  const toggleAiApprovedOnly = (checked: boolean): void => {
    const nextAvailable = checked ? aiApprovedAvailable : totalAvailable;
    setAiApprovedOnly(checked);
    setLimitMode('all');
    setLimitValue(String(nextAvailable));
  };

  const start = async (): Promise<void> => {
    if (chosenCount === null || chosenCount <= 0) return;
    setDialogOpen(false);
    setHidden(false);
    setStopping(false);
    setBusy(true);
    try {
      const limit = limitMode === 'all' ? undefined : chosenCount;
      setStatus(await unwrap(window.api.applications.batchStart(limit, aiApprovedOnly)));
      previousRunning.current = true;
    } catch (caught) {
      onError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  const stop = async (): Promise<void> => {
    setBusy(true);
    setStopping(true);
    try {
      setStatus(await unwrap(window.api.applications.batchStop()));
    } catch (caught) {
      setStopping(false);
      onError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  const adapterLabel =
    adapterLabelForKey(status?.currentJobAdapterKey) ?? status?.currentJobSourceName ?? null;

  const button = status?.running ? (
    <button
      type="button"
      className="button button--small button--danger"
      onClick={() => void stop()}
      disabled={busy || stopping}
    >
      {stopping ? t('applications.batchStopping') : t('applications.batchStop')}
    </button>
  ) : totalAll > 0 ? (
    <button
      type="button"
      className="button button--small button--primary"
      onClick={openDialog}
      disabled={
        busy ||
        !realSubmissionEnabled ||
        totalAvailable <= 0 ||
        evalRunning ||
        availabilityRunning ||
        letterBatchRunning
      }
      title={
        !realSubmissionEnabled
          ? t('applications.batchNeedSetting')
          : totalAvailable <= 0
            ? t('applications.batchNoCandidates')
            : t('applications.batchHint')
      }
    >
      {`${t('applications.batchStart')} (${totalAvailable})`}
    </button>
  ) : null;

  return (
    <>
      {slot && button ? createPortal(button, slot) : null}

      {status && (status.running || status.total > 0) && !hidden ? (
        <section className="panel panel--closable" aria-label={t('applications.batchProgress')}>
          <div className="toolbar">
            <div className="panel-heading">
              {status.running ? (
                <span className="spinner spinner--small" aria-hidden="true" />
              ) : null}
              <h2 className="panel__title" style={{ marginBottom: 0 }}>
                {t('applications.batchProgress')}
              </h2>
              <span className="muted-small">
                {t('applications.batchProcessed')}: {status.processed} / {status.total}
              </span>
            </div>
            {status.running ? (
              <button
                type="button"
                className="button button--small button--danger"
                onClick={() => void stop()}
                disabled={busy || stopping}
              >
                {stopping ? t('applications.batchStopping') : t('applications.batchStop')}
              </button>
            ) : (
              <button
                type="button"
                className="icon-button panel__close"
                onClick={() => setHidden(true)}
                title={t('common.hidePanel')}
                aria-label={t('common.hidePanel')}
              >
                ×
              </button>
            )}
          </div>
          {status.currentJobTitle ? (
            <p className="muted-small" style={{ marginTop: 6 }}>
              {t('applications.batchCurrent')}:{' '}
              {adapterLabel
                ? `${adapterLabel} — ${status.currentJobTitle}`
                : status.currentJobTitle}
            </p>
          ) : null}
          {status.running ? (
            <div
              className="scan-progress__bar scan-progress__bar--running"
              style={{ marginTop: 8 }}
              aria-hidden="true"
            >
              <span
                style={{
                  width: `${
                    status.total > 0 ? Math.round((status.processed / status.total) * 100) : 0
                  }%`,
                }}
              />
            </div>
          ) : null}
          <div className="inline-actions" style={{ marginTop: 8 }}>
            <Badge tone="success">
              {`${t('applications.batchSubmitted')}: ${status.submitted}`}
            </Badge>
            <Badge tone="warning">
              {`${t('applications.batchUnconfirmed')}: ${status.unconfirmed}`}
            </Badge>
            <Badge tone="danger">{`${t('applications.batchFailed')}: ${status.failed}`}</Badge>
            <Badge tone="neutral">{`${t('applications.batchSkipped')}: ${status.skipped}`}</Badge>
          </div>
          {status.lastError ? (
            <div className="status-line status-line--error" style={{ marginTop: 8 }}>
              {status.lastError}
            </div>
          ) : null}
        </section>
      ) : null}

      {dialogOpen ? (
        <Modal
          title={t('applications.batchTitle')}
          onClose={() => setDialogOpen(false)}
          footer={
            <>
              <button type="button" className="button" onClick={() => setDialogOpen(false)}>
                {t('common.cancel')}
              </button>
              <button
                type="button"
                className="button button--primary"
                onClick={() => void start()}
                disabled={busy || chosenCount === null || chosenCount <= 0}
              >
                {busy
                  ? t('applications.batchStarting')
                  : `${t('applications.batchSendAction')}${chosenCount !== null ? ` (${chosenCount})` : ''}`}
              </button>
            </>
          }
        >
          <div className="section-stack">
            <p className="muted-small">
              {t('applications.batchAvailableText').replace('{count}', String(available))}
            </p>
            <CheckboxField
              label={t('applications.batchAiOnly')}
              checked={aiApprovedOnly}
              onChange={toggleAiApprovedOnly}
              hint={t('applications.batchAiOnlyHint')}
            />
            {aiApprovedOnly && available <= 0 ? (
              <div className="status-line status-line--error">
                {t('applications.batchNoAiCandidates')}
              </div>
            ) : null}
            <SelectField
              label={t('applications.batchModeLabel')}
              value={limitMode}
              onChange={(value) => setLimitMode(value as 'all' | 'custom')}
              options={[
                {
                  value: 'all',
                  label: t('applications.batchModeAll').replace('{count}', String(available)),
                },
                { value: 'custom', label: t('applications.batchModeCustom') },
              ]}
            />
            {limitMode === 'custom' ? (
              <>
                <TextField
                  label={t('applications.batchCustomLabel')}
                  type="number"
                  min={1}
                  max={available}
                  value={limitValue}
                  onChange={setLimitValue}
                  hint={t('applications.batchCustomHint').replace('{count}', String(available))}
                />
                {!customLimitValid ? (
                  <div className="status-line status-line--error">
                    {t('applications.batchInvalidCount').replace('{count}', String(available))}
                  </div>
                ) : null}
              </>
            ) : null}
            <p className="muted-small">
              {t('applications.batchConfirm').replace('{count}', String(chosenCount ?? 0))}
            </p>
          </div>
        </Modal>
      ) : null}
    </>
  );
}
