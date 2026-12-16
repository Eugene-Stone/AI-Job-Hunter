import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { ReactElement } from 'react';
import {
  COVER_LETTER_CHARACTERS_DEFAULT,
  JOB_STATUSES,
  type AdapterKey,
} from '@ai-vacancy-hunter/domain';
import type {
  AvailabilityStatus,
  CoverLetterBatchScope,
  CoverLetterBatchStatus,
  CoverLetterLanguage,
  DetectedAnalysis,
  Evaluation,
  EvaluationRunStatus,
  JobDetail,
  JobListItem,
  ScanStatus,
  SourceDto,
  VacancyFormScope,
  VacancyListInput,
} from '@shared/contracts';
import { PageHeader } from '@/components/PageHeader';
import { ScanProgressPanel } from '@/components/ScanProgress';
import { EmptyState } from '@/components/EmptyState';
import { Badge } from '@/components/Badge';
import { Modal } from '@/components/Modal';
import { SelectField, TextField } from '@/components/Form';
import { getIntlLocale, getLocale, t, type MessageKey } from '@/i18n';
import { errorMessage, unwrap } from '@/lib/ipc';
import { isPersonalEdition } from '@shared/edition';
import { ApplicationBatchControls } from '@edition/batch-controls';
import { VacancyApplicationTools } from '@edition/vacancy-tools';

// Закрытые пользователем панели прогресса помнятся между переходами по вкладкам:
// при возврате на «Вакансии» та же завершённая проверка не открывается заново.
let dismissedEvaluationFinishedAt: string | null = null;
let dismissedLetterBatchFinishedAt: string | null = null;
let dismissedAvailabilityFinishedAt: string | null = null;

const ADAPTER_FILTER_OPTIONS: Array<{ value: AdapterKey; labelKey: MessageKey }> = [
  { value: 'djinni', labelKey: 'sources.adapter.djinni' },
  { value: 'dou', labelKey: 'sources.adapter.dou' },
  { value: 'robota', labelKey: 'sources.adapter.robota' },
  { value: 'workua', labelKey: 'sources.adapter.workua' },
];

function getLetterLanguageOptions(): Array<{ value: CoverLetterLanguage; label: string }> {
  return [
    { value: 'auto', label: t('application.letterLanguageAuto') },
    { value: 'uk', label: t('application.letterLanguageUk') },
    { value: 'en', label: t('application.letterLanguageEn') },
    { value: 'ru', label: t('application.letterLanguageRu') },
  ];
}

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

interface RowBadge {
  label: string;
  tone: 'neutral' | 'success' | 'warning' | 'danger';
}

function rowBadges(item: {
  status: string;
  applicationAvailable: boolean | null;
  rejectionKind?: string | null;
  evaluationCategory?: string | null;
}): RowBadge[] {
  const badges: RowBadge[] = [];
  const active = ['DISCOVERED', 'MATCH', 'REVIEW', 'EXTRACTED', 'EVALUATION_PENDING'].includes(
    item.status,
  );

  if (active) {
    // Доступность отклика не зависит от вердикта AI и не должна им перезаписываться.
    // «Можно откликнуться» показываем обычным серым текстом, без зелёного акцента.
    if (item.applicationAvailable === true) {
      badges.push({ label: t('status.READY_TO_APPLY'), tone: 'neutral' });
    } else if (item.applicationAvailable === null) {
      badges.push({ label: t('status.UNCHECKED'), tone: 'neutral' });
    } else {
      badges.push({ label: t('availability.unavailable'), tone: 'danger' });
    }

    // Вердикт AI берётся из последней оценки, а не из рабочего статуса:
    // AI REJECT остаётся в активном списке и помечается как «AI: Відхилено».
    if (item.evaluationCategory === 'MATCH') {
      badges.push({ label: t('status.aiMatch'), tone: 'success' });
    } else if (item.evaluationCategory === 'REVIEW') {
      badges.push({ label: t('status.aiReview'), tone: 'warning' });
    } else if (item.evaluationCategory === 'REJECT') {
      badges.push({ label: t('status.aiRejected'), tone: 'danger' });
    } else if (item.status === 'EVALUATION_PENDING' || item.status === 'EXTRACTED') {
      badges.push({ label: t('status.aiEvaluating'), tone: 'neutral' });
    } else if (item.status === 'MATCH') {
      badges.push({ label: t('status.aiMatch'), tone: 'success' });
    } else if (item.status === 'REVIEW') {
      badges.push({ label: t('status.aiReview'), tone: 'warning' });
    }
  } else {
    badges.push({ label: statusLabel(item.status), tone: statusTone(item.status) });
  }

  return badges;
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
  const badges = rowBadges(item);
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
        <span className="vacancy-row__statuses">
          {[formBadge(item), ...badges].map((itemBadge) => (
            <span
              key={itemBadge.label}
              className={`status-list__item status-list__item--${itemBadge.tone}`}
            >
              <span className="status-list__dot" aria-hidden="true" />
              {itemBadge.label}
            </span>
          ))}
        </span>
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
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString(getIntlLocale());
}

