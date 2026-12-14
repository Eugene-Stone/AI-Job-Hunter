import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { ReactElement } from 'react';
import { isHttpUrl, type AdapterKey } from '@ai-vacancy-hunter/domain';
import type { ScanStatus, SourceDto } from '@shared/contracts';
import { PageHeader } from '@/components/PageHeader';
import { EmptyState } from '@/components/EmptyState';
import { Modal } from '@/components/Modal';
import { Badge } from '@/components/Badge';
import { TextField, TextAreaField, SelectField } from '@/components/Form';
import { Switch } from '@/components/Switch';
import { getIntlLocale, getLocale, t, type MessageKey } from '@/i18n';
import { errorMessage, unwrap } from '@/lib/ipc';

const PLACEHOLDER_HOSTS = new Set([
  'djinni.co',
  'jobs.dou.ua',
  'robota.ua',
  'www.work.ua',
  'work.ua',
]);

/** Стартовый источник — домашняя страница площадки без поисковых фильтров. */
function isPlaceholderSource(source: SourceDto): boolean {
  try {
    const url = new URL(source.searchUrl);
    return (
      PLACEHOLDER_HOSTS.has(url.hostname.toLowerCase()) &&
      (url.pathname === '/' || url.pathname === '') &&
      !url.search &&
      !url.hash
    );
  } catch {
    return false;
  }
}

const ADAPTER_LABEL_KEYS: Record<AdapterKey, MessageKey> = {
  djinni: 'sources.adapter.djinni',
  dou: 'sources.adapter.dou',
  workua: 'sources.adapter.workua',
  robota: 'sources.adapter.robota',
  generic: 'sources.adapter.generic',
};

function getAdapters(): Array<{ value: AdapterKey; label: string }> {
  return [
    { value: 'djinni', label: t(ADAPTER_LABEL_KEYS.djinni) },
    { value: 'dou', label: t(ADAPTER_LABEL_KEYS.dou) },
    { value: 'workua', label: t(ADAPTER_LABEL_KEYS.workua) },
    { value: 'robota', label: t(ADAPTER_LABEL_KEYS.robota) },
    { value: 'generic', label: t(ADAPTER_LABEL_KEYS.generic) },
  ];
}

// Адаптеры, у которых реализован сбор вакансий (Phase 4). Остальные — Phase 8.
const SUPPORTED_ADAPTERS = new Set<AdapterKey>(['djinni', 'dou', 'robota', 'workua']);

interface FormState {
  name: string;
  searchUrl: string;
  adapterKey: AdapterKey;
  scanIntervalMinutes: string;
  notes: string;
}

function emptyForm(): FormState {
  return {
    name: '',
    searchUrl: '',
    adapterKey: 'generic',
    scanIntervalMinutes: '120',
    notes: '',
  };
}

function formatDate(value: string | null): string {
  if (!value) return t('common.never');
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString(getIntlLocale());
}

function groupCountLabel(count: number): string {
  const locale = getLocale() === 'uk' ? 'uk-UA' : 'ru-RU';
  const form = new Intl.PluralRules(locale).select(count);
  if (form === 'one') return t('sources.groupCount.one');
  if (form === 'few') return t('sources.groupCount.few');
  return t('sources.groupCount.many');
}

interface SourceFormProps {
  initial: SourceDto | null;
  onClose: () => void;
  onSaved: () => void;
}

