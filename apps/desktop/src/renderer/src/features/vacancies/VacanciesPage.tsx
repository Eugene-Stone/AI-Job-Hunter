import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { ReactElement } from 'react';
import { JOB_STATUSES, type JobStatus } from '@ai-job-hunter/domain';
import type {
  ApplicationBatchStatus,
  ApplicationDryRunResult,
  ApplicationReadiness,
  ApplicationSubmitResult,
  AvailabilityStatus,
  CoverLetterBatchStatus,
  CoverLetterLanguage,
  DetectedAnalysis,
  Evaluation,
  EvaluationRunStatus,
  JobDetail,
  JobListItem,
  SourceDto,
  VacancyListInput,
} from '@shared/contracts';
import { PageHeader } from '@/components/PageHeader';
import { EmptyState } from '@/components/EmptyState';
import { Badge } from '@/components/Badge';
import { Modal } from '@/components/Modal';
import { SelectField, TextField } from '@/components/Form';
import { t, type MessageKey } from '@/i18n';
import { isPersonalEdition } from '@shared/edition';
import { errorMessage, unwrap } from '@/lib/ipc';

const STATUS_OPTIONS = [
  { value: '', label: t('vacancies.allStatuses') },
  ...JOB_STATUSES.map((status) => ({
    value: status,
    label: t(`status.${status}` as MessageKey),
  })),
];

const SALARY_PERIOD_KEYS: Record<string, MessageKey> = {
  monthly: 'salary.monthly',
  hourly: 'salary.hourly',
  annual: 'salary.annual',
  daily: 'salary.daily',
};

function statusLabel(status: string): string {
  if ((JOB_STATUSES as readonly string[]).includes(status)) {
    return t(`status.${status}` as MessageKey);
  }
  return status;
}

function adapterLabelForKey(key: string | null | undefined): string | null {
  return key ? t(`sources.adapter.${key}` as MessageKey) : null;
}

function rowStatus(item: { status: string; applicationAvailable: boolean | null }): {
  label: string;
  tone: 'neutral' | 'success' | 'warning' | 'danger';
} {
  // После проверки доступности «Найдена» уже неполная информация:
  // показываем, что вакансия реально доступна для отклика.
  if (item.status === 'DISCOVERED' && item.applicationAvailable === true) {
    return { label: t('status.READY_TO_APPLY'), tone: 'success' };
  }
  if (item.status === 'DISCOVERED' && item.applicationAvailable === null) {
    return { label: t('status.UNCHECKED'), tone: 'neutral' };
  }
  return { label: statusLabel(item.status), tone: statusTone(item.status) };
}

function VacancyRow({
  item,
  index,
  onOpen,
  onExclude,
}: {
  item: JobListItem;
  index: number;
  onOpen: (id: string) => void;
  onExclude: (id: string) => void;
}): ReactElement {
  const badge = rowStatus(item);
  const canExclude = ['DISCOVERED', 'MATCH', 'REVIEW'].includes(item.status);

  return (
    <div
      className="vacancy-row"
      role="button"
      tabIndex={0}
      onClick={() => onOpen(item.id)}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onOpen(item.id);
        }
      }}
    >
      <span className="vacancy-row__index" aria-hidden="true">
        {index}
      </span>
      <span className="vacancy-row__main">
        <span className="vacancy-row__title">{item.title}</span>
        <span className="vacancy-row__meta">
          {[item.sourceName, item.company ?? t('vacancies.companyMissing'), item.location]
            .filter(Boolean)
            .join(' · ')}
        </span>
        {item.appliedAt ? (
          <span className="vacancy-row__reason vacancy-row__reason--applied">
            {t('vacancies.appliedDetected')}: {formatDate(item.appliedAt)}
          </span>
        ) : item.rejectionReason ? (
          <span className="vacancy-row__reason">{item.rejectionReason}</span>
        ) : null}
      </span>
      <span className="vacancy-row__side">
        <span className="vacancy-row__salary">{formatSalary(item)}</span>
        <Badge tone={formBadge(item).tone}>{formBadge(item).label}</Badge>
        <Badge tone={badge.tone}>{badge.label}</Badge>
        <span className="muted-small">{formatDate(item.discoveredAt)}</span>
        {canExclude ? (
          <button
            type="button"
            className="button button--small button--danger vacancy-row__exclude"
            onClick={(event) => {
              event.stopPropagation();
              onExclude(item.id);
            }}
          >
            {t('vacancies.exclude')}
          </button>
        ) : null}
      </span>
    </div>
  );
}

function formBadge(item: JobListItem): {
  label: string;
  tone: 'neutral' | 'success' | 'warning' | 'danger';
} {
  if (item.formClassification === 'SIMPLE') {
    return { label: t('vacancies.formBadgeSimple'), tone: 'success' };
  }
  if (item.formClassification === 'COMPLEX') {
    return { label: t('vacancies.formBadgeComplex'), tone: 'warning' };
  }
  if (item.formClassification === 'UNSUPPORTED') {
    return { label: t('vacancies.formBadgeUnsupported'), tone: 'danger' };
  }
  return { label: t('vacancies.formBadgeUnknown'), tone: 'neutral' };
}

function statusTone(status: string): 'neutral' | 'success' | 'warning' | 'danger' {
  switch (status) {
    case 'MATCH':
    case 'APPLIED':
      return 'success';
    case 'REVIEW':
    case 'SUBMISSION_UNCONFIRMED':
    case 'EVALUATION_PENDING':
      return 'warning';
    case 'REJECTED':
    case 'APPLICATION_FAILED':
      return 'danger';
    default:
      return 'neutral';
  }
}

function formatSalary(item: JobListItem): string {
  if (item.salaryMin === null && item.salaryMax === null) return '—';

  const range =
    item.salaryMin !== null && item.salaryMax !== null
      ? `${item.salaryMin}–${item.salaryMax}`
      : String(item.salaryMin ?? item.salaryMax);

  const currency = item.salaryCurrency ?? '';
  const periodKey = item.salaryPeriod ? SALARY_PERIOD_KEYS[item.salaryPeriod] : undefined;
  const period = periodKey ? t(periodKey) : item.salaryPeriod;

  return [range, currency, period].filter(Boolean).join(' ');
}

function formatDate(value: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString('ru-RU');
}

