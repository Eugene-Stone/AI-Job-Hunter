import { useCallback, useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import { REVIEW_STATUSES } from '@ai-job-hunter/domain';
import type { ReviewItemDto, ReviewUpdateInput } from '@shared/contracts';
import { PageHeader } from '@/components/PageHeader';
import { EmptyState } from '@/components/EmptyState';
import { Badge } from '@/components/Badge';
import { Modal } from '@/components/Modal';
import { TextAreaField } from '@/components/Form';
import { t, type MessageKey } from '@/i18n';
import { errorMessage, unwrap } from '@/lib/ipc';

function statusLabel(status: string): string {
  if ((REVIEW_STATUSES as readonly string[]).includes(status)) {
    return t(`review.status.${status}` as MessageKey);
  }
  return status;
}

function statusTone(status: string): 'neutral' | 'success' | 'warning' | 'danger' {
  switch (status) {
    case 'READY_FOR_USER':
      return 'neutral';
    case 'USER_APPROVED':
    case 'COMPLETED_MANUALLY':
      return 'success';
    case 'USER_REJECTED':
      return 'danger';
    default:
      return 'warning';
  }
}

function classificationLabel(classification: string): string {
  const key = `review.classification.${classification}` as MessageKey;
  return t(key);
}

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('ru-RU');
}