function SourceForm({ initial, onClose, onSaved }: SourceFormProps): ReactElement {
  const [form, setForm] = useState<FormState>(() =>
    initial
      ? {
          name: initial.name,
          searchUrl: initial.searchUrl,
          adapterKey: initial.adapterKey,
          scanIntervalMinutes: String(initial.scanIntervalMinutes),
          notes: initial.notes ?? '',
        }
      : emptyForm(),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const patch = (update: Partial<FormState>): void => setForm((prev) => ({ ...prev, ...update }));

  const save = async (): Promise<void> => {
    setError('');

    if (!form.name.trim() || !isHttpUrl(form.searchUrl)) {
      setError(t('sources.formError'));
      return;
    }

    const interval = Number(form.scanIntervalMinutes);
    if (!Number.isFinite(interval) || interval < 5 || interval > 10_080) {
      setError(t('sources.interval'));
      return;
    }

    setBusy(true);
    try {
      const payload = {
        name: form.name.trim(),
        searchUrl: form.searchUrl.trim(),
        adapterKey: form.adapterKey,
        scanIntervalMinutes: interval,
        notes: form.notes.trim(),
      };

      if (initial) {
        await unwrap(window.api.sources.update({ ...payload, id: initial.id }));
      } else {
        await unwrap(window.api.sources.create({ ...payload, enabled: true }));
      }

      onSaved();
      onClose();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={initial ? t('sources.editTitle') : t('sources.addTitle')}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="button" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className="button button--primary"
            onClick={() => void save()}
            disabled={busy}
          >
            {busy ? t('common.saving') : t('common.save')}
          </button>
        </>
      }
    >
      <div className="section-stack">
        <TextField
          label={t('sources.name')}
          value={form.name}
          onChange={(value) => patch({ name: value })}
        />
        <TextField
          label={t('sources.url')}
          value={form.searchUrl}
          onChange={(value) => patch({ searchUrl: value })}
          hint={t('sources.urlHint')}
          placeholder="https://"
        />
        <SelectField
          label={t('sources.adapter')}
          value={form.adapterKey}
          onChange={(value) => patch({ adapterKey: value as AdapterKey })}
          options={getAdapters()}
        />
        <TextField
          label={t('sources.interval')}
          type="number"
          min={5}
          max={10_080}
          value={form.scanIntervalMinutes}
          onChange={(value) => patch({ scanIntervalMinutes: value })}
        />
        <TextAreaField
          label={t('sources.notes')}
          value={form.notes}
          onChange={(value) => patch({ notes: value })}
          rows={3}
        />
        {error ? <div className="status-line status-line--error">{error}</div> : null}
      </div>
    </Modal>
  );
}

export function SourcesPage(): ReactElement {
  const [sources, setSources] = useState<SourceDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [editing, setEditing] = useState<SourceDto | null>(null);
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<Record<string, string>>({});
  const [scanStatus, setScanStatus] = useState<ScanStatus | null>(null);
  const previousScanRunning = useRef(false);

  const reload = useCallback(async (): Promise<void> => {
    try {
      const list = await unwrap(window.api.sources.list());
      setSources(list);
      setError('');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    let active = true;

    const tick = async (): Promise<void> => {
      try {
        const result = await window.api.scan.getStatus();
        if (!active || !result.ok) return;
        setScanStatus(result.data);

        if (previousScanRunning.current && !result.data.running) {
          await reload();
        }
        previousScanRunning.current = result.data.running;
      } catch {
        // Фоновый опрос не должен ломать страницу.
      }
    };

    void tick();
    const timer = setInterval(() => void tick(), 1200);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [reload]);

  const groups = useMemo(() => {
    const map = new Map<string, SourceDto[]>();
    for (const source of sources) {
      const list = map.get(source.domain) ?? [];
      list.push(source);
      map.set(source.domain, list);
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [sources]);

  const toggle = async (source: SourceDto): Promise<void> => {
    setBusyId(source.id);
    try {
      await unwrap(window.api.sources.update({ id: source.id, enabled: !source.enabled }));
      await reload();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusyId(null);
    }
  };

  const move = async (source: SourceDto, direction: -1 | 1): Promise<void> => {
    // Перемещаем только внутри своей группы домена, не задевая порядок других источников.
    const group = sources.filter((item) => item.domain === source.domain);
    const groupIndex = group.findIndex((item) => item.id === source.id);
    const neighbour = group[groupIndex + direction];
    if (!neighbour) return;

    const ids = sources.map((item) => item.id);
    const from = ids.indexOf(source.id);
    const to = ids.indexOf(neighbour.id);
    if (from < 0 || to < 0) return;

    const fromId = ids[from];
    const toId = ids[to];
    if (!fromId || !toId) return;
    ids[from] = toId;
    ids[to] = fromId;

    setBusyId(source.id);
    try {
      await unwrap(window.api.sources.reorder(ids));
      await reload();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (source: SourceDto): Promise<void> => {
    if (!window.confirm(t('sources.deleteConfirm'))) return;

    setBusyId(source.id);
    try {
      await unwrap(window.api.sources.remove(source.id));
      setMessage(t('common.saved'));
      await reload();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusyId(null);
    }
  };

  const test = async (source: SourceDto): Promise<void> => {
    setBusyId(source.id);
    try {
      const result = await unwrap(window.api.sources.testUrl(source.searchUrl));
      setTestResults((prev) => ({ ...prev, [source.id]: result.message }));
    } catch (caught) {
      setTestResults((prev) => ({ ...prev, [source.id]: errorMessage(caught) }));
    } finally {
      setBusyId(null);
    }
  };

  const openInBrowser = async (source: SourceDto): Promise<void> => {
    setBusyId(source.id);
    setError('');
    try {
      await unwrap(window.api.browser.open(source.searchUrl));
      setMessage(t('sources.browserOpened'));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusyId(null);
    }
  };

  const scanSource = async (source: SourceDto): Promise<void> => {
    setBusyId(source.id);
    setError('');
    try {
      const status = await unwrap(window.api.scan.startSource(source.id));
      setScanStatus(status);
      previousScanRunning.current = status.running;
      setMessage(t('sources.scanStarted'));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusyId(null);
    }
  };

  // Плавный прогресс: страницы/вакансии дают движение внутри источника,
  // processedSources — между источниками. Не ждём только конца источника.
  const scanPercent = scanStatus
    ? scanStatus.running
      ? Math.min(
          95,
          Math.round(
            ((scanStatus.processedSources +
              Math.min(0.9, scanStatus.pagesScanned * 0.08 + scanStatus.jobsFound * 0.012)) /
              Math.max(1, scanStatus.totalSources)) *
              100,
          ),
        )
      : scanStatus.finishedAt
        ? 100
        : 0
    : 0;

  return (
    <div className="page-stack">
      <div className="toolbar">
        <PageHeader title={t('sources.title')} subtitle={t('sources.subtitle')} />
        <button type="button" className="button button--primary" onClick={() => setCreating(true)}>
          {t('sources.add')}
        </button>
      </div>

      <div className="sources-setup">
        <strong>{t('sources.setupTitle')}</strong>
        <p className="muted-small">{t('sources.setupText')}</p>
      </div>

      {message ? (
        <div className="status-line status-line--success">
          {message === t('sources.scanStarted') ? (
            <>
              {message}{' '}
              <Link className="status-line__link" to="/">
                {t('sources.scanStartedLink')}
              </Link>
            </>
          ) : (
            message
          )}
        </div>
      ) : null}
      {error ? <div className="status-line status-line--error">{error}</div> : null}

      {scanStatus?.running ? (
        <div className="scan-progress panel" role="status" aria-live="polite">
          <div className="scan-progress__top">
            <span className="spinner" aria-hidden="true" />
            <strong>
              {t('sources.scanning')}: {scanStatus.currentSourceName ?? t('sources.scanPreparing')}
            </strong>
            <span className="muted-small">
              {scanStatus.processedSources} / {scanStatus.totalSources}
            </span>
          </div>
          <div
            className={
              scanStatus.running
                ? 'scan-progress__bar scan-progress__bar--running'
                : 'scan-progress__bar'
            }
          >
            <span style={{ width: `${scanPercent}%` }} />
          </div>
          <p className="muted-small">
            {t('sources.scanPages')}: {scanStatus.pagesScanned} · {t('sources.scanFound')}:{' '}
            {scanStatus.jobsFound} · {t('sources.scanCreated')}: {scanStatus.jobsCreated} ·{' '}
            {t('sources.scanUpdated')}: {scanStatus.jobsUpdated}
          </p>
          {scanStatus.lastError ? (
            <div className="status-line status-line--error">{scanStatus.lastError}</div>
          ) : null}
        </div>
      ) : scanStatus?.finishedAt ? (
        <div className="status-line status-line--success">
          {t('sources.scanFinished')}: {t('sources.scanFound').toLowerCase()} {scanStatus.jobsFound}
          , {t('sources.scanCreated').toLowerCase()} {scanStatus.jobsCreated}.{' '}
          <Link className="status-line__link" to="/vacancies">
            {t('sources.scanOpenVacancies')}
          </Link>
        </div>
      ) : null}

      {loading ? (
        <p className="muted">{t('common.loading')}</p>
      ) : sources.length === 0 ? (
        <EmptyState title={t('sources.empty.title')} text={t('sources.empty.text')} />
      ) : (
        <div className="source-groups">
          {groups.map(([domain, items]) => (
            <section key={domain}>
              <div className="source-group__header">
                <h2 className="source-group__title">{domain}</h2>
                <span className="source-group__count">
                  {items.length} {groupCountLabel(items.length)}
                </span>
              </div>

              <div className="source-list">
                {items.map((source) => (
                  <div
                    key={source.id}
                    className={source.enabled ? 'source-row' : 'source-row source-row--disabled'}
                  >
                    <div className="source-row__toggle">
                      <Switch
                        checked={source.enabled}
                        onChange={() => void toggle(source)}
                        label={source.enabled ? t('sources.disable') : t('sources.enable')}
                      />
                      <span className="source-row__toggle-label">
                        {source.enabled ? t('sources.enabled') : t('sources.disabled')}
                      </span>
                    </div>

                    <div className="source-row__main">
                      <span className="source-row__name">
                        {source.name}
                        <span className="adapter-tag">
                          {t(ADAPTER_LABEL_KEYS[source.adapterKey])}
                        </span>
                        <Badge
                          tone={SUPPORTED_ADAPTERS.has(source.adapterKey) ? 'success' : 'warning'}
                        >
                          {SUPPORTED_ADAPTERS.has(source.adapterKey)
                            ? t('sources.status.ready')
                            : t('sources.status.soon')}
                        </Badge>
                      </span>
                      <span className="source-row__url" title={source.searchUrl}>
                        {source.searchUrl}
                      </span>
                      {isPlaceholderSource(source) ? (
                        <span className="source-row__hint">{t('sources.placeholderHint')}</span>
                      ) : null}
                      <span className="source-row__meta">
                        <span>
                          {t('sources.lastScan')}: {formatDate(source.lastScanAt)}
                        </span>
                        {source.lastError ? (
                          <span className="source-row__error">{source.lastError}</span>
                        ) : null}
                        {testResults[source.id] ? <span>{testResults[source.id]}</span> : null}
                      </span>
                    </div>

                    <div className="source-row__actions">
                      <button
                        type="button"
                        className="button button--small button--ghost"
                        onClick={() => void move(source, -1)}
                        disabled={busyId === source.id}
                        aria-label={t('sources.moveUp')}
                        title={t('sources.moveUp')}
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        className="button button--small button--ghost"
                        onClick={() => void move(source, 1)}
                        disabled={busyId === source.id}
                        aria-label={t('sources.moveDown')}
                        title={t('sources.moveDown')}
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        className="button button--small button--ghost"
                        onClick={() => void openInBrowser(source)}
                        disabled={busyId === source.id}
                        title={t('sources.openInBrowser')}
                      >
                        {t('sources.browser')}
                      </button>
                      <button
                        type="button"
                        className="button button--small"
                        onClick={() => void test(source)}
                        disabled={busyId === source.id}
                      >
                        {busyId === source.id ? t('sources.testing') : t('sources.test')}
                      </button>
                      <button
                        type="button"
                        className="button button--small"
                        onClick={() => void scanSource(source)}
                        disabled={
                          scanStatus?.running === true ||
                          busyId === source.id ||
                          !SUPPORTED_ADAPTERS.has(source.adapterKey) ||
                          isPlaceholderSource(source)
                        }
                        title={
                          isPlaceholderSource(source)
                            ? t('sources.scanNeedsUrl')
                            : SUPPORTED_ADAPTERS.has(source.adapterKey)
                              ? t('sources.scan')
                              : t('sources.scanUnavailable')
                        }
                      >
                        {scanStatus?.running && scanStatus.currentSourceId === source.id ? (
                          <>
                            <span className="spinner spinner--small" aria-hidden="true" />{' '}
                            {t('sources.scanningShort')}
                          </>
                        ) : (
                          t('sources.scan')
                        )}
                      </button>
                      <button
                        type="button"
                        className="button button--small button--ghost"
                        onClick={() => setEditing(source)}
                      >
                        {t('common.edit')}
                      </button>
                      <button
                        type="button"
                        className="button button--small button--danger"
                        onClick={() => void remove(source)}
                        disabled={busyId === source.id}
                      >
                        {t('common.delete')}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      {creating ? (
        <SourceForm
          initial={null}
          onClose={() => setCreating(false)}
          onSaved={() => {
            setMessage(t('common.saved'));
            void reload();
          }}
        />
      ) : null}

      {editing ? (
        <SourceForm
          initial={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setMessage(t('common.saved'));
            void reload();
          }}
        />
      ) : null}
    </div>
  );
}
