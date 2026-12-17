import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { ReactElement } from 'react';
import type { AsyncState } from '@/app/useIpcData';
import {
  COVER_LETTER_CHARACTERS_MAX,
  COVER_LETTER_CHARACTERS_MIN,
  type BrowserSettings,
  type LimitSettings,
  type StackFilterSettings,
} from '@ai-vacancy-hunter/domain';
import type {
  AiSettingsView,
  AppInfo,
  BrowserStatus,
  CoverLetterLanguage,
  CoverLetterSettingsView,
  DbHealth,
} from '@shared/contracts';
import { PageHeader } from '@/components/PageHeader';
import { SystemInfoPanels } from '@/components/SystemInfoPanels';
import { Badge } from '@/components/Badge';
import { CheckboxField, SelectField, TextField } from '@/components/Form';
import { ModelCombobox } from '@/components/ModelCombobox';
import { useTheme, type ThemeMode } from '@/app/theme';
import { getLocale, isLocale, localizeBackendError, setLocale, t, type Locale } from '@/i18n';
import { isPersonalEdition } from '@shared/edition';
import { formatBytes } from '@/lib/format';
import { errorMessage, unwrap } from '@/lib/ipc';
import { showToast } from '@/lib/toast';

function phaseTone(phase: BrowserStatus['phase']): 'neutral' | 'success' | 'warning' | 'danger' {
  switch (phase) {
    case 'ready':
    case 'running':
      return 'success';
    case 'installing':
    case 'starting':
      return 'warning';
    case 'error':
      return 'danger';
    default:
      return 'neutral';
  }
}

interface LimitForm {
  maxApplicationsPerRun: string;
  maxApplicationsPerDay: string;
  allowRealSubmission: boolean;
  minActionDelaySec: string;
  maxActionDelaySec: string;
  sourceCooldownMinutes: string;
  maxPagesPerSource: string;
}

function toLimitForm(limits: LimitSettings): LimitForm {
  return {
    maxApplicationsPerRun: String(limits.maxApplicationsPerRun),
    maxApplicationsPerDay: String(limits.maxApplicationsPerDay),
    allowRealSubmission: limits.allowRealSubmission,
    minActionDelaySec: String(Math.max(1, Math.round(limits.minActionDelayMs / 1000))),
    maxActionDelaySec: String(
      Math.max(1, Math.round(Math.max(limits.maxActionDelayMs, limits.minActionDelayMs) / 1000)),
    ),
    sourceCooldownMinutes: String(limits.sourceCooldownMinutes),
    maxPagesPerSource: String(limits.maxPagesPerSource),
  };
}