export function VacanciesPage(): ReactElement {
  const [sources, setSources] = useState<SourceDto[]>([]);
  const [items, setItems] = useState<JobListItem[]>([]);
  const [rejectedItems, setRejectedItems] = useState<JobListItem[]>([]);
  const [unavailableItems, setUnavailableItems] = useState<JobListItem[]>([]);
  const [appliedItems, setAppliedItems] = useState<JobListItem[]>([]);
  const [complexItems, setComplexItems] = useState<JobListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [totalAll, setTotalAll] = useState(0);
  const [available, setAvailable] = useState(0);
  const [unchecked, setUnchecked] = useState(0);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [sourceId, setSourceId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [selected, setSelected] = useState<JobDetail | null>(null);
  const [detailError, setDetailError] = useState('');
  const [message, setMessage] = useState('');
  const [evaluating, setEvaluating] = useState(false);
  const [analysisBusy, setAnalysisBusy] = useState(false);
  const [analysisMessage, setAnalysisMessage] = useState('');
  const [readiness, setReadiness] = useState<ApplicationReadiness | null>(null);
  const [readinessCache, setReadinessCache] = useState<Record<string, ApplicationReadiness>>({});
  const [readinessBusy, setReadinessBusy] = useState(false);
  const [dryRunBusy, setDryRunBusy] = useState(false);
  const [dryRunReport, setDryRunReport] = useState<ApplicationDryRunResult | null>(null);
  const [letterBusy, setLetterBusy] = useState(false);
  const [letterCopied, setLetterCopied] = useState(false);
  const [letterLanguage, setLetterLanguage] = useState<CoverLetterLanguage>('auto');
  const [letterEditing, setLetterEditing] = useState(false);
  const [letterDraft, setLetterDraft] = useState('');
  const [letterSaving, setLetterSaving] = useState(false);
  const [letterBatch, setLetterBatch] = useState<CoverLetterBatchStatus | null>(null);
  const [letterBatchBusy, setLetterBatchBusy] = useState(false);
  const [letterBatchStopping, setLetterBatchStopping] = useState(false);
  const [hideLetterBatchPanel, setHideLetterBatchPanel] = useState(false);
  const [submitBusy, setSubmitBusy] = useState(false);
  const [retryBusy, setRetryBusy] = useState(false);
  const [reconcileBusy, setReconcileBusy] = useState(false);
  const [reconcileMessage, setReconcileMessage] = useState('');
  const [submitReport, setSubmitReport] = useState<ApplicationSubmitResult | null>(null);
  const [realSubmissionEnabled, setRealSubmissionEnabled] = useState(false);
  const [maxPerRun, setMaxPerRun] = useState(0);
  const [batchStatus, setBatchStatus] = useState<ApplicationBatchStatus | null>(null);
  const [batchBusy, setBatchBusy] = useState(false);
  const [batchStopping, setBatchStopping] = useState(false);
  const previousBatchRunning = useRef(false);
  const batchSignature = useRef('');
  const [evalBusy, setEvalBusy] = useState(false);
  const [evalRun, setEvalRun] = useState<EvaluationRunStatus | null>(null);
  const previousEvalRunning = useRef(false);
  const [availability, setAvailability] = useState<AvailabilityStatus | null>(null);
  const [availabilityBusy, setAvailabilityBusy] = useState(false);
  const [hideEvalPanel, setHideEvalPanel] = useState(false);
  const [hideBatchPanel, setHideBatchPanel] = useState(false);
  const [hideAvailabilityPanel, setHideAvailabilityPanel] = useState(false);
  const previousAvailabilityRunning = useRef(false);
  const availabilitySignature = useRef('');
  const selectedRef = useRef<JobDetail | null>(null);

  useEffect(() => {
    selectedRef.current = selected;
  }, [selected]);

  useEffect(() => {
    let active = true;
    const load = async (): Promise<void> => {
      try {
        const result = await window.api.limits.getSettings();
        if (active && result.ok) {
          setRealSubmissionEnabled(result.data.allowRealSubmission);
          setMaxPerRun(result.data.maxApplicationsPerRun);
        }
      } catch {
        // Настройка не должна ломать страницу.
      }
    };
    void load();
    const onChange = (): void => void load();
    window.addEventListener('ajh:limits-changed', onChange);
    return () => {
      active = false;
      window.removeEventListener('ajh:limits-changed', onChange);
    };
  }, []);

  const refreshReadiness = useCallback(async (jobId: string): Promise<void> => {
    if (!isPersonalEdition) return;
    try {
      const result = await unwrap(window.api.applications.check(jobId));
      setReadiness(result);
      setReadinessCache((prev) => ({ ...prev, [jobId]: result }));

      // Проверка могла сохранить разбор формы — обновляем карточку,
      // чтобы блок «Форма отклика» появился сразу.
      try {
        const detail = await unwrap(window.api.vacancies.get(jobId));
        setSelected((prev) => (prev?.id === jobId ? detail : prev));
      } catch {
        // Если карточку закрыли, ничего не делаем.
      }
    } catch {
      // Автоматическое обновление не должно показывать ошибку поверх карточки.
    }
  }, []);

  const reload = useCallback(async (): Promise<void> => {
    const filters: VacancyListInput = { limit: 50, offset: 0 };
    if (search.trim()) filters.search = search.trim();
    if (status) filters.status = status as JobStatus;
    if (sourceId) filters.sourceId = sourceId;

    try {
      const result = await unwrap(window.api.vacancies.list(filters));
      setItems(result.items);
      setTotal(result.total);
      setTotalAll(result.totalAll);
      setAvailable(result.available);
      setUnchecked(result.unchecked);
      setError('');

      try {
        const [rejected, unavailable, applied, complex] = await Promise.all([
          unwrap(window.api.vacancies.list({ hiddenGroup: 'rejected', limit: 5000, offset: 0 })),
          unwrap(window.api.vacancies.list({ hiddenGroup: 'unavailable', limit: 5000, offset: 0 })),
          unwrap(window.api.vacancies.list({ hiddenGroup: 'applied', limit: 5000, offset: 0 })),
          unwrap(window.api.vacancies.list({ hiddenGroup: 'complex', limit: 5000, offset: 0 })),
        ]);
        setRejectedItems(rejected.items);
        setUnavailableItems(unavailable.items);
        setAppliedItems(applied.items);
        setComplexItems(complex.items);
      } catch {
        // Скрытые списки не должны ломать основной экран.
      }
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setLoading(false);
    }
  }, [search, status, sourceId]);

  useEffect(() => {
    const timer = setTimeout(() => void reload(), 250);
    return () => clearTimeout(timer);
  }, [reload]);

  useEffect(() => {
    let active = true;
    window.api.sources
      .list()
      .then((result) => {
        if (active && result.ok) setSources(result.data);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const openDetail = async (id: string): Promise<void> => {
    setDetailError('');
    setAnalysisMessage('');
    setDryRunReport(null);
    setSubmitReport(null);
    setReconcileMessage('');
    setLetterCopied(false);
    setLetterLanguage('auto');
    setLetterEditing(false);
    setLetterDraft('');
    setReadiness(readinessCache[id] ?? null);
    try {
      const detail = await unwrap(window.api.vacancies.get(id));
      setSelected(detail);

      // Готовность считаем сразу при открытии, если после сканирования уже есть
      // доступность и разбор формы. Это локальный расчёт без AI и без лишнего клика.
      const canAutoCheck =
        detail.applicationAvailable !== null &&
        (detail.formAnalysis !== null || detail.evaluation !== null) &&
        (detail.status === 'DISCOVERED' || detail.status === 'MATCH' || detail.status === 'REVIEW');

      if (isPersonalEdition && !readinessCache[id] && canAutoCheck) {
        setReadinessBusy(true);
        try {
          await refreshReadiness(id);
        } finally {
          setReadinessBusy(false);
        }
      }
    } catch (caught) {
      setDetailError(errorMessage(caught));
    }
  };

  const excludeItem = async (id: string, nextId?: string): Promise<void> => {
    if (!window.confirm(t('vacancies.excludeConfirm'))) return;
    setError('');
    try {
      await unwrap(window.api.vacancies.exclude(id));
      await reload();
      if (nextId) {
        // Не закрываем модалку: сразу открываем следующую вакансию из того же списка.
        await openDetail(nextId);
      } else if (selected?.id === id) {
        setSelected(null);
      }
    } catch (caught) {
      setError(errorMessage(caught));
    }
  };

  const openOriginal = async (): Promise<void> => {
    if (!selected) return;
    const result = await unwrap(window.api.vacancies.open(selected.id));
    if (!result.opened) {
      setDetailError(result.message ?? t('common.error'));
    }
  };

  // Навигация по тому списку, из которого открыта вакансия: основной список
  // или один из скрытых аккордеонов. Модалка при этом не закрывается.
  const navigationGroups = [
    { label: t('vacancies.mainList'), list: items },
    { label: t('vacancies.complexTitle'), list: complexItems },
    { label: t('vacancies.appliedTitle'), list: appliedItems },
    { label: t('vacancies.unavailableTitle'), list: unavailableItems },
    { label: t('vacancies.rejectedTitle'), list: rejectedItems },
  ];
  const navigationGroup = selected
    ? navigationGroups.find((group) => group.list.some((item) => item.id === selected.id))
    : undefined;
  const navigationList = navigationGroup?.list ?? [];
  const selectedListLabel = navigationGroup?.label ?? null;
  const selectedIndex = selected ? navigationList.findIndex((item) => item.id === selected.id) : -1;
  const navigateSelected = (offset: number): void => {
    if (selectedIndex < 0) return;
    const target = navigationList[selectedIndex + offset];
    if (target) void openDetail(target.id);
  };
  const selectedCanExclude = selected
    ? ['DISCOVERED', 'MATCH', 'REVIEW'].includes(selected.status)
    : false;
  // Вакансии из архивных аккордеонов: по ним уже всё решено, поэтому
  // проверка формы, готовности и повторная оценка AI там не нужны.
  const selectedIsArchived = selected
    ? appliedItems.some((item) => item.id === selected.id) ||
      unavailableItems.some((item) => item.id === selected.id) ||
      rejectedItems.some((item) => item.id === selected.id)
    : false;
  // Новое письмо можно формировать только в основном списке и «Сложных формах».
  // В архивных аккордеонах показываем только сохранённое письмо.
  const selectedCanGenerateLetter = selected
    ? !selectedIsArchived &&
      (items.some((item) => item.id === selected.id) ||
        complexItems.some((item) => item.id === selected.id))
    : false;
  const batchAdapterLabel =
    adapterLabelForKey(batchStatus?.currentJobAdapterKey) ??
    batchStatus?.currentJobSourceName ??
    null;
  const letterBatchAdapterLabel =
    adapterLabelForKey(letterBatch?.currentJobAdapterKey) ??
    letterBatch?.currentJobSourceName ??
    null;
  const evalAdapterLabel =
    adapterLabelForKey(evalRun?.currentJobAdapterKey) ?? evalRun?.currentJobSourceName ?? null;
  const availabilityAdapterLabel =
    adapterLabelForKey(availability?.currentJobAdapterKey) ??
    availability?.currentJobSourceName ??
    null;

  useEffect(() => {
    let active = true;

    const tick = async (): Promise<void> => {
      try {
        const result = await window.api.evaluation.getStatus();
        if (!active || !result.ok) return;
        setEvalRun(result.data);
        if (result.data.running) setHideEvalPanel(false);

        if (previousEvalRunning.current && !result.data.running) {
          await reload();

          const current = selectedRef.current;
          if (current) {
            try {
              const detail = await unwrap(window.api.vacancies.get(current.id));
              setSelected(detail);
              if (detail.status === 'MATCH' || detail.status === 'REVIEW') {
                await refreshReadiness(detail.id);
              } else {
                setReadiness(null);
                setReadinessCache((prev) => {
                  const next = { ...prev };
                  delete next[detail.id];
                  return next;
                });
              }
            } catch {
              // Карточка могла быть закрыта или вакансия удалена.
            }
          }
        }
        previousEvalRunning.current = result.data.running;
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
  }, [reload, refreshReadiness]);

  useEffect(() => {
    let active = true;
    let reloadInFlight = false;

    const tick = async (): Promise<void> => {
      try {
        const result = await window.api.availability.getStatus();
        if (!active || !result.ok) return;
        setAvailability(result.data);
        if (result.data.running) setHideAvailabilityPanel(false);

        // Обновляем список по мере проверки, а не только в конце: иначе
        // пользователь видит «Форма: не проверена / Не проверено» у всех
        // вакансий, пока фоновая проверка уже прошла половину списка.
        const signature = [
          result.data.processed,
          result.data.available,
          result.data.unavailable,
          result.data.alreadyApplied,
          result.data.failed,
        ].join(':');
        const finished = previousAvailabilityRunning.current && !result.data.running;

        if ((result.data.running && signature !== availabilitySignature.current) || finished) {
          availabilitySignature.current = result.data.running ? signature : '';
          if (!reloadInFlight) {
            reloadInFlight = true;
            try {
              await reload();
            } finally {
              reloadInFlight = false;
            }
          }
        }

        previousAvailabilityRunning.current = result.data.running;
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
  }, [reload]);

  useEffect(() => {
    if (!isPersonalEdition) return;
    let active = true;
    let reloadInFlight = false;

    const tick = async (): Promise<void> => {
      try {
        const result = await window.api.applications.batchStatus();
        if (!active || !result.ok) return;
        setBatchStatus(result.data);
        if (result.data.running) setHideBatchPanel(false);
        else setBatchStopping(false);

        // Перестраиваем списки по мере отправки: вакансия должна перейти
        // в «Уже откликались» сразу после подтверждения, а не в конце пачки.
        const signature = [
          result.data.processed,
          result.data.submitted,
          result.data.unconfirmed,
          result.data.failed,
          result.data.skipped,
        ].join(':');
        const finished = previousBatchRunning.current && !result.data.running;

        if ((result.data.running && signature !== batchSignature.current) || finished) {
          batchSignature.current = result.data.running ? signature : '';
          if (!reloadInFlight) {
            reloadInFlight = true;
            try {
              await reload();
            } finally {
              reloadInFlight = false;
            }
          }
        }

        previousBatchRunning.current = result.data.running;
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
  }, [reload]);

  useEffect(() => {
    let active = true;

    const tick = async (): Promise<void> => {
      try {
        const result = await window.api.coverLetters.batchStatus();
        if (!active || !result.ok) return;
        setLetterBatch(result.data);
        if (result.data.running) setHideLetterBatchPanel(false);
        else setLetterBatchStopping(false);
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
  }, []);

  const startLetterBatch = async (): Promise<void> => {
    const count = letterBatch?.available ?? 0;
    if (count <= 0) return;
    if (!window.confirm(t('applications.letterBatchConfirm').replace('{count}', String(count)))) {
      return;
    }
    setHideLetterBatchPanel(false);
    setLetterBatchStopping(false);
    setLetterBatchBusy(true);
    setError('');
    try {
      setLetterBatch(await unwrap(window.api.coverLetters.batchStart()));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setLetterBatchBusy(false);
    }
  };

  const stopLetterBatch = async (): Promise<void> => {
    setLetterBatchBusy(true);
    setLetterBatchStopping(true);
    try {
      setLetterBatch(await unwrap(window.api.coverLetters.batchStop()));
    } catch (caught) {
      setLetterBatchStopping(false);
      setError(errorMessage(caught));
    } finally {
      setLetterBatchBusy(false);
    }
  };

  const startBatch = async (): Promise<void> => {
    setHideBatchPanel(false);
    setBatchStopping(false);
    const count = maxPerRun > 0 ? maxPerRun : 1;
    if (!window.confirm(t('applications.batchConfirm').replace('{count}', String(count)))) return;
    setBatchBusy(true);
    setError('');
    try {
      const result = await unwrap(window.api.applications.batchStart());
      setBatchStatus(result);
      previousBatchRunning.current = true;
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBatchBusy(false);
    }
  };

  const stopBatch = async (): Promise<void> => {
    setBatchBusy(true);
    // Держим «Остановка…» до тех пор, пока фоновый опрос не увидит running=false:
    // сам IPC-вызов возвращается сразу, а текущая отправка может ещё завершаться.
    setBatchStopping(true);
    try {
      setBatchStatus(await unwrap(window.api.applications.batchStop()));
    } catch (caught) {
      setBatchStopping(false);
      setError(errorMessage(caught));
    } finally {
      setBatchBusy(false);
    }
  };

  const startAvailability = async (): Promise<void> => {
    setHideAvailabilityPanel(false);
    setAvailabilityBusy(true);
    setError('');
    try {
      const result = await unwrap(window.api.availability.start());
      setAvailability(result);
      previousAvailabilityRunning.current = true;
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setAvailabilityBusy(false);
    }
  };

  const stopAvailability = async (): Promise<void> => {
    setAvailabilityBusy(true);
    try {
      setAvailability(await unwrap(window.api.availability.stop()));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setAvailabilityBusy(false);
    }
  };

  const startEvaluation = async (): Promise<void> => {
    setHideEvalPanel(false);
    setEvalBusy(true);
    setError('');
    try {
      const status = await unwrap(window.api.evaluation.start());
      setEvalRun(status);
      previousEvalRunning.current = true;
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setEvalBusy(false);
    }
  };

  const stopEvaluation = async (): Promise<void> => {
    setEvalBusy(true);
    try {
      setEvalRun(await unwrap(window.api.evaluation.stop()));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setEvalBusy(false);
    }
  };

  const evaluateSelected = async (): Promise<void> => {
    if (!selected) return;
    setEvaluating(true);
    setDetailError('');
    try {
      await unwrap(window.api.evaluation.run(selected.id));
      const detail = await unwrap(window.api.vacancies.get(selected.id));
      setSelected(detail);
      if (detail.status === 'MATCH' || detail.status === 'REVIEW') {
        await refreshReadiness(detail.id);
      } else {
        setReadiness(null);
        setReadinessCache((prev) => {
          const next = { ...prev };
          delete next[detail.id];
          return next;
        });
      }
      await reload();
    } catch (caught) {
      setDetailError(errorMessage(caught));
    } finally {
      setEvaluating(false);
    }
  };

  const retrySelected = async (): Promise<void> => {
    if (!selected) return;
    setEvaluating(true);
    setDetailError('');
    try {
      await unwrap(window.api.evaluation.retry(selected.id));
      const detail = await unwrap(window.api.vacancies.get(selected.id));
      setSelected(detail);
      if (detail.status === 'MATCH' || detail.status === 'REVIEW') {
        await refreshReadiness(detail.id);
      } else {
        setReadiness(null);
        setReadinessCache((prev) => {
          const next = { ...prev };
          delete next[detail.id];
          return next;
        });
      }
      await reload();
    } catch (caught) {
      setDetailError(errorMessage(caught));
    } finally {
      setEvaluating(false);
    }
  };

  const generateLetter = async (): Promise<void> => {
    if (!selected) return;
    setLetterBusy(true);
    setDetailError('');
    setLetterCopied(false);
    try {
      await unwrap(window.api.coverLetters.generate(selected.id, letterLanguage));
      const detail = await unwrap(window.api.vacancies.get(selected.id));
      setSelected(detail);
      const status = await window.api.coverLetters.batchStatus();
      if (status.ok) setLetterBatch(status.data);
    } catch (caught) {
      setDetailError(errorMessage(caught));
    } finally {
      setLetterBusy(false);
    }
  };

  const copyLetter = async (): Promise<void> => {
    const letter = selected?.generatedCoverLetter;
    if (!letter) return;
    try {
      const result = await unwrap(window.api.app.copyText(letter.text));
      if (result.copied) {
        setLetterCopied(true);
        window.setTimeout(() => setLetterCopied(false), 1600);
      }
    } catch (caught) {
      setDetailError(errorMessage(caught));
    }
  };

  const startEditLetter = (): void => {
    if (!selected?.generatedCoverLetter) return;
    setLetterDraft(selected.generatedCoverLetter.text);
    setLetterEditing(true);
    setLetterCopied(false);
  };

  const cancelEditLetter = (): void => {
    setLetterEditing(false);
    setLetterDraft('');
  };

  const saveLetter = async (): Promise<void> => {
    if (!selected) return;
    setLetterSaving(true);
    setDetailError('');
    try {
      await unwrap(window.api.coverLetters.save(selected.id, letterDraft));
      const detail = await unwrap(window.api.vacancies.get(selected.id));
      setSelected(detail);
      setLetterEditing(false);
      setLetterDraft('');
    } catch (caught) {
      setDetailError(errorMessage(caught));
    } finally {
      setLetterSaving(false);
    }
  };

  const runDryRun = async (): Promise<void> => {
    if (!selected) return;
    setDryRunBusy(true);
    setDetailError('');
    setDryRunReport(null);
    try {
      setDryRunReport(await unwrap(window.api.applications.dryRun(selected.id)));
    } catch (caught) {
      setDetailError(errorMessage(caught));
    } finally {
      setDryRunBusy(false);
    }
  };

  const runSubmit = async (): Promise<void> => {
    if (!selected) return;
    if (!window.confirm(t('application.submitConfirm'))) return;
    setSubmitBusy(true);
    setDetailError('');
    setSubmitReport(null);
    try {
      const result = await unwrap(window.api.applications.submit(selected.id));
      setSubmitReport(result);
      if (result.status === 'SUBMITTED') {
        setReadiness(null);
        setReadinessCache((prev) => {
          const next = { ...prev };
          delete next[selected.id];
          return next;
        });
      }
      const detail = await unwrap(window.api.vacancies.get(selected.id));
      setSelected(detail);
      await reload();
    } catch (caught) {
      setDetailError(errorMessage(caught));
    } finally {
      setSubmitBusy(false);
    }
  };

  const openDryRunScreenshot = async (): Promise<void> => {
    if (!selected) return;
    try {
      const result = await unwrap(window.api.applications.openScreenshot(selected.id));
      if (!result.opened) setDetailError(result.message ?? t('common.error'));
    } catch (caught) {
      setDetailError(errorMessage(caught));
    }
  };

  const reconcileUnconfirmed = async (): Promise<void> => {
    if (!selected) return;
    setReconcileBusy(true);
    setDetailError('');
    setReconcileMessage('');
    try {
      const result = await unwrap(window.api.applications.reconcile(selected.id));
      setReconcileMessage(result.message);
      if (result.status === 'APPLIED') {
        const detail = await unwrap(window.api.vacancies.get(selected.id));
        setSelected(detail);
        setSubmitReport(null);
        await reload();
      }
    } catch (caught) {
      setDetailError(errorMessage(caught));
    } finally {
      setReconcileBusy(false);
    }
  };

  const retryUnconfirmed = async (): Promise<void> => {
    if (!selected) return;
    if (!window.confirm(t('application.retryConfirm'))) return;
    setRetryBusy(true);
    setDetailError('');
    try {
      await unwrap(window.api.applications.retry(selected.id));
      const detail = await unwrap(window.api.vacancies.get(selected.id));
      setSelected(detail);
      setSubmitReport(null);
      await reload();
    } catch (caught) {
      setDetailError(errorMessage(caught));
    } finally {
      setRetryBusy(false);
    }
  };

  const inspectForm = async (): Promise<void> => {
    if (!selected) return;
    setAnalysisBusy(true);
    setDetailError('');
    setAnalysisMessage('');
    try {
      const analyzed = await unwrap(window.api.vacancies.analyzeForm(selected.id));
      setAnalysisMessage(
        analyzed.classification === 'COMPLEX'
          ? t('vacancies.formComplex')
          : analyzed.classification === 'UNSUPPORTED'
            ? t('vacancies.formUnsupported')
            : t('vacancies.formAdded'),
      );

      // Анализ формы мог изменить доступность/статус. Пересчитываем готовность
      // и оставляем чек-лист на экране, а не скрываем его.
      await refreshReadiness(selected.id);
      setSelected(await unwrap(window.api.vacancies.get(selected.id)));
      await reload();
    } catch (caught) {
      setDetailError(errorMessage(caught));
    } finally {
      setAnalysisBusy(false);
    }
  };

  const clearHistory = async (): Promise<void> => {
    if (!window.confirm(t('vacancies.clearConfirm'))) return;
    setError('');
    try {
      const result = await unwrap(window.api.vacancies.clearHistory());
      setItems([]);
      setRejectedItems([]);
      setUnavailableItems([]);
      setAppliedItems([]);
      setTotal(0);
      setTotalAll(0);
      setAvailable(0);
      setUnchecked(0);
      setSelected(null);
      setAnalysisMessage('');
      setDetailError('');
      setReadiness(null);
      setEvalRun(null);
      setAvailability(null);
      setBatchStatus(null);
      setHideEvalPanel(false);
      setHideBatchPanel(false);
      setHideAvailabilityPanel(false);
      setReadinessCache({});
      setMessage(`${t('vacancies.cleared')} (${result.jobsDeleted})`);
    } catch (caught) {
      setError(errorMessage(caught));
    }
  };

  const checkReadiness = async (): Promise<void> => {
    if (!selected) return;
    setReadinessBusy(true);
    setDetailError('');
    try {
      const result = await unwrap(window.api.applications.check(selected.id));
      setReadiness(result);
      setReadinessCache((prev) => ({ ...prev, [selected.id]: result }));
      await reload();
    } catch (caught) {
      setDetailError(errorMessage(caught));
    } finally {
      setReadinessBusy(false);
    }
  };

  const hasFilters = Boolean(search.trim() || status || sourceId);

  return (
    <div className="page-stack">
      <PageHeader title={t('vacancies.title')} subtitle={t('vacancies.subtitle')} />

      {message ? <div className="status-line status-line--success">{message}</div> : null}
      {error ? <div className="status-line status-line--error">{error}</div> : null}
      {detailError ? <div className="status-line status-line--error">{detailError}</div> : null}

      <section className="panel">
        <div className="form-grid form-grid--3">
          <TextField
            label={t('vacancies.search')}
            value={search}
            onChange={setSearch}
            placeholder={t('vacancies.search')}
          />
          <SelectField
            label={t('vacancies.statusFilter')}
            value={status}
            onChange={setStatus}
            options={STATUS_OPTIONS}
          />
          <SelectField
            label={t('vacancies.sourceFilter')}
            value={sourceId}
            onChange={setSourceId}
            options={[
              { value: '', label: t('vacancies.allSources') },
              ...sources.map((source) => ({ value: source.id, label: source.name })),
            ]}
          />
        </div>

        <div className="toolbar" style={{ marginTop: 12 }}>
          <span className="muted-small">
            {t('vacancies.availableCount')}: {available}
            {unchecked > 0 ? ` · ${t('vacancies.uncheckedCount')}: ${unchecked}` : ''}
            {' · '}
            {t('vacancies.shownCount')}: {total} / {totalAll}
            {totalAll > total ? ` (${t('vacancies.hiddenCount')}: ${totalAll - total})` : ''}
          </span>
          <div className="inline-actions">
            {unchecked > 0 && !availability?.running ? (
              <button
                type="button"
                className="button button--small"
                onClick={() => void startAvailability()}
                disabled={availabilityBusy}
                title={t('availability.hint')}
              >
                {t('availability.checkRemaining')}
              </button>
            ) : null}
            {availability?.running ? (
              <button
                type="button"
                className="button button--small button--danger"
                onClick={() => void stopAvailability()}
                disabled={availabilityBusy}
              >
                {t('availability.stop')}
              </button>
            ) : null}
            {evalRun?.running ? (
              <button
                type="button"
                className="button button--small button--danger"
                onClick={() => void stopEvaluation()}
                disabled={evalBusy}
              >
                {t('evaluation.stop')}
              </button>
            ) : totalAll > 0 ? (
              <button
                type="button"
                className="button button--small button--primary"
                onClick={() => void startEvaluation()}
                disabled={evalBusy}
                title={t('evaluation.hint')}
              >
                {evalBusy ? t('evaluation.starting') : t('evaluation.run')}
              </button>
            ) : null}
            {isPersonalEdition ? (
              batchStatus?.running ? (
                <button
                  type="button"
                  className="button button--small button--danger"
                  onClick={() => void stopBatch()}
                  disabled={batchBusy || batchStopping}
                >
                  {batchStopping ? t('applications.batchStopping') : t('applications.batchStop')}
                </button>
              ) : totalAll > 0 ? (
                <button
                  type="button"
                  className="button button--small button--primary"
                  onClick={() => void startBatch()}
                  disabled={
                    batchBusy ||
                    !realSubmissionEnabled ||
                    maxPerRun <= 0 ||
                    evalRun?.running === true ||
                    availability?.running === true ||
                    letterBatch?.running === true
                  }
                  title={
                    realSubmissionEnabled
                      ? t('applications.batchHint')
                      : t('applications.batchNeedSetting')
                  }
                >
                  {`${t('applications.batchStart')} (${maxPerRun})`}
                </button>
              ) : null
            ) : null}
            {letterBatch?.running ? (
              <button
                type="button"
                className="button button--small button--danger"
                onClick={() => void stopLetterBatch()}
                disabled={letterBatchBusy || letterBatchStopping}
              >
                {letterBatchStopping
                  ? t('applications.letterBatchStopping')
                  : t('applications.letterBatchStop')}
              </button>
            ) : (
              <button
                type="button"
                className="button button--small"
                onClick={() => void startLetterBatch()}
                disabled={
                  letterBatchBusy ||
                  (letterBatch?.available ?? 0) <= 0 ||
                  evalRun?.running === true ||
                  batchStatus?.running === true
                }
                title={t('applications.letterBatchHint')}
              >
                {`${t('applications.letterBatchStart')} (${letterBatch?.available ?? 0})`}
              </button>
            )}
            <button
              type="button"
              className="button button--small"
              onClick={() => void reload()}
              title={t('vacancies.refreshHint')}
            >
              {t('vacancies.refresh')}
            </button>
            <button
              type="button"
              className="button button--small button--danger"
              onClick={() => void clearHistory()}
              title={t('vacancies.clearHint')}
            >
              {t('vacancies.clearHistory')}
            </button>
          </div>
        </div>

        <p className="muted-small" style={{ marginTop: 8 }}>
          {t('vacancies.actionsHint')}
        </p>
        {!evalRun?.running && items.some((item) => item.status === 'DISCOVERED') ? (
          <p className="muted-small" style={{ marginTop: 6 }}>
            {t('vacancies.unevaluatedHint')}
          </p>
        ) : null}
      </section>

      {evalRun && (evalRun.running || evalRun.total > 0) && !hideEvalPanel ? (
        <section className="panel panel--closable" aria-label={t('evaluation.progress')}>
          <div className="toolbar">
            <div className="panel-heading">
              {evalRun.running ? (
                <span className="spinner spinner--small" aria-hidden="true" />
              ) : null}
              <h2 className="panel__title" style={{ marginBottom: 0 }}>
                {t('evaluation.progress')}
              </h2>
              <span className="muted-small">
                {t('evaluation.processed')}: {evalRun.processed} / {evalRun.total}
              </span>
            </div>
            {!evalRun.running ? (
              <button
                type="button"
                className="icon-button panel__close"
                onClick={() => setHideEvalPanel(true)}
                title={t('common.hidePanel')}
                aria-label={t('common.hidePanel')}
              >
                ×
              </button>
            ) : null}
          </div>

          {evalRun.currentJobTitle ? (
            <p className="muted-small" style={{ marginTop: 6 }}>
              {t('evaluation.current')}:{' '}
              {evalAdapterLabel
                ? `${evalAdapterLabel} — ${evalRun.currentJobTitle}`
                : evalRun.currentJobTitle}
            </p>
          ) : null}
          {evalRun.running ? (
            <div
              className="scan-progress__bar scan-progress__bar--running"
              style={{ marginTop: 8 }}
              aria-hidden="true"
            >
              <span
                style={{
                  width: `${
                    evalRun.total > 0 ? Math.round((evalRun.processed / evalRun.total) * 100) : 0
                  }%`,
                }}
              />
            </div>
          ) : null}

          <div className="inline-actions" style={{ marginTop: 8 }}>
            <Badge tone="success">{`${t('evaluation.matchedCount')}: ${evalRun.matched}`}</Badge>
            <Badge tone="warning">{`${t('evaluation.reviewCount')}: ${evalRun.review}`}</Badge>
            <Badge tone="danger">{`${t('evaluation.rejectedCount')}: ${evalRun.rejected}`}</Badge>
            <Badge tone="neutral">{`${t('evaluation.failedCount')}: ${evalRun.failed}`}</Badge>
          </div>

          {evalRun.lastError ? (
            <div className="status-line status-line--error" style={{ marginTop: 10 }}>
              {evalRun.lastError}
            </div>
          ) : null}
        </section>
      ) : null}

      {isPersonalEdition &&
      batchStatus &&
      (batchStatus.running || batchStatus.total > 0) &&
      !hideBatchPanel ? (
        <section className="panel panel--closable" aria-label={t('applications.batchProgress')}>
          <div className="toolbar">
            <div className="panel-heading">
              {batchStatus.running ? (
                <span className="spinner spinner--small" aria-hidden="true" />
              ) : null}
              <h2 className="panel__title" style={{ marginBottom: 0 }}>
                {t('applications.batchProgress')}
              </h2>
              <span className="muted-small">
                {t('applications.batchProcessed')}: {batchStatus.processed} / {batchStatus.total}
              </span>
            </div>
            {batchStatus.running ? (
              <button
                type="button"
                className="button button--small button--danger"
                onClick={() => void stopBatch()}
                disabled={batchBusy || batchStopping}
              >
                {batchStopping ? t('applications.batchStopping') : t('applications.batchStop')}
              </button>
            ) : (
              <button
                type="button"
                className="icon-button panel__close"
                onClick={() => setHideBatchPanel(true)}
                title={t('common.hidePanel')}
                aria-label={t('common.hidePanel')}
              >
                ×
              </button>
            )}
          </div>
          {batchStatus.currentJobTitle ? (
            <p className="muted-small" style={{ marginTop: 6 }}>
              {t('applications.batchCurrent')}:{' '}
              {batchAdapterLabel
                ? `${batchAdapterLabel} — ${batchStatus.currentJobTitle}`
                : batchStatus.currentJobTitle}
            </p>
          ) : null}
          {batchStatus.running ? (
            <div
              className="scan-progress__bar scan-progress__bar--running"
              style={{ marginTop: 8 }}
              aria-hidden="true"
            >
              <span
                style={{
                  width: `${
                    batchStatus.total > 0
                      ? Math.round((batchStatus.processed / batchStatus.total) * 100)
                      : 0
                  }%`,
                }}
              />
            </div>
          ) : null}
          <div className="inline-actions" style={{ marginTop: 8 }}>
            <Badge tone="success">
              {`${t('applications.batchSubmitted')}: ${batchStatus.submitted}`}
            </Badge>
            <Badge tone="warning">
              {`${t('applications.batchUnconfirmed')}: ${batchStatus.unconfirmed}`}
            </Badge>
            <Badge tone="danger">{`${t('applications.batchFailed')}: ${batchStatus.failed}`}</Badge>
            <Badge tone="neutral">{`${t('applications.batchSkipped')}: ${batchStatus.skipped}`}</Badge>
          </div>
          {batchStatus.lastError ? (
            <div className="status-line status-line--error" style={{ marginTop: 8 }}>
              {batchStatus.lastError}
            </div>
          ) : null}
        </section>
      ) : null}

      {letterBatch && (letterBatch.running || letterBatch.total > 0) && !hideLetterBatchPanel ? (
        <section
          className="panel panel--closable"
          aria-label={t('applications.letterBatchProgress')}
        >
          <div className="toolbar">
            <div className="panel-heading">
              {letterBatch.running ? (
                <span className="spinner spinner--small" aria-hidden="true" />
              ) : null}
              <h2 className="panel__title" style={{ marginBottom: 0 }}>
                {t('applications.letterBatchProgress')}
              </h2>
              <span className="muted-small">
                {t('applications.batchProcessed')}: {letterBatch.processed} / {letterBatch.total}
              </span>
            </div>
            {letterBatch.running ? (
              <button
                type="button"
                className="button button--small button--danger"
                onClick={() => void stopLetterBatch()}
                disabled={letterBatchBusy || letterBatchStopping}
              >
                {letterBatchStopping
                  ? t('applications.letterBatchStopping')
                  : t('applications.letterBatchStop')}
              </button>
            ) : (
              <button
                type="button"
                className="icon-button panel__close"
                onClick={() => setHideLetterBatchPanel(true)}
                title={t('common.hidePanel')}
                aria-label={t('common.hidePanel')}
              >
                ×
              </button>
            )}
          </div>
          {letterBatch.currentJobTitle ? (
            <p className="muted-small" style={{ marginTop: 6 }}>
              {t('applications.batchCurrent')}:{' '}
              {letterBatchAdapterLabel
                ? `${letterBatchAdapterLabel} — ${letterBatch.currentJobTitle}`
                : letterBatch.currentJobTitle}
            </p>
          ) : null}
          {letterBatch.running ? (
            <div
              className="scan-progress__bar scan-progress__bar--running"
              style={{ marginTop: 8 }}
              aria-hidden="true"
            >
              <span
                style={{
                  width: `${
                    letterBatch.total > 0
                      ? Math.round((letterBatch.processed / letterBatch.total) * 100)
                      : 0
                  }%`,
                }}
              />
            </div>
          ) : null}
          <div className="inline-actions" style={{ marginTop: 8 }}>
            <Badge tone="success">
              {`${t('applications.letterBatchGenerated')}: ${letterBatch.generated}`}
            </Badge>
            <Badge tone="danger">{`${t('applications.batchFailed')}: ${letterBatch.failed}`}</Badge>
            <Badge tone="neutral">
              {`${t('applications.letterBatchRemaining')}: ${letterBatch.available}`}
            </Badge>
          </div>
          {letterBatch.lastError ? (
            <div className="status-line status-line--error" style={{ marginTop: 8 }}>
              {letterBatch.lastError}
            </div>
          ) : null}
        </section>
      ) : null}

      {availability &&
      (availability.running || availability.total > 0) &&
      !hideAvailabilityPanel ? (
        <section className="panel panel--closable" aria-label={t('availability.progress')}>
          <div className="toolbar">
            <div className="panel-heading">
              {availability.running ? (
                <span className="spinner spinner--small" aria-hidden="true" />
              ) : null}
              <h2 className="panel__title" style={{ marginBottom: 0 }}>
                {t('availability.progress')}
              </h2>
              <span className="muted-small">
                {t('availability.processed')}: {availability.processed} / {availability.total}
              </span>
            </div>
            {!availability.running ? (
              <>
                <button
                  type="button"
                  className="button button--small"
                  onClick={() => void startAvailability()}
                  disabled={availabilityBusy}
                  title={t('availability.hint')}
                >
                  {t('availability.recheck')}
                </button>
                <button
                  type="button"
                  className="icon-button panel__close"
                  onClick={() => setHideAvailabilityPanel(true)}
                  title={t('common.hidePanel')}
                  aria-label={t('common.hidePanel')}
                >
                  ×
                </button>
              </>
            ) : null}
          </div>

          {availability.currentJobTitle ? (
            <p className="muted-small" style={{ marginTop: 6 }}>
              {t('evaluation.current')}:{' '}
              {availabilityAdapterLabel
                ? `${availabilityAdapterLabel} — ${availability.currentJobTitle}`
                : availability.currentJobTitle}
            </p>
          ) : null}
          {availability.running ? (
            <div
              className="scan-progress__bar scan-progress__bar--running"
              style={{ marginTop: 8 }}
              aria-hidden="true"
            >
              <span
                style={{
                  width: `${
                    availability.total > 0
                      ? Math.round((availability.processed / availability.total) * 100)
                      : 0
                  }%`,
                }}
              />
            </div>
          ) : null}

          {!availability.running && availability.finishedAt ? (
            <p className="muted-small" style={{ marginTop: 6 }}>
              {t('availability.done')}: {availability.available}{' '}
              {t('availability.available').toLowerCase()},{' '}
              {availability.unavailable - availability.alreadyApplied}{' '}
              {t('availability.unavailable').toLowerCase()}, {availability.alreadyApplied}{' '}
              {t('availability.already').toLowerCase()}. {t('availability.hiddenNote')}
            </p>
          ) : null}

          <div className="inline-actions" style={{ marginTop: 8 }}>
            <Badge tone="success">
              {`${t('availability.available')}: ${availability.available}`}
            </Badge>
            <Badge tone="danger">
              {`${t('availability.unavailable')}: ${availability.unavailable}`}
            </Badge>
            <Badge tone="warning">
              {`${t('availability.already')}: ${availability.alreadyApplied}`}
            </Badge>
            <Badge tone="neutral">{`${t('availability.failed')}: ${availability.failed}`}</Badge>
          </div>

          {availability.lastError ? (
            <div className="status-line status-line--error" style={{ marginTop: 10 }}>
              {availability.lastError}
            </div>
          ) : null}
        </section>
      ) : null}

      {loading ? (
        <p className="muted">{t('common.loading')}</p>
      ) : items.length === 0 ? (
        complexItems.length > 0 ? (
          <p className="muted">{t('vacancies.noSimpleForm')}</p>
        ) : (
          <EmptyState
            title={hasFilters ? t('vacancies.emptyFiltered.title') : t('vacancies.empty.title')}
            text={
              hasFilters ? (
                t('vacancies.emptyFiltered.text')
              ) : (
                <>
                  {t('vacancies.empty.startAt')} <Link to="/">{t('nav.dashboard')}</Link>{' '}
                  {t('vacancies.empty.orIn')} <Link to="/sources">{t('nav.sources')}</Link>.{' '}
                  {t('vacancies.empty.djinni')}
                </>
              )
            }
          />
        )
      ) : (
        <div className="vacancy-list">
          {items.map((item, index) => (
            <VacancyRow
              key={item.id}
              item={item}
              index={index + 1}
              onOpen={(id) => void openDetail(id)}
              onExclude={(rowId) => void excludeItem(rowId)}
            />
          ))}
        </div>
      )}

      {complexItems.length + appliedItems.length + unavailableItems.length + rejectedItems.length >
      0 ? (
        <div className="hidden-lists">
          {complexItems.length > 0 ? (
            <details className="panel">
              <summary className="vacancy-row__title" style={{ cursor: 'pointer' }}>
                {t('vacancies.complexTitle')} ({complexItems.length})
              </summary>
              <p className="muted-small" style={{ marginTop: 6 }}>
                {t('vacancies.complexHint')}
              </p>
              <div className="vacancy-list" style={{ marginTop: 8 }}>
                {complexItems.map((item, index) => (
                  <VacancyRow
                    key={item.id}
                    item={item}
                    index={index + 1}
                    onOpen={(id) => void openDetail(id)}
                    onExclude={(rowId) => void excludeItem(rowId)}
                  />
                ))}
              </div>
            </details>
          ) : null}

          {appliedItems.length > 0 ? (
            <details className="panel">
              <summary className="vacancy-row__title" style={{ cursor: 'pointer' }}>
                {t('vacancies.appliedTitle')} ({appliedItems.length})
              </summary>
              <p className="muted-small" style={{ marginTop: 6 }}>
                {appliedItems.length > 0 ? t('vacancies.appliedHint') : t('vacancies.appliedEmpty')}
              </p>
              {appliedItems.length > 0 ? (
                <div className="vacancy-list" style={{ marginTop: 8 }}>
                  {appliedItems.map((item, index) => (
                    <VacancyRow
                      key={item.id}
                      item={item}
                      index={index + 1}
                      onOpen={(id) => void openDetail(id)}
                      onExclude={(rowId) => void excludeItem(rowId)}
                    />
                  ))}
                </div>
              ) : null}
            </details>
          ) : null}

          {unavailableItems.length > 0 ? (
            <details className="panel">
              <summary className="vacancy-row__title" style={{ cursor: 'pointer' }}>
                {t('vacancies.unavailableTitle')} ({unavailableItems.length})
              </summary>
              <p className="muted-small" style={{ marginTop: 6 }}>
                {unavailableItems.length > 0
                  ? t('vacancies.unavailableHint')
                  : t('vacancies.unavailableEmpty')}
              </p>
              {unavailableItems.length > 0 ? (
                <div className="vacancy-list" style={{ marginTop: 8 }}>
                  {unavailableItems.map((item, index) => (
                    <VacancyRow
                      key={item.id}
                      item={item}
                      index={index + 1}
                      onOpen={(id) => void openDetail(id)}
                      onExclude={(rowId) => void excludeItem(rowId)}
                    />
                  ))}
                </div>
              ) : null}
            </details>
          ) : null}

          {rejectedItems.length > 0 ? (
            <details className="panel">
              <summary className="vacancy-row__title" style={{ cursor: 'pointer' }}>
                {t('vacancies.rejectedTitle')} ({rejectedItems.length})
              </summary>
              <p className="muted-small" style={{ marginTop: 6 }}>
                {rejectedItems.length > 0
                  ? t('vacancies.rejectedHint')
                  : t('vacancies.rejectedEmpty')}
              </p>
              {rejectedItems.length > 0 ? (
                <div className="vacancy-list" style={{ marginTop: 8 }}>
                  {rejectedItems.map((item, index) => (
                    <VacancyRow
                      key={item.id}
                      item={item}
                      index={index + 1}
                      onOpen={(id) => void openDetail(id)}
                      onExclude={(rowId) => void excludeItem(rowId)}
                    />
                  ))}
                </div>
              ) : null}
            </details>
          ) : null}
        </div>
      ) : null}

      {selected ? (
        <Modal
          title={t('vacancies.detailTitle')}
          onClose={() => setSelected(null)}
          size="wide"
          headerMeta={selectedListLabel}
          headerActions={
            selectedIndex >= 0 ? (
              <>
                <button
                  type="button"
                  className="icon-button modal__nav"
                  onClick={() => navigateSelected(-1)}
                  disabled={selectedIndex <= 0}
                  title={t('vacancies.prev')}
                  aria-label={t('vacancies.prev')}
                >
                  ←
                </button>
                <span className="modal__nav-position">
                  {selectedIndex + 1} / {navigationList.length}
                </span>
                <button
                  type="button"
                  className="icon-button modal__nav"
                  onClick={() => navigateSelected(1)}
                  disabled={selectedIndex >= navigationList.length - 1}
                  title={t('vacancies.next')}
                  aria-label={t('vacancies.next')}
                >
                  →
                </button>
              </>
            ) : undefined
          }
          footer={
            <>
              {selectedCanExclude ? (
                <button
                  type="button"
                  className="button button--danger modal__footer-exclude"
                  onClick={() =>
                    void excludeItem(
                      selected.id,
                      selectedIndex >= 0 ? navigationList[selectedIndex + 1]?.id : undefined,
                    )
                  }
                >
                  {t('vacancies.exclude')}
                </button>
              ) : null}
              <button type="button" className="button" onClick={() => setSelected(null)}>
                {t('common.close')}
              </button>
              {!selectedIsArchived ? (
                !selected.evaluation ? (
                  <button
                    type="button"
                    className="button"
                    onClick={() => void evaluateSelected()}
                    disabled={evaluating}
                  >
                    {evaluating ? t('vacancies.evaluating') : t('vacancies.evaluate')}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="button"
                    onClick={() => void retrySelected()}
                    disabled={evaluating}
                  >
                    {evaluating ? t('vacancies.evaluating') : t('evaluation.retry')}
                  </button>
                )
              ) : null}
              <button
                type="button"
                className="button button--primary"
                onClick={() => void openOriginal()}
              >
                {t('vacancies.openOriginal')}
              </button>
            </>
          }
        >
          <div className="vacancy-detail">
            <div className="section-stack">
              <div>
                <h3 className="modal__title">{selected.title}</h3>
                <p className="muted">
                  {[selected.sourceName, selected.company ?? t('vacancies.companyMissing')]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>

              <div className="inline-actions">
                <Badge tone={rowStatus(selected).tone}>{rowStatus(selected).label}</Badge>
                <span className="adapter-tag">{formatSalary(selected)}</span>
                {selected.location ? (
                  <span className="adapter-tag">{selected.location}</span>
                ) : null}
                {selected.workFormat ? (
                  <span className="adapter-tag">{selected.workFormat}</span>
                ) : null}
              </div>

              {selected.rejectionReason ? (
                <div className="status-line status-line--error" style={{ marginTop: 10 }}>
                  {selected.rejectionReason}
                </div>
              ) : null}

              <dl className="details-list">
                <div className="details-list__row">
                  <dt>{t('vacancies.discovered')}</dt>
                  <dd>{formatDate(selected.discoveredAt)}</dd>
                </div>
                <div className="details-list__row">
                  <dt>{t('vacancies.published')}</dt>
                  <dd>{formatDate(selected.publishedAt)}</dd>
                </div>
                <div className="details-list__row details-list__row--wide">
                  <dt>URL</dt>
                  <dd className="mono">{selected.canonicalUrl}</dd>
                </div>
              </dl>

              {selected.formAnalysis ? <FormAnalysisCard analysis={selected.formAnalysis} /> : null}

              {detailError ? (
                <div className="status-line status-line--error">{detailError}</div>
              ) : null}

              <div className="inline-actions">
                {!selectedIsArchived &&
                ['DISCOVERED', 'MATCH', 'REVIEW', 'REJECTED'].includes(selected.status) ? (
                  <button
                    type="button"
                    className="button button--small"
                    onClick={() => void inspectForm()}
                    disabled={analysisBusy}
                  >
                    {analysisBusy ? t('common.loading') : t('vacancies.inspectForm')}
                  </button>
                ) : null}
                {isPersonalEdition && !selectedIsArchived ? (
                  <button
                    type="button"
                    className="button button--small"
                    onClick={() => void checkReadiness()}
                    disabled={readinessBusy}
                  >
                    {readinessBusy ? t('common.loading') : t('application.check')}
                  </button>
                ) : null}
                {isPersonalEdition &&
                selected.formAnalysis?.classification === 'SIMPLE' &&
                ['DISCOVERED', 'MATCH', 'REVIEW'].includes(selected.status) ? (
                  <>
                    <button
                      type="button"
                      className="button button--small"
                      onClick={() => void runDryRun()}
                      disabled={dryRunBusy}
                      title={t('application.dryRunHint')}
                    >
                      {dryRunBusy ? t('common.loading') : t('application.dryRun')}
                    </button>
                    <button
                      type="button"
                      className="button button--small button--primary"
                      onClick={() => void runSubmit()}
                      disabled={submitBusy || !realSubmissionEnabled}
                      title={
                        realSubmissionEnabled
                          ? t('application.submitHint')
                          : t('application.submitDisabled')
                      }
                    >
                      {submitBusy ? t('common.loading') : t('application.submit')}
                    </button>
                  </>
                ) : null}
                {isPersonalEdition && selected.status === 'SUBMISSION_UNCONFIRMED' ? (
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
              </div>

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

              {analysisMessage ? (
                <div className="status-line status-line--success">{analysisMessage}</div>
              ) : null}

              {isPersonalEdition && readiness ? (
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

              {selected.evaluation ? (
                <EvaluationBlock evaluation={selected.evaluation} jobStatus={selected.status} />
              ) : (
                <div className="status-line status-line--info">{t('evaluation.none')}</div>
              )}
            </div>

            <aside className="vacancy-detail__aside">
              <span className="field__label">{t('vacancies.description')}</span>
              <div className="preview-box vacancy-detail__description">
                {selected.description || '—'}
              </div>

              {selectedCanGenerateLetter || selected.generatedCoverLetter ? (
                <div className="generated-letter">
                  {selectedCanGenerateLetter ? (
                    <>
                      <div className="inline-actions">
                        <select
                          className="input generated-letter__language"
                          aria-label={t('application.letterLanguage')}
                          value={letterLanguage}
                          onChange={(event) =>
                            setLetterLanguage(event.target.value as CoverLetterLanguage)
                          }
                          disabled={letterBusy || letterEditing}
                        >
                          <option value="auto">{t('application.letterLanguageAuto')}</option>
                          <option value="uk">{t('application.letterLanguageUk')}</option>
                        </select>
                        <button
                          type="button"
                          className="button button--small button--primary"
                          onClick={() => void generateLetter()}
                          disabled={letterBusy || letterEditing}
                        >
                          {letterBusy
                            ? t('application.generatingLetter')
                            : t('application.generateLetter')}
                        </button>
                        {selected.generatedCoverLetter ? (
                          <button
                            type="button"
                            className="button button--small"
                            onClick={() => void copyLetter()}
                            disabled={letterEditing}
                          >
                            {letterCopied
                              ? t('application.letterCopied')
                              : t('application.copyLetter')}
                          </button>
                        ) : null}
                      </div>
                      <p className="muted-small">{t('application.generateLetterHint')}</p>
                    </>
                  ) : null}

                  {selected.generatedCoverLetter ? (
                    <div className="generated-letter__result">
                      <div className="generated-letter__head">
                        <span className="field__label">{t('application.generatedLetter')}</span>
                        <span className="adapter-tag">
                          {letterEditing
                            ? letterDraft.length
                            : selected.generatedCoverLetter.text.length}{' '}
                          / 1000
                        </span>
                        {selectedCanGenerateLetter && !letterEditing ? (
                          <button
                            type="button"
                            className="button button--small"
                            onClick={startEditLetter}
                          >
                            {t('application.editLetter')}
                          </button>
                        ) : null}
                        {!selectedCanGenerateLetter ? (
                          <button
                            type="button"
                            className="button button--small"
                            onClick={() => void copyLetter()}
                          >
                            {letterCopied
                              ? t('application.letterCopied')
                              : t('application.copyLetter')}
                          </button>
                        ) : null}
                      </div>

                      {letterEditing ? (
                        <>
                          <textarea
                            className="input generated-letter__editor"
                            value={letterDraft}
                            maxLength={1000}
                            rows={10}
                            onChange={(event) => setLetterDraft(event.target.value)}
                            aria-label={t('application.generatedLetter')}
                          />
                          <div className="inline-actions">
                            <button
                              type="button"
                              className="button button--small button--primary"
                              onClick={() => void saveLetter()}
                              disabled={letterSaving || letterDraft.trim().length === 0}
                            >
                              {letterSaving ? t('common.loading') : t('application.saveLetter')}
                            </button>
                            <button
                              type="button"
                              className="button button--small"
                              onClick={cancelEditLetter}
                              disabled={letterSaving}
                            >
                              {t('application.cancelEdit')}
                            </button>
                          </div>
                        </>
                      ) : (
                        <div className="preview-box generated-letter__text">
                          {selected.generatedCoverLetter.text}
                        </div>
                      )}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </aside>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}

function evaluationTone(category: Evaluation['category']): 'success' | 'warning' | 'danger' {
  if (category === 'MATCH') return 'success';
  if (category === 'REVIEW') return 'warning';
  return 'danger';
}

function EvaluationList({ title, items }: { title: string; items: string[] }): ReactElement | null {
  if (items.length === 0) return null;
  return (
    <div>
      <span className="field__label">{title}</span>
      <ul className="eval-list">
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

function FormAnalysisCard({ analysis }: { analysis: DetectedAnalysis }): ReactElement {
  const classification =
    analysis.classification === 'SIMPLE'
      ? { label: t('vacancies.formSimple'), tone: 'success' as const }
      : analysis.classification === 'COMPLEX'
        ? { label: t('vacancies.formKindComplex'), tone: 'warning' as const }
        : { label: t('vacancies.formKindUnsupported'), tone: 'danger' as const };

  const fields = Array.isArray(analysis.fields) ? analysis.fields : [];
  const questions = Array.isArray(analysis.questions) ? analysis.questions : [];

  return (
    <div className="form-analysis">
      <div className="inline-actions">
        <span className="field__label">{t('vacancies.formAnalysis')}</span>
        <Badge tone={classification.tone}>
          {`${t('vacancies.formChecked')}: ${classification.label}`}
        </Badge>
        <span className="adapter-tag">
          {fields.length} {t('vacancies.formFields')}
        </span>
        {questions.length > 0 ? (
          <span className="adapter-tag">
            {questions.length} {t('vacancies.formQuestions')}
          </span>
        ) : null}
      </div>

      {questions.length > 0 ? (
        <ul className="eval-list">
          {questions.map((question) => (
            <li key={question}>{question}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function EvaluationBlock({
  evaluation,
  jobStatus,
}: {
  evaluation: Evaluation;
  jobStatus: string;
}): ReactElement {
  const aiRejectedButAllowed =
    evaluation.category === 'REJECT' && (jobStatus === 'REVIEW' || jobStatus === 'MATCH');

  return (
    <div className="evaluation-card">
      <div className="inline-actions">
        <span className="field__label">{t('evaluation.aiLabel')}</span>
        <Badge tone={evaluationTone(evaluation.category)}>
          {t(`evaluation.category.${evaluation.category}` as MessageKey)}
        </Badge>
        <span className="adapter-tag">
          {t('evaluation.score')}: {evaluation.score}
        </span>
        <span className="adapter-tag">
          {t('evaluation.confidence')}: {evaluation.confidence.toFixed(2)}
        </span>
      </div>

      <p className="muted-small">
        {evaluation.provider} · {evaluation.model} · {formatDate(evaluation.evaluatedAt)}
      </p>

      {aiRejectedButAllowed ? (
        <div className="status-line status-line--info" style={{ marginBottom: 8 }}>
          {t('evaluation.aiRejectedButAllowed')}
        </div>
      ) : null}

      <EvaluationList title={t('evaluation.reasons')} items={evaluation.reasons} />
      <EvaluationList title={t('evaluation.matched')} items={evaluation.matchedRequirements} />
      <EvaluationList title={t('evaluation.missing')} items={evaluation.missingRequirements} />
      <EvaluationList title={t('evaluation.concerns')} items={evaluation.concerns} />
      <EvaluationList title={t('evaluation.exclusions')} items={evaluation.hardExclusions} />

      <div className="warning-box">{t('evaluation.noAutoApply')}</div>
    </div>
  );
}
