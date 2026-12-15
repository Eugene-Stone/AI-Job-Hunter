import { useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import { createPortal } from 'react-dom';
import type {
  ApplicationDryRunResult,
  ApplicationReadiness,
  ApplicationSubmitResult,
} from '@shared/contracts';
import { Badge } from '@/components/Badge';
import { t, type MessageKey } from '@/i18n';
import { errorMessage, unwrap } from '@/lib/ipc';
import type { VacancyApplicationToolsProps } from './VacancyApplicationTools.types';

const READINESS_SLOT_ID = 'vacancy-application-readiness-slot';
const DRYRUN_SLOT_ID = 'vacancy-application-dryrun-slot';
const SUBMIT_SLOT_ID = 'vacancy-application-submit-slot';

/** Personal-only: готовность, dry-run, отправка и восстановление отклика. */
export function VacancyApplicationTools({
  selected,
  archived,
  realSubmissionEnabled,
  onDetailChanged,
  onReload,
  onError,
}: VacancyApplicationToolsProps): ReactElement {
  const [readiness, setReadiness] = useState<ApplicationReadiness | null>(null);
  const [readinessBusy, setReadinessBusy] = useState(false);
  const [dryRunBusy, setDryRunBusy] = useState(false);
  const [dryRunReport, setDryRunReport] = useState<ApplicationDryRunResult | null>(null);
  const [submitBusy, setSubmitBusy] = useState(false);
  const [submitReport, setSubmitReport] = useState<ApplicationSubmitResult | null>(null);
  const [retryBusy, setRetryBusy] = useState(false);
  const [reconcileBusy, setReconcileBusy] = useState(false);
  const [reconcileMessage, setReconcileMessage] = useState('');
  const [readinessSlot, setReadinessSlot] = useState<HTMLElement | null>(null);
  const [dryRunSlot, setDryRunSlot] = useState<HTMLElement | null>(null);
  const [submitSlot, setSubmitSlot] = useState<HTMLElement | null>(null);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      setReadinessSlot(document.getElementById(READINESS_SLOT_ID));
      setDryRunSlot(document.getElementById(DRYRUN_SLOT_ID));
      setSubmitSlot(document.getElementById(SUBMIT_SLOT_ID));
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    if (archived) return;
    const canAutoCheck =
      selected.applicationAvailable !== null &&
      (selected.formAnalysis !== null || selected.evaluation !== null) &&
      ['DISCOVERED', 'MATCH', 'REVIEW'].includes(selected.status);
    if (!canAutoCheck) return;

    let active = true;
    const load = async (): Promise<void> => {
      setReadinessBusy(true);
      try {
        const result = await window.api.applications.check(selected.id);
        if (active && result.ok) setReadiness(result.data);
      } catch {
        // Автопроверка не должна показывать ошибку поверх карточки.
      } finally {
        if (active) setReadinessBusy(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [
    archived,
    selected.id,
    selected.status,
    selected.applicationAvailable,
    selected.formAnalysis,
    selected.evaluation,
  ]);

  const checkReadiness = async (): Promise<void> => {
    setReadinessBusy(true);
    try {
      setReadiness(await unwrap(window.api.applications.check(selected.id)));
    } catch (caught) {
      onError(errorMessage(caught));
    } finally {
      setReadinessBusy(false);
    }
  };

  const runDryRun = async (): Promise<void> => {
    setDryRunBusy(true);
    setDryRunReport(null);
    try {
      setDryRunReport(await unwrap(window.api.applications.dryRun(selected.id)));
    } catch (caught) {
      onError(errorMessage(caught));
    } finally {
      setDryRunBusy(false);
    }
  };

  const runSubmit = async (): Promise<void> => {
    if (!window.confirm(t('application.submitConfirm'))) return;
    setSubmitBusy(true);
    setSubmitReport(null);
    try {
      const result = await unwrap(window.api.applications.submit(selected.id));
      setSubmitReport(result);
      if (result.status === 'SUBMITTED') setReadiness(null);
      const detail = await unwrap(window.api.vacancies.get(selected.id));
      onDetailChanged(detail);
      await onReload();
    } catch (caught) {
      onError(errorMessage(caught));
    } finally {
      setSubmitBusy(false);
    }
  };

  const openDryRunScreenshot = async (): Promise<void> => {
    try {
      const result = await unwrap(window.api.applications.openScreenshot(selected.id));
      if (!result.opened) onError(result.message ?? t('common.error'));
    } catch (caught) {
      onError(errorMessage(caught));
    }
  };

  const reconcileUnconfirmed = async (): Promise<void> => {
    setReconcileBusy(true);
    try {
      const result = await unwrap(window.api.applications.reconcile(selected.id));
      setReconcileMessage(result.message);
      if (result.status === 'APPLIED') {
        const detail = await unwrap(window.api.vacancies.get(selected.id));
        onDetailChanged(detail);
        await onReload();
      }
    } catch (caught) {
      onError(errorMessage(caught));
    } finally {
      setReconcileBusy(false);
    }
  };

  const retryUnconfirmed = async (): Promise<void> => {
    if (!window.confirm(t('application.retryConfirm'))) return;
    setRetryBusy(true);
    try {
      await unwrap(window.api.applications.retry(selected.id));
      const detail = await unwrap(window.api.vacancies.get(selected.id));
      onDetailChanged(detail);
      await onReload();
    } catch (caught) {
      onError(errorMessage(caught));
    } finally {
      setRetryBusy(false);
    }
  };

  const simpleActive =
    selected.formAnalysis?.classification === 'SIMPLE' &&
    ['DISCOVERED', 'MATCH', 'REVIEW'].includes(selected.status);

  const readinessActions = (
    <>
      {!archived ? (
        <button
          type="button"
          className="button button--small"
          onClick={() => void checkReadiness()}
          disabled={readinessBusy}
        >
          {readinessBusy ? t('common.loading') : t('application.check')}
        </button>
      ) : null}
      {selected.status === 'SUBMISSION_UNCONFIRMED' ? (
        <>
          <button
            type="button"
            className="button button--small button--primary"
            onClick={() => void reconcileUnconfirmed()}
            disabled={reconcileBusy}
          >
            {reconcileBusy ? t('common.loading') : t('application.reconcile')}
          </button>
          <button
            type="button"
            className="button button--small"
            onClick={() => void retryUnconfirmed()}
            disabled={retryBusy}
          >
            {retryBusy ? t('common.loading') : t('application.retryUnconfirmed')}
          </button>
        </>
      ) : null}
    </>
  );

  const dryRunAction =
    !archived && simpleActive ? (
      <button
        type="button"
        className="button button--small"
        onClick={() => void runDryRun()}
        disabled={dryRunBusy}
        title={t('application.dryRunHint')}
      >
        {dryRunBusy ? t('common.loading') : t('application.dryRun')}
      </button>
    ) : null;

  const submitAction =
    !archived && simpleActive ? (
      <button
        type="button"
        className="button button--primary"
        onClick={() => void runSubmit()}
        disabled={submitBusy || !realSubmissionEnabled}
        title={
          realSubmissionEnabled ? t('application.submitHint') : t('application.submitDisabled')
        }
      >
        {submitBusy ? t('common.loading') : t('application.submit')}
      </button>
    ) : null;

  return (
    <>
      {readinessSlot ? createPortal(readinessActions, readinessSlot) : null}
      {dryRunSlot && dryRunAction ? createPortal(dryRunAction, dryRunSlot) : null}
      {submitSlot && submitAction ? createPortal(submitAction, submitSlot) : null}

      {reconcileMessage ? (
        <div className="status-line status-line--info">{reconcileMessage}</div>
      ) : null}

      {submitReport ? (
        <div
          className={
            submitReport.status === 'SUBMITTED'
              ? 'status-line status-line--success dry-run-report'
              : submitReport.status === 'UNCONFIRMED'
                ? 'status-line status-line--info dry-run-report'
                : 'status-line status-line--error dry-run-report'
          }
        >
          <strong>{submitReport.message}</strong>
          {submitReport.filled.length > 0 ? (
            <span>
              {t('application.dryRunFilled')}: {submitReport.filled.join('; ')}
            </span>
          ) : null}
          {submitReport.skipped.length > 0 ? (
            <span>
              {t('application.dryRunSkipped')}: {submitReport.skipped.join('; ')}
            </span>
          ) : null}
          {submitReport.screenshotPath ? (
            <button
              type="button"
              className="button button--small"
              onClick={() => void openDryRunScreenshot()}
            >
              {t('application.dryRunScreenshot')}
            </button>
          ) : null}
        </div>
      ) : null}

      {dryRunReport ? (
        <div
          className={
            dryRunReport.ok
              ? 'status-line status-line--success dry-run-report'
              : 'status-line status-line--error dry-run-report'
          }
        >
          <strong>{dryRunReport.message}</strong>
          {dryRunReport.filled.length > 0 ? (
            <span>
              {t('application.dryRunFilled')}: {dryRunReport.filled.join('; ')}
            </span>
          ) : null}
          {dryRunReport.skipped.length > 0 ? (
            <span>
              {t('application.dryRunSkipped')}: {dryRunReport.skipped.join('; ')}
            </span>
          ) : null}
          {dryRunReport.screenshotPath ? (
            <button
              type="button"
              className="button button--small"
              onClick={() => void openDryRunScreenshot()}
            >
              {t('application.dryRunScreenshot')}
            </button>
          ) : null}
        </div>
      ) : null}

      {readinessBusy && !readiness ? (
        <p className="muted-small">{t('application.checking')}</p>
      ) : null}

      {readiness ? (
        <div>
          <div className="inline-actions">
            <span className="field__label">{t('application.readiness')}</span>
            <Badge tone={readiness.ready ? 'success' : 'warning'}>
              {readiness.ready ? t('application.ready') : t('application.notReady')}
            </Badge>
          </div>
          <ul className="check-list check-list--two">
            {readiness.checks.map((check) => {
              const state = check.ok ? 'ok' : check.pending ? 'pending' : 'fail';
              return (
                <li
                  key={check.id}
                  className={
                    state === 'ok'
                      ? 'check-list__ok'
                      : state === 'pending'
                        ? 'muted-small'
                        : 'check-list__fail'
                  }
                >
                  <span aria-hidden="true">
                    {state === 'ok' ? '✓' : state === 'pending' ? '—' : '✗'}
                  </span>{' '}
                  {t(`application.check.${check.id}` as MessageKey)}
                  {state === 'pending' ? ` (${t('application.notChecked')})` : ''}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </>
  );
}