function formatDurationSeconds(durationMs: number): string {
  const seconds = Math.max(0, durationMs) / 1000;
  return `${seconds.toFixed(1)} ${t('common.secondsUnit')}`;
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
  const [unchecked, setUnchecked] = useState(0);
  const [search, setSearch] = useState('');
  const [adapterKey, setAdapterKey] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [selected, setSelected] = useState<JobDetail | null>(null);
  const [detailError, setDetailError] = useState('');
  const [message, setMessage] = useState('');
  const [evaluating, setEvaluating] = useState(false);
  const [analysisBusy, setAnalysisBusy] = useState(false);
  const [analysisMessage, setAnalysisMessage] = useState('');
  const [letterBusy, setLetterBusy] = useState(false);
  const [letterCopied, setLetterCopied] = useState(false);
  const [defaultLetterLanguage, setDefaultLetterLanguage] = useState<CoverLetterLanguage>('auto');
  const [maxLetterCharacters, setMaxLetterCharacters] = useState(COVER_LETTER_CHARACTERS_DEFAULT);
  const [letterLanguage, setLetterLanguage] = useState<CoverLetterLanguage>('auto');
  const [letterEditing, setLetterEditing] = useState(false);
  const [letterDraft, setLetterDraft] = useState('');
  const [letterSaving, setLetterSaving] = useState(false);
  const [letterBatch, setLetterBatch] = useState<CoverLetterBatchStatus | null>(null);
  const [letterBatchLanguage, setLetterBatchLanguage] = useState<CoverLetterLanguage>('auto');
  const [letterBatchScope, setLetterBatchScope] = useState<CoverLetterBatchScope>('simple');
  const [letterBatchDialogOpen, setLetterBatchDialogOpen] = useState(false);
  const [letterBatchBusy, setLetterBatchBusy] = useState(false);
  const [letterBatchStopping, setLetterBatchStopping] = useState(false);
  const [hideLetterBatchPanel, setHideLetterBatchPanel] = useState(
    () => dismissedLetterBatchFinishedAt !== null,
  );
  const [realSubmissionEnabled, setRealSubmissionEnabled] = useState(false);
  const [evalBusy, setEvalBusy] = useState(false);
  const [evalRun, setEvalRun] = useState<EvaluationRunStatus | null>(null);
  const [evalScope, setEvalScope] = useState<VacancyFormScope>('all');
  const [evalScopeDialogOpen, setEvalScopeDialogOpen] = useState(false);
  const [evalScopeRepeat, setEvalScopeRepeat] = useState(false);
  const [evalRepeatConfirmOpen, setEvalRepeatConfirmOpen] = useState(false);
  const previousEvalRunning = useRef(false);
  const [scanBusy, setScanBusy] = useState(false);
  const [scanStatus, setScanStatus] = useState<ScanStatus | null>(null);
  const previousScanRunning = useRef(false);
  const [availability, setAvailability] = useState<AvailabilityStatus | null>(null);
  const [availabilityBusy, setAvailabilityBusy] = useState(false);
  const [hideEvalPanel, setHideEvalPanel] = useState(() => dismissedEvaluationFinishedAt !== null);
  const [hideAvailabilityPanel, setHideAvailabilityPanel] = useState(
    () => dismissedAvailabilityFinishedAt !== null,
  );
  const previousAvailabilityRunning = useRef(false);
  const availabilitySignature = useRef('');
  const selectedRef = useRef<JobDetail | null>(null);
  const moreMenuRef = useRef<HTMLDetailsElement | null>(null);

  useEffect(() => {
    const closeOnOutsideClick = (event: PointerEvent): void => {
      const menu = moreMenuRef.current;
      if (menu?.open && event.target instanceof Node && !menu.contains(event.target)) {
        menu.open = false;
      }
    };
    const closeOnEscape = (event: KeyboardEvent): void => {
      const menu = moreMenuRef.current;
      if (event.key === 'Escape' && menu?.open) menu.open = false;
    };
    document.addEventListener('pointerdown', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, []);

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
        }
      } catch {
        // Настройка не должна ломать страницу.
      }
    };
    void load();
    const onChange = (): void => void load();
    window.addEventListener('avh:limits-changed', onChange);
    return () => {
      active = false;
      window.removeEventListener('avh:limits-changed', onChange);
    };
  }, []);

  const reload = useCallback(async (): Promise<void> => {
    // Основной список не обрезаем до первой страницы: как и скрытые аккордеоны,
    // загружаем все вакансии, чтобы счётчики, прокрутка и навигация в карточке
    // охватывали весь список.
    const filters: VacancyListInput = { limit: 5000, offset: 0 };
    if (search.trim()) filters.search = search.trim();
    if (adapterKey) filters.adapterKey = adapterKey as AdapterKey;

    try {
      const result = await unwrap(window.api.vacancies.list(filters));
      setItems(result.items);
      setTotal(result.total);
      setTotalAll(result.totalAll);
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
  }, [search, adapterKey]);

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

  useEffect(() => {
    let active = true;

    const loadLetterSettings = async (): Promise<void> => {
      try {
        const result = await window.api.coverLetters.getSettings();
        if (!active || !result.ok) return;
        setDefaultLetterLanguage(result.data.defaultLanguage);
        setMaxLetterCharacters(result.data.maxCharacters);
        setLetterLanguage(result.data.defaultLanguage);
        setLetterBatchLanguage(result.data.defaultLanguage);
      } catch {
        // Настройка языка не должна ломать страницу.
      }
    };

    void loadLetterSettings();
    const onChange = (): void => void loadLetterSettings();
    window.addEventListener('avh:letter-settings-changed', onChange);
    return () => {
      active = false;
      window.removeEventListener('avh:letter-settings-changed', onChange);
    };
  }, []);

  const openDetail = async (id: string): Promise<void> => {
    setDetailError('');
    setAnalysisMessage('');
    setLetterCopied(false);
    setLetterLanguage(defaultLetterLanguage);
    setLetterEditing(false);
    setLetterDraft('');
    try {
      const detail = await unwrap(window.api.vacancies.get(id));
      setSelected(detail);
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

  const markApplied = async (): Promise<void> => {
    if (!selected) return;
    if (!window.confirm(t('vacancies.markAppliedConfirm'))) return;
    try {
      const result = await unwrap(window.api.vacancies.markApplied(selected.id));
      setSelected(null);
      setMessage(result.message);
      await reload();
    } catch (caught) {
      setDetailError(errorMessage(caught));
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
    ? ['DISCOVERED', 'EXTRACTED', 'EVALUATION_PENDING', 'MATCH', 'REVIEW'].includes(selected.status)
    : false;
  const excludeSelected = (): void => {
    if (!selected) return;
    void excludeItem(
      selected.id,
      selectedIndex >= 0 ? navigationList[selectedIndex + 1]?.id : undefined,
    );
  };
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
        if (result.data.running) {
          dismissedEvaluationFinishedAt = null;
          setHideEvalPanel(false);
        } else if (result.data.finishedAt) {
          if (dismissedEvaluationFinishedAt === result.data.finishedAt) {
            setHideEvalPanel(true);
          } else if (dismissedEvaluationFinishedAt !== null) {
            dismissedEvaluationFinishedAt = null;
            setHideEvalPanel(false);
          }
        }

        if (previousEvalRunning.current && !result.data.running) {
          await reload();

          const current = selectedRef.current;
          if (current) {
            try {
              const detail = await unwrap(window.api.vacancies.get(current.id));
              setSelected(detail);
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
    let active = true;
    let reloadInFlight = false;

    const tick = async (): Promise<void> => {
      try {
        const result = await window.api.availability.getStatus();
        if (!active || !result.ok) return;
        setAvailability(result.data);
        if (result.data.running) {
          dismissedAvailabilityFinishedAt = null;
          setHideAvailabilityPanel(false);
        } else if (result.data.finishedAt) {
          if (dismissedAvailabilityFinishedAt === result.data.finishedAt) {
            setHideAvailabilityPanel(true);
          } else if (dismissedAvailabilityFinishedAt !== null) {
            dismissedAvailabilityFinishedAt = null;
            setHideAvailabilityPanel(false);
          }
        }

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
    let active = true;

    const tick = async (): Promise<void> => {
      try {
        const result = await window.api.coverLetters.batchStatus();
        if (!active || !result.ok) return;
        setLetterBatch(result.data);
        if (result.data.running) {
          dismissedLetterBatchFinishedAt = null;
          setHideLetterBatchPanel(false);
        } else {
          setLetterBatchStopping(false);
          if (result.data.finishedAt) {
            if (dismissedLetterBatchFinishedAt === result.data.finishedAt) {
              setHideLetterBatchPanel(true);
            } else if (dismissedLetterBatchFinishedAt !== null) {
              dismissedLetterBatchFinishedAt = null;
              setHideLetterBatchPanel(false);
            }
          }
        }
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

  const startLetterBatch = async (
    language: CoverLetterLanguage = 'auto',
    scope: CoverLetterBatchScope = 'simple',
  ): Promise<void> => {
    const count =
      scope === 'simple'
        ? (letterBatch?.availableSimple ?? 0)
        : scope === 'complex'
          ? (letterBatch?.availableComplex ?? 0)
          : scope === 'aiApproved'
            ? (letterBatch?.availableAiApproved ?? 0)
            : (letterBatch?.available ?? 0);
    if (count <= 0) return;
    setLetterBatchDialogOpen(false);
    dismissedLetterBatchFinishedAt = null;
    setHideLetterBatchPanel(false);
    setLetterBatchStopping(false);
    setLetterBatchBusy(true);
    setError('');
    try {
      setLetterBatch(await unwrap(window.api.coverLetters.batchStart(language, scope)));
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

  const startAvailability = async (onlyUnchecked = false): Promise<void> => {
    dismissedAvailabilityFinishedAt = null;
    setHideAvailabilityPanel(false);
    setAvailabilityBusy(true);
    setError('');
    try {
      const result = await unwrap(window.api.availability.start(undefined, onlyUnchecked));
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

  const startEvaluation = async (
    scope: VacancyFormScope = 'all',
    repeat = false,
  ): Promise<void> => {
    setEvalScopeDialogOpen(false);
    setEvalScopeRepeat(false);
    dismissedEvaluationFinishedAt = null;
    setHideEvalPanel(false);
    setEvalBusy(true);
    setError('');
    try {
      const status = await unwrap(
        window.api.evaluation.start(undefined, scope, repeat, getLocale()),
      );
      setEvalRun(status);
      previousEvalRunning.current = true;
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setEvalBusy(false);
    }
  };

  const openEvaluationStart = async (): Promise<void> => {
    let status = evalRun;
    try {
      const result = await window.api.evaluation.getStatus();
      if (result.ok) {
        status = result.data;
        setEvalRun(result.data);
      }
    } catch {
      // Если статус не получен, откроем диалог по последним известным данным.
    }

    if ((status?.pendingAll ?? 0) === 0 && (status?.evaluatedAll ?? 0) > 0) {
      setEvalRepeatConfirmOpen(true);
      return;
    }

    setEvalScope('all');
    setEvalScopeRepeat(false);
    setEvalScopeDialogOpen(true);
  };

  const openRepeatEvaluationScope = (): void => {
    setEvalRepeatConfirmOpen(false);
    setEvalScope('all');
    setEvalScopeRepeat(true);
    setEvalScopeDialogOpen(true);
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
      await unwrap(window.api.evaluation.run(selected.id, getLocale()));
      const detail = await unwrap(window.api.vacancies.get(selected.id));
      setSelected(detail);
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
      await unwrap(window.api.evaluation.retry(selected.id, getLocale()));
      const detail = await unwrap(window.api.vacancies.get(selected.id));
      setSelected(detail);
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

      setSelected(await unwrap(window.api.vacancies.get(selected.id)));
      await reload();
    } catch (caught) {
      setDetailError(errorMessage(caught));
    } finally {
      setAnalysisBusy(false);
    }
  };

  const startScan = async (): Promise<void> => {
    setScanBusy(true);
    setError('');
    setMessage('');
    try {
      const status = await unwrap(window.api.scan.startAll());
      setScanStatus(status);
      previousScanRunning.current = status.running;
      setMessage(t('vacancies.scanStarted'));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setScanBusy(false);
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
      setUnchecked(0);
      setSelected(null);
      setAnalysisMessage('');
      setDetailError('');
      setEvalRun(null);
      setAvailability(null);
      dismissedEvaluationFinishedAt = null;
      dismissedAvailabilityFinishedAt = null;
      dismissedLetterBatchFinishedAt = null;
      setHideEvalPanel(false);
      setHideAvailabilityPanel(false);
      setMessage(`${t('vacancies.cleared')} (${result.jobsDeleted})`);
    } catch (caught) {
      setError(errorMessage(caught));
    }
  };

  const hasFilters = Boolean(search.trim() || adapterKey);
  const hasEnabledSources = sources.some((source) => source.enabled);
  const unevaluatedCount = items.filter((item) =>
    ['DISCOVERED', 'EXTRACTED', 'EVALUATION_PENDING'].includes(item.status),
  ).length;
  const letterBatchScopeCount =
    letterBatchScope === 'simple'
      ? (letterBatch?.availableSimple ?? 0)
      : letterBatchScope === 'complex'
        ? (letterBatch?.availableComplex ?? 0)
        : letterBatchScope === 'aiApproved'
          ? (letterBatch?.availableAiApproved ?? 0)
          : (letterBatch?.available ?? 0);
  const evalScopeAllCount = evalScopeRepeat
    ? (evalRun?.evaluatedAll ?? 0)
    : (evalRun?.pendingAll ?? 0);
  const evalScopeSimpleCount = evalScopeRepeat
    ? (evalRun?.evaluatedSimple ?? 0)
    : (evalRun?.pendingSimple ?? 0);
  const evalScopeComplexCount = evalScopeRepeat
    ? (evalRun?.evaluatedComplex ?? 0)
    : (evalRun?.pendingComplex ?? 0);
  const evalScopeCount =
    evalScope === 'simple'
      ? evalScopeSimpleCount
      : evalScope === 'complex'
        ? evalScopeComplexCount
        : evalScopeAllCount;

  return (
    <div className="page-stack">
      <PageHeader title={t('vacancies.title')} subtitle={t('vacancies.subtitle')} />

      {message ? (
        <div className="status-line status-line--success">
          {message === t('vacancies.scanStarted') ? (
            <>
              {message} —{' '}
              <Link className="status-line__link" to="/">
                {t('vacancies.scanGoOverview')}
              </Link>
            </>
          ) : (
            message
          )}
        </div>
      ) : null}
      {error ? <div className="status-line status-line--error">{error}</div> : null}
      {detailError ? <div className="status-line status-line--error">{detailError}</div> : null}

      {scanStatus?.running ? <ScanProgressPanel status={scanStatus} /> : null}

      <section className="panel">
        <div className="vacancy-filters">
          <div className="form-grid">
            <TextField label={t('vacancies.search')} value={search} onChange={setSearch} />
            <SelectField
              label={t('vacancies.sourceFilter')}
              value={adapterKey}
              onChange={setAdapterKey}
              options={[
                { value: '', label: t('vacancies.allSources') },
                ...ADAPTER_FILTER_OPTIONS.map((option) => ({
                  value: option.value,
                  label: t(option.labelKey),
                })),
              ]}
            />
          </div>
          {hasFilters ? (
            <button
              type="button"
              className="button button--small vacancy-filters__reset"
              onClick={() => {
                setSearch('');
                setAdapterKey('');
              }}
            >
              {t('vacancies.resetFilters')}
            </button>
          ) : null}
        </div>

        <div className="toolbar vacancies-toolbar" style={{ marginTop: 12 }}>
          <div className="vacancies-summary muted-small">
            <span>
              {t('vacancies.listCount')}: {total}
            </span>
            {unchecked > 0 ? (
              <span>
                {t('vacancies.uncheckedCount')}: {unchecked}
              </span>
            ) : null}
            {unevaluatedCount > 0 ? (
              <span>
                <button
                  type="button"
                  className="stat-link"
                  onClick={() => {
                    setEvalScope('all');
                    setEvalScopeRepeat(false);
                    setEvalScopeDialogOpen(true);
                  }}
                  disabled={evalBusy || evalRun?.running === true}
                  title={t('evaluation.hint')}
                >
                  {t('vacancies.unevaluatedShort')}: {unevaluatedCount}
                </button>
              </span>
            ) : null}
          </div>
          <div className="inline-actions">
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
                onClick={() => void openEvaluationStart()}
                disabled={evalBusy}
                title={t('evaluation.hint')}
              >
                {evalBusy ? t('evaluation.starting') : t('evaluation.run')}
              </button>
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
                onClick={() => {
                  setLetterBatchLanguage(defaultLetterLanguage);
                  setLetterBatchScope('simple');
                  setLetterBatchDialogOpen(true);
                }}
                disabled={
                  letterBatchBusy || (letterBatch?.available ?? 0) <= 0 || evalRun?.running === true
                }
                title={t('applications.letterBatchHint')}
              >
                {t('applications.letterBatchStart')}
              </button>
            )}
            <span id="application-batch-slot" />
            {unchecked > 0 && !availability?.running ? (
              <button
                type="button"
                className="button button--small"
                onClick={() => void startAvailability(true)}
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
            <span className="toolbar-divider" aria-hidden="true" />
            <button
              type="button"
              className="button button--small"
              onClick={() => void startScan()}
              disabled={scanBusy || scanStatus?.running === true || !hasEnabledSources}
              title={hasEnabledSources ? t('vacancies.scanHint') : t('dashboard.scan.noSources')}
            >
              {scanBusy
                ? t('vacancies.scanStarting')
                : scanStatus?.running
                  ? t('vacancies.scanRunning')
                  : t('vacancies.scanNow')}
            </button>
            <details className="toolbar-menu" ref={moreMenuRef}>
              <summary
                className="button button--small button--ghost"
                title={t('common.more')}
                aria-label={t('common.more')}
              >
                ⋯
              </summary>
              <div className="toolbar-menu__content">
                <button
                  type="button"
                  className="button button--small button--danger"
                  onClick={() => {
                    if (moreMenuRef.current) moreMenuRef.current.open = false;
                    void clearHistory();
                  }}
                  title={t('vacancies.clearHint')}
                >
                  {t('vacancies.clearHistory')}
                </button>
              </div>
            </details>
          </div>
        </div>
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
                onClick={() => {
                  dismissedEvaluationFinishedAt = evalRun?.finishedAt ?? null;
                  setHideEvalPanel(true);
                }}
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
                onClick={() => {
                  dismissedLetterBatchFinishedAt = letterBatch?.finishedAt ?? null;
                  setHideLetterBatchPanel(true);
                }}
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
              {`${t('applications.letterBatchRemaining')}: ${Math.max(
                0,
                letterBatch.total - letterBatch.processed,
              )}`}
            </Badge>
          </div>
          {letterBatch.lastError ? (
            <div className="status-line status-line--error" style={{ marginTop: 8 }}>
              {letterBatch.lastError}
            </div>
          ) : null}
        </section>
      ) : null}

      <ApplicationBatchControls
        totalAll={totalAll}
        realSubmissionEnabled={realSubmissionEnabled}
        evalRunning={evalRun?.running === true}
        availabilityRunning={availability?.running === true}
        letterBatchRunning={letterBatch?.running === true}
        onReload={reload}
        onError={setError}
      />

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
                  onClick={() => void startAvailability(false)}
                  disabled={availabilityBusy}
                  title={t('availability.hint')}
                >
                  {t('availability.recheck')}
                </button>
                <button
                  type="button"
                  className="icon-button panel__close"
                  onClick={() => {
                    dismissedAvailabilityFinishedAt = availability?.finishedAt ?? null;
                    setHideAvailabilityPanel(true);
                  }}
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
            <>
              {selectedIndex >= 0 ? (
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
              ) : null}
              {selectedCanExclude ? (
                <button
                  type="button"
                  className="button button--small button--danger modal__header-exclude"
                  onClick={excludeSelected}
                >
                  {t('vacancies.exclude')}
                </button>
              ) : null}
            </>
          }
          footer={
            <>
              {selectedCanExclude ? (
                <button
                  type="button"
                  className="button button--danger modal__footer-exclude"
                  onClick={excludeSelected}
                >
                  {t('vacancies.exclude')}
                </button>
              ) : null}
              {isPersonalEdition && !selectedIsArchived ? (
                <span id="vacancy-application-submit-slot" />
              ) : null}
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
              {!selectedIsArchived ? (
                <button
                  type="button"
                  className="button button--success"
                  onClick={() => void markApplied()}
                  title={t('vacancies.markAppliedHint')}
                >
                  <span aria-hidden="true">✓&nbsp;</span> {t('vacancies.markApplied')}
                </button>
              ) : null}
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
                {rowBadges({
                  ...selected,
                  evaluationCategory: selected.evaluation?.category ?? null,
                }).map((badge) => (
                  <Badge key={badge.label} tone={badge.tone}>
                    {badge.label}
                  </Badge>
                ))}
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
                {isPersonalEdition ? <span id="vacancy-application-readiness-slot" /> : null}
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
                {isPersonalEdition ? <span id="vacancy-application-dryrun-slot" /> : null}
              </div>

              <VacancyApplicationTools
                key={selected.id}
                selected={selected}
                archived={selectedIsArchived}
                realSubmissionEnabled={realSubmissionEnabled}
                onDetailChanged={setSelected}
                onReload={reload}
                onError={setDetailError}
              />

              {analysisMessage ? (
                <div className="status-line status-line--success">{analysisMessage}</div>
              ) : null}

              {selected.evaluation ? (
                <EvaluationBlock evaluation={selected.evaluation} jobStatus={selected.status} />
              ) : (
                <div className="status-line status-line--info">{t('evaluation.none')}</div>
              )}
            </div>

            <aside className="vacancy-detail__aside">
              <div className="vacancy-detail__description-head">
                <span className="field__label">{t('vacancies.description')}</span>
                <span className="adapter-tag">
                  {selected.description.length} {t('application.charactersUnit')}
                </span>
              </div>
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
                          {getLetterLanguageOptions().map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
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
                        <span className="field__label">
                          {t('application.generatedLetter')}
                          {selected.generatedCoverLetter.durationMs !== null
                            ? ` · ${formatDurationSeconds(selected.generatedCoverLetter.durationMs)}`
                            : ''}
                        </span>
                        <span className="adapter-tag">
                          {letterEditing
                            ? letterDraft.length
                            : selected.generatedCoverLetter.text.length}{' '}
                          / {maxLetterCharacters} {t('application.charactersUnit')}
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
                            maxLength={maxLetterCharacters}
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

      {evalRepeatConfirmOpen ? (
        <Modal
          title={t('evaluation.repeatTitle')}
          onClose={() => setEvalRepeatConfirmOpen(false)}
          footer={
            <>
              <button
                type="button"
                className="button"
                onClick={() => setEvalRepeatConfirmOpen(false)}
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                className="button button--primary"
                onClick={openRepeatEvaluationScope}
              >
                {t('evaluation.repeatConfirm')}
              </button>
            </>
          }
        >
          <p className="muted-small">{t('evaluation.repeatMessage')}</p>
        </Modal>
      ) : null}

      {evalScopeDialogOpen ? (
        <Modal
          title={t(evalScopeRepeat ? 'evaluation.scopeTitleRepeat' : 'evaluation.scopeTitle')}
          onClose={() => {
            setEvalScopeDialogOpen(false);
            setEvalScopeRepeat(false);
          }}
          footer={
            <>
              <button
                type="button"
                className="button"
                onClick={() => {
                  setEvalScopeDialogOpen(false);
                  setEvalScopeRepeat(false);
                }}
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                className="button button--primary"
                onClick={() => void startEvaluation(evalScope, evalScopeRepeat)}
                disabled={evalBusy || evalScopeCount <= 0}
              >
                {evalBusy ? t('evaluation.starting') : t('evaluation.scopeConfirm')}
              </button>
            </>
          }
        >
          <div className="section-stack">
            <p className="muted-small">
              {t(evalScopeRepeat ? 'evaluation.scopeHintRepeat' : 'evaluation.scopeHint')}
            </p>
            <SelectField
              label={t('evaluation.scopeLabel')}
              value={evalScope}
              onChange={(value) => setEvalScope(value as VacancyFormScope)}
              options={[
                {
                  value: 'all',
                  label: t('evaluation.scopeAll').replace('{count}', String(evalScopeAllCount)),
                },
                {
                  value: 'simple',
                  label: t('evaluation.scopeSimple').replace(
                    '{count}',
                    String(evalScopeSimpleCount),
                  ),
                },
                {
                  value: 'complex',
                  label: t('evaluation.scopeComplex').replace(
                    '{count}',
                    String(evalScopeComplexCount),
                  ),
                },
              ]}
            />
            {evalScopeCount <= 0 ? (
              <div className="status-line status-line--error">{t('evaluation.scopeEmpty')}</div>
            ) : null}
          </div>
        </Modal>
      ) : null}

      {letterBatchDialogOpen ? (
        <Modal
          title={t('applications.letterBatchStart')}
          onClose={() => setLetterBatchDialogOpen(false)}
          footer={
            <>
              <button
                type="button"
                className="button"
                onClick={() => setLetterBatchDialogOpen(false)}
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                className="button button--primary"
                onClick={() => void startLetterBatch(letterBatchLanguage, letterBatchScope)}
                disabled={letterBatchBusy || letterBatchScopeCount <= 0}
              >
                {letterBatchBusy
                  ? t('applications.letterBatchGenerating')
                  : t('applications.letterBatchConfirmAction')}
              </button>
            </>
          }
        >
          <div className="section-stack">
            <p className="muted-small">
              {t('applications.letterBatchConfirm').replace(
                '{count}',
                String(letterBatchScopeCount),
              )}
            </p>
            <SelectField
              label={t('applications.letterBatchScopeLabel')}
              value={letterBatchScope}
              onChange={(value) => setLetterBatchScope(value as CoverLetterBatchScope)}
              options={[
                {
                  value: 'all',
                  label: t('applications.letterBatchScopeAll').replace(
                    '{count}',
                    String(letterBatch?.available ?? 0),
                  ),
                },
                {
                  value: 'simple',
                  label: t('applications.letterBatchScopeSimple').replace(
                    '{count}',
                    String(letterBatch?.availableSimple ?? 0),
                  ),
                },
                {
                  value: 'complex',
                  label: t('applications.letterBatchScopeComplex').replace(
                    '{count}',
                    String(letterBatch?.availableComplex ?? 0),
                  ),
                },
                {
                  value: 'aiApproved',
                  label: t('applications.letterBatchScopeAiApproved').replace(
                    '{count}',
                    String(letterBatch?.availableAiApproved ?? 0),
                  ),
                },
              ]}
            />
            <SelectField
              label={t('application.letterLanguage')}
              value={letterBatchLanguage}
              onChange={(value) => setLetterBatchLanguage(value as CoverLetterLanguage)}
              options={getLetterLanguageOptions()}
            />
            {letterBatchScopeCount <= 0 ? (
              <div className="status-line status-line--error">
                {t('applications.letterBatchScopeEmpty')}
              </div>
            ) : null}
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
        {evaluation.durationMs !== null
          ? ` · ${t('evaluation.duration')}: ${formatDurationSeconds(evaluation.durationMs)}`
          : ''}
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
