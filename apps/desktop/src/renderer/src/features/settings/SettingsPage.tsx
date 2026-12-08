import { useCallback, useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import type { BrowserSettings, LimitSettings } from '@ai-job-hunter/domain';
import type { AiSettingsView } from '@shared/contracts';
import { PageHeader } from '@/components/PageHeader';
import { CheckboxField, SelectField, TextField } from '@/components/Form';
import { useTheme, type ThemeMode } from '@/app/theme';
import { t } from '@/i18n';
import { errorMessage, unwrap } from '@/lib/ipc';

const THEME_OPTIONS: Array<{ value: ThemeMode; label: string }> = [
  { value: 'system', label: t('theme.system') },
  { value: 'light', label: t('theme.light') },
  { value: 'dark', label: t('theme.dark') },
];

interface LimitForm {
  maxApplicationsPerRun: string;
  maxApplicationsPerDay: string;
  minActionDelayMs: string;
  sourceCooldownMinutes: string;
}

function toLimitForm(limits: LimitSettings): LimitForm {
  return {
    maxApplicationsPerRun: String(limits.maxApplicationsPerRun),
    maxApplicationsPerDay: String(limits.maxApplicationsPerDay),
    minActionDelayMs: String(limits.minActionDelayMs),
    sourceCooldownMinutes: String(limits.sourceCooldownMinutes),
  };
}

export function SettingsPage(): ReactElement {
  const { mode, setMode } = useTheme();

  const [ai, setAi] = useState<AiSettingsView | null>(null);
  const [apiKey, setApiKey] = useState('');
  const [browser, setBrowser] = useState<BrowserSettings | null>(null);
  const [limits, setLimits] = useState<LimitForm | null>(null);
  const [dataPath, setDataPath] = useState('');

  const [loading, setLoading] = useState(true);
  const [aiBusy, setAiBusy] = useState(false);
  const [browserBusy, setBrowserBusy] = useState(false);
  const [limitsBusy, setLimitsBusy] = useState(false);
  const [aiMessage, setAiMessage] = useState('');
  const [aiError, setAiError] = useState('');
  const [browserMessage, setBrowserMessage] = useState('');
  const [limitsMessage, setLimitsMessage] = useState('');
  const [globalError, setGlobalError] = useState('');

  const load = useCallback(async (): Promise<void> => {
    try {
      const [loadedAi, loadedBrowser, loadedLimits, appInfo] = await Promise.all([
        unwrap(window.api.ai.getSettings()),
        unwrap(window.api.browser.getSettings()),
        unwrap(window.api.limits.getSettings()),
        unwrap(window.api.app.getInfo()),
      ]);
      setAi(loadedAi);
      setBrowser(loadedBrowser);
      setLimits(toLimitForm(loadedLimits));
      setDataPath(appInfo.userDataPath);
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

  const saveAi = async (clearApiKey = false): Promise<void> => {
    if (!ai) return;
    setAiBusy(true);
    setAiMessage('');
    setAiError('');
    try {
      const saved = await unwrap(
        window.api.ai.saveSettings({
          baseUrl: ai.baseUrl,
          model: ai.model,
          clearApiKey,
          ...(clearApiKey || apiKey.trim().length === 0 ? {} : { apiKey: apiKey.trim() }),
        }),
      );
      setAi(saved);
      setApiKey('');
      setAiMessage(t('settings.ai.saved'));
    } catch (caught) {
      setAiError(errorMessage(caught));
    } finally {
      setAiBusy(false);
    }
  };

  const testAi = async (): Promise<void> => {
    setAiBusy(true);
    setAiMessage('');
    setAiError('');
    try {
      const result = await unwrap(window.api.ai.testConnection());
      if (result.ok) {
        setAiMessage(`${result.message} · ${result.latencyMs} мс`);
      } else {
        setAiError(result.message);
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
      setBrowserMessage(t('settings.browser.saved'));
    } catch (caught) {
      setGlobalError(errorMessage(caught));
    } finally {
      setBrowserBusy(false);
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
        minActionDelayMs: Number(limits.minActionDelayMs),
        sourceCooldownMinutes: Number(limits.sourceCooldownMinutes),
      };
      const saved = await unwrap(window.api.limits.saveSettings(payload));
      setLimits(toLimitForm(saved));
      setLimitsMessage(t('settings.limits.saved'));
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

  if (loading || !ai || !browser || !limits) {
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
            {THEME_OPTIONS.map((option) => (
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
      </section>

      <section className="panel">
        <h2 className="panel__title">{t('settings.ai.title')}</h2>
        <p className="muted-small">{t('settings.ai.hint')}</p>

        <div className="section-stack" style={{ marginTop: 12 }}>
          <div className="form-grid">
            <TextField
              label={t('settings.ai.baseUrl')}
              value={ai.baseUrl}
              onChange={(value) => setAi({ ...ai, baseUrl: value })}
              placeholder="https://api.deepseek.com/v1"
            />
            <TextField
              label={t('settings.ai.model')}
              value={ai.model}
              onChange={(value) => setAi({ ...ai, model: value })}
              placeholder="Flash"
            />
          </div>

          <TextField
            label={t('settings.ai.apiKey')}
            type="password"
            value={apiKey}
            onChange={setApiKey}
            placeholder={ai.hasApiKey ? '•••••••• (сохранён)' : t('settings.ai.noKey')}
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
        <h2 className="panel__title">{t('settings.browser.title')}</h2>

        <div className="section-stack" style={{ marginTop: 12 }}>
          <SelectField
            label={t('settings.browser.engine')}
            value={browser.engine}
            onChange={() => undefined}
            options={[{ value: 'camoufox', label: t('settings.browser.camoufox') }]}
          />
          <CheckboxField
            label={t('settings.browser.headless')}
            checked={browser.headless}
            onChange={(checked) => setBrowser({ ...browser, headless: checked })}
            hint={t('settings.browser.headlessHint')}
          />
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

      <section className="panel">
        <h2 className="panel__title">{t('settings.limits.title')}</h2>

        <div className="section-stack" style={{ marginTop: 12 }}>
          <div className="form-grid">
            <TextField
              label={t('settings.limits.perRun')}
              type="number"
              min={0}
              max={50}
              value={limits.maxApplicationsPerRun}
              onChange={(value) => setLimits({ ...limits, maxApplicationsPerRun: value })}
            />
            <TextField
              label={t('settings.limits.perDay')}
              type="number"
              min={0}
              max={200}
              value={limits.maxApplicationsPerDay}
              onChange={(value) => setLimits({ ...limits, maxApplicationsPerDay: value })}
            />
            <TextField
              label={t('settings.limits.delay')}
              type="number"
              min={500}
              max={60_000}
              step={100}
              value={limits.minActionDelayMs}
              onChange={(value) => setLimits({ ...limits, minActionDelayMs: value })}
            />
            <TextField
              label={t('settings.limits.cooldown')}
              type="number"
              min={1}
              max={1440}
              value={limits.sourceCooldownMinutes}
              onChange={(value) => setLimits({ ...limits, sourceCooldownMinutes: value })}
            />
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
          </div>
        </div>
      </section>

      <section className="panel">
        <h2 className="panel__title">{t('settings.later.title')}</h2>
        <p className="muted">{t('settings.later.text')}</p>
      </section>
    </div>
  );
}