export function SettingsPage(): ReactElement {
  const [searchParams] = useSearchParams();
  const { mode, setMode } = useTheme();
  const themeOptions: Array<{ value: ThemeMode; label: string }> = [
    { value: 'system', label: t('theme.system') },
    { value: 'light', label: t('theme.light') },
    { value: 'dark', label: t('theme.dark') },
  ];
  const browserPhaseLabels: Record<BrowserStatus['phase'], string> = {
    'not-installed': t('settings.browser.status.not-installed'),
    ready: t('settings.browser.status.ready'),
    installing: t('settings.browser.status.installing'),
    starting: t('settings.browser.status.starting'),
    running: t('settings.browser.status.running'),
    error: t('settings.browser.status.error'),
  };
  const languageOptions: Array<{ value: Locale; label: string }> = [
    { value: 'uk', label: t('settings.appearance.language.uk') },
    { value: 'ru', label: t('settings.appearance.language.ru') },
    { value: 'en', label: t('settings.appearance.language.en') },
  ];

  const [ai, setAi] = useState<AiSettingsView | null>(null);
  const [apiKey, setApiKey] = useState('');
  const [models, setModels] = useState<string[]>([]);
  const [modelsBusy, setModelsBusy] = useState(false);
  const [modelsMessage, setModelsMessage] = useState('');
  const [browser, setBrowser] = useState<BrowserSettings | null>(null);
  const [browserStatus, setBrowserStatus] = useState<BrowserStatus | null>(null);
  const [browserAction, setBrowserAction] = useState<
    'install' | 'open' | 'close' | 'folder' | 'remove' | null
  >(null);
  const [deleteBrowserProfile, setDeleteBrowserProfile] = useState(false);
  const [limits, setLimits] = useState<LimitForm | null>(null);
  const [letterSettings, setLetterSettings] = useState<CoverLetterSettingsView | null>(null);
  const [letterMaxCharacters, setLetterMaxCharacters] = useState('');
  const [letterSettingsBusy, setLetterSettingsBusy] = useState(false);
  const [evalSettings, setEvalSettings] = useState<{
    minMatchScore: string;
    minConfidence: string;
    stackFilter: StackFilterSettings;
    useResumeInEvaluation: boolean;
  } | null>(null);
  const [dataPath, setDataPath] = useState('');
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null);
  const [dbHealth, setDbHealth] = useState<AsyncState<DbHealth>>({ status: 'loading' });
  const [exportBusy, setExportBusy] = useState(false);
  const [exportMessage, setExportMessage] = useState('');
  const [diagnosticsBusy, setDiagnosticsBusy] = useState(false);
  const [restoreBusy, setRestoreBusy] = useState(false);

  const [loading, setLoading] = useState(true);
  const [aiBusy, setAiBusy] = useState(false);
  const [browserBusy, setBrowserBusy] = useState(false);
  const [limitsBusy, setLimitsBusy] = useState(false);
  const [aiMessage, setAiMessage] = useState('');
  const [aiError, setAiError] = useState('');
  const [browserMessage, setBrowserMessage] = useState('');
  const [limitsMessage, setLimitsMessage] = useState('');
  const [evalBusy, setEvalBusy] = useState(false);
  const [evalMessage, setEvalMessage] = useState('');
  const [globalError, setGlobalError] = useState('');

  const load = useCallback(async (): Promise<void> => {
    try {
      const [
        loadedAi,
        loadedBrowser,
        loadedBrowserStatus,
        loadedLimits,
        loadedEvaluation,
        loadedLetterSettings,
        loadedAppInfo,
        dbHealthResult,
      ] = await Promise.all([
        unwrap(window.api.ai.getSettings()),
        unwrap(window.api.browser.getSettings()),
        unwrap(window.api.browser.getStatus()),
        unwrap(window.api.limits.getSettings()),
        unwrap(window.api.evaluation.getSettings()),
        unwrap(window.api.coverLetters.getSettings()),
        unwrap(window.api.app.getInfo()),
        window.api.db.getHealth(),
      ]);
      setAi(loadedAi);
      setBrowser(loadedBrowser);
      setBrowserStatus(loadedBrowserStatus);
      setLimits(toLimitForm(loadedLimits));
      setLetterSettings(loadedLetterSettings);
      setLetterMaxCharacters(String(loadedLetterSettings.maxCharacters));
      setEvalSettings({
        minMatchScore: String(loadedEvaluation.minMatchScore),
        minConfidence: String(loadedEvaluation.minConfidence),
        stackFilter: loadedEvaluation.stackFilter,
        useResumeInEvaluation: loadedEvaluation.useResumeInEvaluation,
      });
      setAppInfo(loadedAppInfo);
      setDataPath(loadedAppInfo.userDataPath);
      setDbHealth(
        dbHealthResult.ok
          ? { status: 'ready', data: dbHealthResult.data }
          : { status: 'error', message: dbHealthResult.error.message },
      );
      setGlobalError('');
    } catch (caught) {
      setGlobalError(errorMessage(caught));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Начальная загрузка данных из main-процесса — синхронизация с внешней системой.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const aiBaseUrlRef = useRef('');

  useEffect(() => {
    aiBaseUrlRef.current = ai?.baseUrl ?? '';
  }, [ai?.baseUrl]);

  const loadModels = useCallback(
    async (input?: { baseUrl: string; apiKey?: string }): Promise<void> => {
      setModelsBusy(true);
      setModelsMessage('');
      try {
        const result = await unwrap(
          window.api.ai.listModels(input ?? { baseUrl: aiBaseUrlRef.current }),
        );
        setModels(result.models);
        if (!result.ok) {
          setModelsMessage(localizeBackendError(result.message));
        } else if (result.models.length > 0) {
          const firstModel = result.models[0] ?? '';
          setAi((prev) =>
            prev && prev.model.trim().length === 0 && firstModel
              ? { ...prev, model: firstModel }
              : prev,
          );
        }
      } catch (caught) {
        setModelsMessage(errorMessage(caught));
      } finally {
        setModelsBusy(false);
      }
    },
    [],
  );

  useEffect(() => {
    const baseUrl = ai?.baseUrl.trim() ?? '';
    if (!baseUrl || !/^https?:\/\//i.test(baseUrl)) return;
    const key = apiKey.trim();
    if (!key && !ai?.hasApiKey) return;
    const timer = window.setTimeout(() => {
      void loadModels({ baseUrl, ...(key ? { apiKey: key } : {}) });
    }, 500);
    return () => window.clearTimeout(timer);
  }, [ai?.baseUrl, ai?.hasApiKey, apiKey, loadModels]);

  const saveAi = async (clearApiKey = false): Promise<void> => {
    if (!ai) return;
    setAiBusy(true);
    setAiMessage('');
    setAiError('');
    try {
      const saved = await unwrap(
        window.api.ai.saveSettings({
          baseUrl: ai.baseUrl,
          ...(ai.model.trim() ? { model: ai.model.trim() } : {}),
          clearApiKey,
          ...(clearApiKey || apiKey.trim().length === 0 ? {} : { apiKey: apiKey.trim() }),
        }),
      );
      setAi(saved);
      setApiKey('');
      showToast(t('settings.ai.saved'));
      if (clearApiKey) {
        setModels([]);
        setModelsMessage('');
      } else if (saved.hasApiKey) {
        // Модели загружаются автоматически после сохранения ключа/настроек.
        await loadModels({ baseUrl: saved.baseUrl });
      }
    } catch (caught) {
      setAiError(errorMessage(caught));
    } finally {
      setAiBusy(false);
    }
  };

  const testAi = async (): Promise<void> => {
    if (!ai) return;
    setAiBusy(true);
    setAiMessage('');
    setAiError('');
    try {
      const result = await unwrap(
        window.api.ai.testConnection({
          baseUrl: ai.baseUrl.trim(),
          ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}),
        }),
      );
      if (result.ok) {
        setAiMessage(
          `${localizeBackendError(result.message)} · ${result.latencyMs} ${t('common.unit.ms')}`,
        );
      } else {
        setAiError(localizeBackendError(result.message));
      }
    } catch (caught) {
      setAiError(errorMessage(caught));
    } finally {
      setAiBusy(false);
    }
  };

  const saveBrowser = async (): Promise<void> => {
    if (!browser) return;
    setBrowserBusy(true);
    setBrowserMessage('');
    try {
      const saved = await unwrap(window.api.browser.saveSettings(browser));
      setBrowser(saved);
      // Смена движка меняет установленность, каталог и профиль — обновляем
      // карточку сразу, не дожидаясь перезагрузки страницы.
      setBrowserStatus(await unwrap(window.api.browser.getStatus()));
      window.dispatchEvent(new Event('avh:browser-settings-changed'));
      showToast(t('settings.browser.saved'));
    } catch (caught) {
      setGlobalError(errorMessage(caught));
    } finally {
      setBrowserBusy(false);
    }
  };

  const parsedLetterMaxCharacters = Number(letterMaxCharacters);
  const letterMaxCharactersValid =
    Number.isInteger(parsedLetterMaxCharacters) &&
    parsedLetterMaxCharacters >= COVER_LETTER_CHARACTERS_MIN &&
    parsedLetterMaxCharacters <= COVER_LETTER_CHARACTERS_MAX;

  const saveLetterSettings = async (
    defaultLanguage: CoverLetterLanguage,
    maxCharacters: number,
  ): Promise<void> => {
    if (!letterSettings) return;
    setLetterSettingsBusy(true);
    setGlobalError('');
    try {
      const saved = await unwrap(
        window.api.coverLetters.saveSettings({ defaultLanguage, maxCharacters }),
      );
      setLetterSettings(saved);
      setLetterMaxCharacters(String(saved.maxCharacters));
      window.dispatchEvent(new Event('avh:letter-settings-changed'));
      showToast(t('settings.letters.saved'));
    } catch (caught) {
      setGlobalError(errorMessage(caught));
    } finally {
      setLetterSettingsBusy(false);
    }
  };

  const runBrowserAction = async (action: 'install' | 'open' | 'close'): Promise<void> => {
    setBrowserAction(action);
    setBrowserMessage('');
    setGlobalError('');
    try {
      const status = await unwrap(
        action === 'install'
          ? window.api.browser.install()
          : action === 'open'
            ? window.api.browser.openFirst()
            : window.api.browser.close(),
      );
      setBrowserStatus(status);
      setBrowserMessage(
        action === 'install'
          ? t('settings.browser.installed')
          : action === 'open'
            ? t('settings.browser.opened')
            : t('settings.browser.closed'),
      );
    } catch (caught) {
      setGlobalError(errorMessage(caught));
      try {
        setBrowserStatus(await unwrap(window.api.browser.getStatus()));
      } catch {
        // Игнорируем: основная ошибка уже показана.
      }
    } finally {
      setBrowserAction(null);
    }
  };

  const openBrowserFolder = async (): Promise<void> => {
    setBrowserAction('folder');
    setBrowserMessage('');
    setGlobalError('');
    try {
      const result = await unwrap(window.api.browser.openFolder());
      if (!result.opened) setGlobalError(result.message ?? t('common.error'));
    } catch (caught) {
      setGlobalError(errorMessage(caught));
    } finally {
      setBrowserAction(null);
    }
  };

  const removeBrowser = async (): Promise<void> => {
    setBrowserAction('remove');
    setBrowserMessage('');
    setGlobalError('');
    try {
      const info = await unwrap(window.api.browser.getStorageInfo());
      const confirmed = window.confirm(
        t('settings.browser.removeConfirm')
          .replace('{path}', info.installDir || browserStatus?.installDir || '')
          .replace('{size}', formatBytes(info.sizeBytes)),
      );
      if (!confirmed) return;
      const status = await unwrap(window.api.browser.remove(deleteBrowserProfile));
      setBrowserStatus(status);
      setDeleteBrowserProfile(false);
      setBrowserMessage(t('settings.browser.removed'));
      window.dispatchEvent(new Event('avh:browser-settings-changed'));
    } catch (caught) {
      setGlobalError(errorMessage(caught));
      try {
        setBrowserStatus(await unwrap(window.api.browser.getStatus()));
      } catch {
        // Игнорируем: основная ошибка уже показана.
      }
    } finally {
      setBrowserAction(null);
    }
  };

  const saveEvaluationSettings = async (): Promise<void> => {
    if (!evalSettings) return;
    setEvalBusy(true);
    setEvalMessage('');
    try {
      const saved = await unwrap(
        window.api.evaluation.saveSettings({
          minMatchScore: Number(evalSettings.minMatchScore),
          minConfidence: Number(evalSettings.minConfidence),
          stackFilter: evalSettings.stackFilter,
          useResumeInEvaluation: evalSettings.useResumeInEvaluation,
        }),
      );
      setEvalSettings({
        minMatchScore: String(saved.minMatchScore),
        minConfidence: String(saved.minConfidence),
        stackFilter: saved.stackFilter,
        useResumeInEvaluation: saved.useResumeInEvaluation,
      });
      showToast(t('settings.evaluation.saved'));
    } catch (caught) {
      setGlobalError(errorMessage(caught));
    } finally {
      setEvalBusy(false);
    }
  };

  const saveLimits = async (): Promise<void> => {
    if (!limits) return;
    setLimitsBusy(true);
    setLimitsMessage('');
    try {
      const payload: LimitSettings = {
        maxApplicationsPerRun: Number(limits.maxApplicationsPerRun),
        maxApplicationsPerDay: Number(limits.maxApplicationsPerDay),
        allowRealSubmission: limits.allowRealSubmission,
        minActionDelayMs: Math.round(Number(limits.minActionDelaySec) * 1000),
        maxActionDelayMs: Math.round(Number(limits.maxActionDelaySec) * 1000),
        sourceCooldownMinutes: Number(limits.sourceCooldownMinutes),
        maxPagesPerSource: Number(limits.maxPagesPerSource),
      };
      const saved = await unwrap(window.api.limits.saveSettings(payload));
      setLimits(toLimitForm(saved));
      window.dispatchEvent(new Event('avh:limits-changed'));
      showToast(t('settings.limits.saved'));
    } catch (caught) {
      setGlobalError(errorMessage(caught));
    } finally {
      setLimitsBusy(false);
    }
  };

  const openDataDir = async (): Promise<void> => {
    try {
      const result = await unwrap(window.api.app.openDataDir());
      if (!result.opened) setGlobalError(result.message ?? t('common.error'));
    } catch (caught) {
      setGlobalError(errorMessage(caught));
    }
  };

  const exportDiagnostics = async (): Promise<void> => {
    setDiagnosticsBusy(true);
    setExportMessage('');
    try {
      const result = await unwrap(window.api.app.exportDiagnostics());
      if (result.exported) setExportMessage(localizeBackendError(result.message));
      else if (result.message && !result.message.includes('отменён'))
        setGlobalError(localizeBackendError(result.message));
    } catch (caught) {
      setGlobalError(errorMessage(caught));
    } finally {
      setDiagnosticsBusy(false);
    }
  };

  const restoreData = async (): Promise<void> => {
    if (!window.confirm(t('settings.data.restoreConfirm'))) return;
    setRestoreBusy(true);
    setExportMessage('');
    try {
      const result = await unwrap(window.api.app.restoreData());
      if (result.prepared) {
        setExportMessage(localizeBackendError(result.message));
      } else if (result.message && !result.message.includes('отменено')) {
        setGlobalError(localizeBackendError(result.message));
      }
    } catch (caught) {
      setGlobalError(errorMessage(caught));
    } finally {
      setRestoreBusy(false);
    }
  };

  const exportData = async (): Promise<void> => {
    setExportBusy(true);
    setExportMessage('');
    try {
      const result = await unwrap(window.api.app.exportData());
      if (result.exported) {
        setExportMessage(localizeBackendError(result.message));
      } else if (result.message && result.message !== 'Экспорт отменён') {
        setGlobalError(localizeBackendError(result.message));
      }
    } catch (caught) {
      setGlobalError(errorMessage(caught));
    } finally {
      setExportBusy(false);
    }
  };

  useEffect(() => {
    if (searchParams.get('focus') !== 'browser' || loading) return;
    document
      .getElementById('browser-settings')
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [loading, searchParams]);

  if (loading || !ai || !browser || !browserStatus || !limits || !letterSettings || !evalSettings) {
    return (
      <div className="page-stack">
        <PageHeader title={t('settings.title')} subtitle={t('settings.subtitle')} />
        <p className="muted">{t('common.loading')}</p>
        {globalError ? <div className="status-line status-line--error">{globalError}</div> : null}
      </div>
    );
  }

  return (
    <div className="page-stack">
      <PageHeader title={t('settings.title')} subtitle={t('settings.subtitle')} />

      {globalError ? <div className="status-line status-line--error">{globalError}</div> : null}

      <section className="panel" aria-labelledby="appearance-title">
        <h2 className="panel__title" id="appearance-title">
          {t('settings.appearance.title')}
        </h2>
        <div className="field">
          <span className="field__label" id="theme-label">
            {t('settings.appearance.theme')}
          </span>
          <div className="segmented" role="radiogroup" aria-labelledby="theme-label">
            {themeOptions.map((option) => (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={mode === option.value}
                className={
                  mode === option.value
                    ? 'segmented__item segmented__item--active'
                    : 'segmented__item'
                }
                onClick={() => setMode(option.value)}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
        <SelectField
          label={t('settings.appearance.language')}
          value={getLocale()}
          onChange={(value) => {
            if (isLocale(value)) setLocale(value);
          }}
          options={languageOptions}
        />
      </section>

      <section className="panel">
        <h2 className="panel__title">{t('settings.ai.title')}</h2>
        <p className="muted-small">{t('settings.ai.hint')}</p>
        <p className="muted-small" style={{ marginTop: 6 }}>
          {t('settings.ai.openRouterHint')}
        </p>
        <div className="status-line status-line--info" style={{ marginTop: 10 }}>
          {t('settings.ai.optionalNote')}
        </div>

        <div className="section-stack" style={{ marginTop: 12 }}>
          <div className="form-grid">
            <TextField
              label={t('settings.ai.baseUrl')}
              value={ai.baseUrl}
              onChange={(value) => {
                setAi({ ...ai, baseUrl: value, model: '' });
                setModels([]);
                setModelsMessage('');
              }}
              placeholder="https://api.deepseek.com/v1"
            />
            <ModelCombobox
              label={t('settings.ai.model')}
              value={ai.model}
              onChange={(value) => setAi({ ...ai, model: value })}
              options={models}
              placeholder="deepseek-chat"
              hint={
                modelsBusy
                  ? t('settings.ai.modelsLoading')
                  : models.length > 0
                    ? `${t('settings.ai.modelsHint')} · ${t('settings.ai.modelsFound')}: ${models.length}`
                    : t('settings.ai.modelsHint')
              }
            />
          </div>

          <p className="muted-small">{t('settings.ai.modelsAutoHint')}</p>
          <p className="muted-small">{t('settings.ai.localTimeoutHint')}</p>

          {modelsMessage ? (
            <div className="status-line status-line--error">{modelsMessage}</div>
          ) : null}

          <TextField
            label={t('settings.ai.apiKey')}
            type="password"
            value={apiKey}
            onChange={setApiKey}
            placeholder={
              ai.hasApiKey ? t('settings.ai.apiKeyPlaceholderSaved') : t('settings.ai.noKey')
            }
            hint={ai.hasApiKey ? t('settings.ai.apiKeySaved') : t('settings.ai.apiKeyHint')}
            autoComplete="off"
          />

          <div className="inline-actions">
            <button
              type="button"
              className="button button--primary"
              onClick={() => void saveAi()}
              disabled={aiBusy}
            >
              {aiBusy ? t('common.saving') : t('common.save')}
            </button>
            <button
              type="button"
              className="button"
              onClick={() => void testAi()}
              disabled={aiBusy}
            >
              {t('settings.ai.test')}
            </button>
            {ai.hasApiKey ? (
              <button
                type="button"
                className="button button--danger"
                onClick={() => void saveAi(true)}
                disabled={aiBusy}
              >
                {t('settings.ai.clearKey')}
              </button>
            ) : null}
          </div>

          {aiMessage ? <div className="status-line status-line--success">{aiMessage}</div> : null}
          {aiError ? <div className="status-line status-line--error">{aiError}</div> : null}
        </div>
      </section>

      <section className="panel">
        <h2 className="panel__title">{t('settings.letters.title')}</h2>
        <p className="muted-small">{t('settings.letters.hint')}</p>
        <div className="section-stack" style={{ marginTop: 12 }}>
          <SelectField
            label={t('settings.letters.defaultLanguage')}
            value={letterSettings.defaultLanguage}
            onChange={(value) =>
              void saveLetterSettings(
                value as CoverLetterLanguage,
                letterMaxCharactersValid ? parsedLetterMaxCharacters : letterSettings.maxCharacters,
              )
            }
            options={[
              { value: 'auto', label: t('application.letterLanguageAuto') },
              { value: 'uk', label: t('application.letterLanguageUk') },
              { value: 'en', label: t('application.letterLanguageEn') },
              { value: 'ru', label: t('application.letterLanguageRu') },
            ]}
          />
          <TextField
            label={t('settings.letters.maxCharacters')}
            type="number"
            min={COVER_LETTER_CHARACTERS_MIN}
            max={COVER_LETTER_CHARACTERS_MAX}
            step={50}
            value={letterMaxCharacters}
            onChange={setLetterMaxCharacters}
            hint={t('settings.letters.maxCharactersHint')}
          />
          <div className="inline-actions">
            <button
              type="button"
              className="button button--primary button--small"
              onClick={() =>
                void saveLetterSettings(letterSettings.defaultLanguage, parsedLetterMaxCharacters)
              }
              disabled={
                letterSettingsBusy ||
                !letterMaxCharactersValid ||
                parsedLetterMaxCharacters === letterSettings.maxCharacters
              }
            >
              {letterSettingsBusy ? t('common.saving') : t('settings.letters.save')}
            </button>
          </div>
          {letterSettingsBusy ? <p className="muted-small">{t('common.saving')}</p> : null}
        </div>
      </section>

      <section className="panel">
        <div className="panel-heading">
          <h2 className="panel__title" style={{ marginBottom: 0 }}>
            {t('settings.evaluation.title')}
          </h2>
          <span className="adapter-tag">{t('settings.evaluation.scopeBadge')}</span>
        </div>
        <p className="muted-small">{t('settings.evaluation.hint')}</p>

        <div className="section-stack" style={{ marginTop: 12 }}>
          <div className="form-grid">
            <TextField
              label={t('settings.evaluation.minScore')}
              type="number"
              min={0}
              max={100}
              value={evalSettings.minMatchScore}
              onChange={(value) => setEvalSettings({ ...evalSettings, minMatchScore: value })}
              hint={t('settings.evaluation.minScoreHint')}
            />
            <TextField
              label={t('settings.evaluation.minConfidence')}
              type="number"
              min={0}
              max={1}
              step={0.05}
              value={evalSettings.minConfidence}
              onChange={(value) => setEvalSettings({ ...evalSettings, minConfidence: value })}
              hint={t('settings.evaluation.minConfidenceHint')}
            />
          </div>
          <CheckboxField
            label={t('settings.evaluation.useResume')}
            checked={evalSettings.useResumeInEvaluation}
            onChange={(checked) =>
              setEvalSettings({ ...evalSettings, useResumeInEvaluation: checked })
            }
            hint={t('settings.evaluation.useResumeHint')}
          />
          <div className="inline-actions">
            <button
              type="button"
              className="button button--primary"
              onClick={() => void saveEvaluationSettings()}
              disabled={evalBusy}
            >
              {evalBusy ? t('common.saving') : t('common.save')}
            </button>
          </div>
          {evalMessage ? (
            <div className="status-line status-line--success">{evalMessage}</div>
          ) : null}
        </div>
      </section>

      <section className="panel">
        <h2 className="panel__title">{t('settings.limits.title')}</h2>
        {isPersonalEdition ? <p className="muted-small">{t('settings.limits.hint')}</p> : null}

        <div className="section-stack" style={{ marginTop: 12 }}>
          {isPersonalEdition ? (
            <div className="settings-group">
              <div className="panel-heading">
                <h3 className="settings-group__title">{t('settings.limits.applicationsTitle')}</h3>
                <span className="adapter-tag">{t('settings.limits.applicationsBadge')}</span>
              </div>
              <p className="muted-small">{t('settings.limits.applicationsHint')}</p>
              <div className="form-grid">
                <TextField
                  label={t('settings.limits.perDay')}
                  type="number"
                  min={0}
                  max={200}
                  value={limits.maxApplicationsPerDay}
                  onChange={(value) => setLimits({ ...limits, maxApplicationsPerDay: value })}
                />
                <TextField
                  label={t('settings.limits.delayMin')}
                  type="number"
                  min={1}
                  max={600}
                  step={1}
                  value={limits.minActionDelaySec}
                  onChange={(value) => setLimits({ ...limits, minActionDelaySec: value })}
                />
                <TextField
                  label={t('settings.limits.delayMax')}
                  type="number"
                  min={1}
                  max={600}
                  step={1}
                  value={limits.maxActionDelaySec}
                  onChange={(value) => setLimits({ ...limits, maxActionDelaySec: value })}
                  hint={t('settings.limits.delayHint')}
                />
              </div>
              <CheckboxField
                label={t('settings.limits.allowRealSubmission')}
                checked={limits.allowRealSubmission}
                onChange={(checked) => setLimits({ ...limits, allowRealSubmission: checked })}
                hint={t('settings.limits.allowRealSubmissionHint')}
              />
            </div>
          ) : null}

          <div className="settings-group">
            <div className="panel-heading">
              <h3 className="settings-group__title">{t('settings.limits.scanTitle')}</h3>
              <span className="adapter-tag">{t('settings.limits.scanBadge')}</span>
            </div>
            <p className="muted-small">{t('settings.limits.scanHint')}</p>
            <div className="form-grid">
              <TextField
                label={t('settings.limits.cooldown')}
                type="number"
                min={1}
                max={1440}
                value={limits.sourceCooldownMinutes}
                onChange={(value) => setLimits({ ...limits, sourceCooldownMinutes: value })}
              />
              <TextField
                label={t('settings.limits.pages')}
                type="number"
                min={1}
                max={100}
                value={limits.maxPagesPerSource}
                onChange={(value) => setLimits({ ...limits, maxPagesPerSource: value })}
              />
            </div>
          </div>

          <div className="inline-actions">
            <button
              type="button"
              className="button button--primary"
              onClick={() => void saveLimits()}
              disabled={limitsBusy}
            >
              {limitsBusy ? t('common.saving') : t('common.save')}
            </button>
          </div>
          {limitsMessage ? (
            <div className="status-line status-line--success">{limitsMessage}</div>
          ) : null}
        </div>
      </section>

      <section className="panel">
        <h2 className="panel__title">{t('settings.data.title')}</h2>
        <p className="muted-small">{t('settings.data.hint')}</p>

        <div className="section-stack" style={{ marginTop: 12 }}>
          <div>
            <span className="field__label">{t('settings.data.path')}</span>
            <p className="mono">{dataPath}</p>
          </div>
          <div className="inline-actions">
            <button type="button" className="button" onClick={() => void openDataDir()}>
              {t('settings.data.open')}
            </button>
            <button
              type="button"
              className="button"
              onClick={() => void exportData()}
              disabled={exportBusy}
            >
              {exportBusy ? t('common.loading') : t('settings.data.export')}
            </button>
            <button
              type="button"
              className="button"
              onClick={() => void exportDiagnostics()}
              disabled={diagnosticsBusy}
            >
              {diagnosticsBusy ? t('common.loading') : t('settings.data.diagnostics')}
            </button>
            <button
              type="button"
              className="button button--danger"
              onClick={() => void restoreData()}
              disabled={restoreBusy}
            >
              {restoreBusy ? t('common.loading') : t('settings.data.restore')}
            </button>
          </div>
          <p className="muted-small">{t('settings.data.exportHint')}</p>
          {exportMessage ? (
            <div className="status-line status-line--success">{exportMessage}</div>
          ) : null}

          <details className="tech-details">
            <summary className="tech-details__summary">{t('settings.tech.title')}</summary>
            <div className="panel-grid" style={{ marginTop: 12 }}>
              <SystemInfoPanels
                info={appInfo ? { status: 'ready', data: appInfo } : { status: 'loading' }}
                dbHealth={dbHealth}
              />
            </div>
          </details>
        </div>
      </section>

      <section className="panel" id="browser-settings">
        <h2 className="panel__title">{t('settings.browser.title')}</h2>

        <div className="section-stack" style={{ marginTop: 12 }}>
          <dl className="details-list">
            <div className="details-list__row">
              <dt>{t('settings.browser.status')}</dt>
              <dd>
                <Badge tone={phaseTone(browserStatus.phase)}>
                  {browserPhaseLabels[browserStatus.phase]}
                </Badge>
              </dd>
            </div>
            <div className="details-list__row">
              <dt>{t('settings.browser.version')}</dt>
              <dd>{browserStatus.version ?? '—'}</dd>
            </div>
            <div className="details-list__row details-list__row--wide">
              <dt>{t('settings.browser.installDir')}</dt>
              <dd className="mono">{browserStatus.installDir || '—'}</dd>
            </div>
            <div className="details-list__row details-list__row--wide">
              <dt>{t('settings.browser.profilePath')}</dt>
              <dd className="mono">{browserStatus.profilePath}</dd>
            </div>
            {browserStatus.lastError ? (
              <div className="details-list__row details-list__row--wide">
                <dt>{t('settings.browser.lastError')}</dt>
                <dd className="error-text">{browserStatus.lastError}</dd>
              </div>
            ) : null}
          </dl>

          <div className="inline-actions">
            {!browserStatus.installed ? (
              <button
                type="button"
                className="button button--primary"
                onClick={() => void runBrowserAction('install')}
                disabled={browserAction !== null}
              >
                {browserAction === 'install'
                  ? t('settings.browser.installing')
                  : t('settings.browser.install')}
              </button>
            ) : null}
            {browserStatus.installed ? (
              <button
                type="button"
                className="button button--primary"
                onClick={() => void runBrowserAction('open')}
                disabled={browserAction !== null}
              >
                {browserAction === 'open'
                  ? t('settings.browser.opening')
                  : t('settings.browser.open')}
              </button>
            ) : null}
            {browserStatus.running ? (
              <button
                type="button"
                className="button"
                onClick={() => void runBrowserAction('close')}
                disabled={browserAction !== null}
              >
                {browserAction === 'close'
                  ? t('settings.browser.closing')
                  : t('settings.browser.close')}
              </button>
            ) : null}
            {browserStatus.installed ? (
              <>
                <button
                  type="button"
                  className="button"
                  onClick={() => void openBrowserFolder()}
                  disabled={browserAction !== null}
                >
                  {t('settings.browser.openFolder')}
                </button>
                <button
                  type="button"
                  className="button button--danger"
                  onClick={() => void removeBrowser()}
                  disabled={browserStatus.running || browserAction !== null}
                  title={
                    browserStatus.running ? t('settings.browser.removeWhileRunning') : undefined
                  }
                >
                  {browserAction === 'remove'
                    ? t('settings.browser.removing')
                    : t('settings.browser.remove')}
                </button>
              </>
            ) : null}
          </div>

          {browserStatus.installed ? (
            <CheckboxField
              label={t('settings.browser.removeProfile')}
              checked={deleteBrowserProfile}
              onChange={setDeleteBrowserProfile}
              hint={t('settings.browser.removeProfileHint')}
            />
          ) : null}

          {!browserStatus.installed ? (
            <p className="muted-small">{t('settings.browser.installHint')}</p>
          ) : null}
          <p className="muted-small">{t('settings.browser.shortcutNote')}</p>
          <p className="muted-small">{t('settings.browser.uninstallNote')}</p>

          <SelectField
            label={t('settings.browser.engine')}
            value={browser.engine}
            onChange={(value) =>
              setBrowser({ ...browser, engine: value as BrowserSettings['engine'] })
            }
            options={[
              { value: 'camoufox', label: t('settings.browser.camoufox') },
              { value: 'chromium', label: t('settings.browser.chromium') },
            ]}
          />
          {isPersonalEdition ? (
            <>
              <CheckboxField
                label={t('settings.browser.headless')}
                checked={browser.headless}
                onChange={(checked) => setBrowser({ ...browser, headless: checked })}
                hint={t('settings.browser.headlessHint')}
              />
              <CheckboxField
                label={t('settings.browser.debugWindow')}
                checked={browser.showBackgroundWindow}
                onChange={(checked) => setBrowser({ ...browser, showBackgroundWindow: checked })}
                hint={t('settings.browser.debugWindowHint')}
              />
            </>
          ) : null}
          <div className="inline-actions">
            <button
              type="button"
              className="button button--primary"
              onClick={() => void saveBrowser()}
              disabled={browserBusy}
            >
              {browserBusy ? t('common.saving') : t('common.save')}
            </button>
          </div>
          {browserMessage ? (
            <div className="status-line status-line--success">{browserMessage}</div>
          ) : null}
        </div>
      </section>
    </div>
  );
}