export function ReviewQueuePage(): ReactElement {
  const [items, setItems] = useState<ReviewItemDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [selected, setSelected] = useState<ReviewItemDto | null>(null);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (): Promise<void> => {
    try {
      setItems(await unwrap(window.api.review.list()));
      setError('');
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

  const openItem = (item: ReviewItemDto): void => {
    setSelected(item);
    setNotes(item.userNotes ?? '');
    setMessage('');
  };

  const applyUpdate = async (action: ReviewUpdateInput['action'], note?: string): Promise<void> => {
    if (!selected) return;
    setBusy(true);
    setError('');
    try {
      const updated = await unwrap(
        window.api.review.update({
          id: selected.id,
          action,
          ...(note !== undefined ? { note } : {}),
        }),
      );
      setSelected(updated);
      setNotes(updated.userNotes ?? '');
      setMessage(t('review.saved'));
      await load();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  const analyze = async (): Promise<void> => {
    if (!selected) return;
    setBusy(true);
    setError('');
    try {
      const updated = await unwrap(window.api.review.analyze(selected.jobId));
      setSelected(updated);
      setNotes(updated.userNotes ?? '');
      await load();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  const openInBrowser = async (): Promise<void> => {
    if (!selected) return;
    try {
      await unwrap(window.api.browser.open(selected.job.canonicalUrl));
    } catch (caught) {
      setError(errorMessage(caught));
    }
  };

  const openOriginal = async (): Promise<void> => {
    if (!selected) return;
    try {
      const result = await unwrap(window.api.vacancies.open(selected.job.id));
      if (!result.opened) setError(result.message ?? t('common.error'));
    } catch (caught) {
      setError(errorMessage(caught));
    }
  };

  return (
    <div className="page-stack">
      <div className="toolbar">
        <PageHeader title={t('review.title')} subtitle={t('review.subtitle')} />
        <button type="button" className="button button--small" onClick={() => void load()}>
          {t('vacancies.refresh')}
        </button>
      </div>

      {error ? <div className="status-line status-line--error">{error}</div> : null}
      {message ? <div className="status-line status-line--success">{message}</div> : null}

      {loading ? (
        <p className="muted">{t('common.loading')}</p>
      ) : items.length === 0 ? (
        <EmptyState title={t('review.empty.title')} text={t('review.empty.text')} />
      ) : (
        <div className="vacancy-list">
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              className="vacancy-row"
              onClick={() => openItem(item)}
            >
              <span className="vacancy-row__main">
                <span className="vacancy-row__title">{item.job.title}</span>
                <span className="vacancy-row__meta">
                  {[item.job.sourceName, item.job.company ?? t('vacancies.companyMissing')]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
                <span className="vacancy-row__meta">{item.reasonText}</span>
              </span>
              <span className="vacancy-row__side">
                {item.detectedAnalysis ? (
                  <Badge
                    tone={
                      item.detectedAnalysis.classification === 'SIMPLE'
                        ? 'success'
                        : item.detectedAnalysis.classification === 'COMPLEX'
                          ? 'warning'
                          : 'danger'
                    }
                  >
                    {classificationLabel(item.detectedAnalysis.classification)}
                  </Badge>
                ) : null}
                <Badge tone={statusTone(item.status)}>{statusLabel(item.status)}</Badge>
                <span className="muted-small">{formatDate(item.createdAt)}</span>
              </span>
            </button>
          ))}
        </div>
      )}

      {selected ? (
        <Modal
          title={selected.job.title}
          onClose={() => setSelected(null)}
          size="wide"
          footer={
            <>
              <button type="button" className="button" onClick={() => setSelected(null)}>
                {t('common.close')}
              </button>
              <button type="button" className="button" onClick={() => void openInBrowser()}>
                {t('review.openBrowser')}
              </button>
              <button
                type="button"
                className="button button--primary"
                onClick={() => void openOriginal()}
              >
                {t('review.openOriginal')}
              </button>
            </>
          }
        >
          <div className="vacancy-detail">
            <div className="section-stack">
              <div className="inline-actions">
                <Badge tone={statusTone(selected.status)}>{statusLabel(selected.status)}</Badge>
                <Badge tone="neutral">{selected.job.status}</Badge>
                <span className="muted-small">{formatDate(selected.updatedAt)}</span>
              </div>

              <div>
                <span className="field__label">{t('review.reason')}</span>
                <p className="muted">{selected.reasonText}</p>
              </div>

              {selected.detectedAnalysis ? (
                <div>
                  <span className="field__label">{t('review.form')}</span>
                  <div className="inline-actions" style={{ marginTop: 4 }}>
                    <Badge
                      tone={
                        selected.detectedAnalysis.classification === 'SIMPLE'
                          ? 'success'
                          : selected.detectedAnalysis.classification === 'COMPLEX'
                            ? 'warning'
                            : 'danger'
                      }
                    >
                      {classificationLabel(selected.detectedAnalysis.classification)}
                    </Badge>
                    <span className="adapter-tag">
                      {t('review.cvUpload')}:{' '}
                      {selected.detectedAnalysis.supportsCvUpload
                        ? t('review.yes')
                        : t('review.no')}
                    </span>
                    <Badge
                      tone={
                        selected.detectedAnalysis.applicationState === 'ALREADY_APPLIED' ||
                        selected.detectedAnalysis.applicationState === 'EXTERNAL_REDIRECT'
                          ? 'danger'
                          : selected.detectedAnalysis.applicationState === 'NOT_APPLIED'
                            ? 'neutral'
                            : 'warning'
                      }
                    >
                      {selected.detectedAnalysis.applicationState === 'ALREADY_APPLIED'
                        ? t('review.appliedAlready')
                        : selected.detectedAnalysis.applicationState === 'NOT_ELIGIBLE'
                          ? t('review.notEligible')
                          : selected.detectedAnalysis.applicationState === 'EXTERNAL_REDIRECT'
                            ? t('review.externalRedirect')
                            : selected.detectedAnalysis.applicationState === 'NOT_APPLIED'
                              ? t('review.notApplied')
                              : t('review.unknownState')}
                    </Badge>
                  </div>

                  {selected.detectedAnalysis.resumeOptions.length > 0 ? (
                    <div style={{ marginTop: 8 }}>
                      <span className="field__label">{t('review.resumeOptions')}</span>
                      <ul className="eval-list">
                        {selected.detectedAnalysis.resumeOptions.map((option) => (
                          <li key={option}>{option}</li>
                        ))}
                      </ul>
                      {selected.detectedAnalysis.ourCvName ? (
                        <p className="muted-small">
                          {t('review.ourCv')}: {selected.detectedAnalysis.ourCvName} ·{' '}
                          {t('review.resumeMatch')}:{' '}
                          {selected.detectedAnalysis.resumeMatch ? t('review.yes') : t('review.no')}
                        </p>
                      ) : null}
                    </div>
                  ) : null}

                  {selected.detectedAnalysis.eligibilityIssues.length > 0 ? (
                    <div style={{ marginTop: 8 }}>
                      <span className="field__label">{t('review.eligibilityIssues')}</span>
                      <ul className="eval-list">
                        {selected.detectedAnalysis.eligibilityIssues.map((issue) => (
                          <li key={issue}>{issue}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  {selected.detectedAnalysis.salaryHint ? (
                    <div className="warning-box" style={{ marginTop: 8 }}>
                      {t('review.salaryHint')}: {selected.detectedAnalysis.salaryHint}
                    </div>
                  ) : null}

                  {selected.detectedAnalysis.fields.length > 0 ? (
                    <div style={{ marginTop: 8 }}>
                      <span className="field__label">{t('review.fields')}</span>
                      <ul className="eval-list">
                        {selected.detectedAnalysis.fields.map((field) => (
                          <li key={field.name}>
                            {field.label} ({field.name}, {field.type}
                            {field.required ? `, ${t('review.required')}` : ''})
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  {selected.detectedAnalysis.questions.length > 0 ? (
                    <div style={{ marginTop: 8 }}>
                      <span className="field__label">{t('review.questions')}</span>
                      <ul className="eval-list">
                        {selected.detectedAnalysis.questions.map((question) => (
                          <li key={question}>{question}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </div>
              ) : (
                <div className="status-line status-line--info">{t('review.noFormData')}</div>
              )}
            </div>

            <div className="section-stack">
              <TextAreaField label={t('review.notes')} value={notes} onChange={setNotes} rows={4} />

              <div className="inline-actions">
                <button
                  type="button"
                  className="button button--small"
                  onClick={() => void analyze()}
                  disabled={busy}
                >
                  {selected.detectedAnalysis ? t('review.retryAnalysis') : t('review.analyze')}
                </button>
                <button
                  type="button"
                  className="button button--small"
                  onClick={() => void applyUpdate('note', notes)}
                  disabled={busy}
                >
                  {t('review.saveNotes')}
                </button>
                <button
                  type="button"
                  className="button button--small"
                  onClick={() => void applyUpdate('ready')}
                  disabled={busy || selected.status !== 'NEEDS_REVIEW'}
                >
                  {t('review.ready')}
                </button>
                <button
                  type="button"
                  className="button button--small button--primary"
                  onClick={() => void applyUpdate('applied_manually')}
                  disabled={busy || selected.status === 'COMPLETED_MANUALLY'}
                >
                  {t('review.markApplied')}
                </button>
                <button
                  type="button"
                  className="button button--small button--danger"
                  onClick={() => void applyUpdate('rejected')}
                  disabled={busy || selected.status === 'USER_REJECTED'}
                >
                  {t('review.markRejected')}
                </button>
                <button
                  type="button"
                  className="button button--small button--ghost"
                  onClick={() => void applyUpdate('return_pending')}
                  disabled={busy || selected.status === 'NEEDS_REVIEW'}
                >
                  {t('review.returnPending')}
                </button>
              </div>
            </div>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
