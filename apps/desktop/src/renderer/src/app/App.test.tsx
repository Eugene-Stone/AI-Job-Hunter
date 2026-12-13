import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createEmptyCandidateProfile } from '@ai-vacancy-hunter/domain';
import type { AppInfo, DashboardSummary, DbHealth, IpcResult } from '@shared/contracts';
import { App } from './App';

const appInfo: AppInfo = {
  name: 'AI Vacancy Hunter',
  edition: 'personal',
  version: '0.1.0',
  electronVersion: '43.9.1',
  chromeVersion: '150.0.7871.250',
  nodeVersion: '24.23.0',
  platform: 'darwin',
  arch: 'x64',
  isPackaged: false,
  userDataPath: '/tmp/ai-vacancy-hunter',
};

const dbHealth: DbHealth = {
  status: 'ok',
  file: '/tmp/ai-vacancy-hunter/data/app.db',
  schemaVersion: 1,
  appliedMigrations: ['0000_strong_boomerang'],
};

const summary: DashboardSummary = {
  jobsTotal: 7,
  jobsAvailable: 5,
  reviewPending: 2,
  applicationsSubmitted: 1,
  sourcesTotal: 12,
  sourcesEnabled: 12,
  jobsByAdapter: [
    { adapterKey: 'djinni', count: 4 },
    { adapterKey: 'workua', count: 3 },
  ],
};

const idleEvaluation = {
  running: false,
  total: 0,
  processed: 0,
  matched: 0,
  review: 0,
  rejected: 0,
  failed: 0,
  promptTokens: 0,
  completionTokens: 0,
  totalTokens: 0,
  currentJobId: null,
  currentJobTitle: null,
  startedAt: null,
  finishedAt: null,
  lastError: null,
};

const idleScan = {
  running: false,
  totalSources: 0,
  processedSources: 0,
  skippedSources: 0,
  currentSourceId: null,
  currentSourceName: null,
  startedAt: null,
  finishedAt: null,
  pagesScanned: 0,
  jobsFound: 0,
  jobsCreated: 0,
  jobsUpdated: 0,
  lastError: null,
};

function ok<T>(data: T): Promise<IpcResult<T>> {
  return Promise.resolve({ ok: true, data });
}

function installApi(): void {
  Object.defineProperty(window, 'api', {
    configurable: true,
    value: {
      app: {
        getInfo: vi.fn(() => ok(appInfo)),
        openDataDir: vi.fn(() => ok({ opened: true })),
      },
      db: { getHealth: vi.fn(() => ok(dbHealth)) },
      dashboard: { getSummary: vi.fn(() => ok(summary)) },
      sources: {
        list: vi.fn(() => ok([])),
        create: vi.fn(),
        update: vi.fn(),
        remove: vi.fn(),
        reorder: vi.fn(),
        testUrl: vi.fn(),
      },
      profile: {
        get: vi.fn(() => ok(createEmptyCandidateProfile())),
        save: vi.fn(),
      },
      documents: {
        getCv: vi.fn(() => ok({ metadata: null, available: false })),
        pickCv: vi.fn(),
        removeCv: vi.fn(),
        getCoverLetter: vi.fn(() => ok({ text: '', hash: '', updatedAt: null })),
        saveCoverLetter: vi.fn(),
      },
      ai: {
        getSettings: vi.fn(() =>
          ok({ baseUrl: 'https://api.deepseek.com/v1', model: 'Flash', hasApiKey: false }),
        ),
        saveSettings: vi.fn(),
        testConnection: vi.fn(),
        listModels: vi.fn(() => ok({ ok: true, models: [], message: '' })),
      },
      browser: {
        getSettings: vi.fn(() =>
          ok({ engine: 'camoufox', headless: false, showBackgroundWindow: false }),
        ),
        saveSettings: vi.fn(),
        getStatus: vi.fn(() =>
          ok({
            provider: 'camoufox',
            phase: 'not-installed',
            installed: false,
            version: null,
            installDir: '/tmp/camoufox',
            profilePath: '/tmp/profile',
            running: false,
            lastError: null,
          }),
        ),
        install: vi.fn(),
        open: vi.fn(),
        openFirst: vi.fn(),
        close: vi.fn(),
      },
      limits: {
        getSettings: vi.fn(() =>
          ok({
            maxApplicationsPerRun: 1,
            maxApplicationsPerDay: 5,
            allowRealSubmission: false,
            minActionDelayMs: 3000,
            maxActionDelayMs: 3000,
            sourceCooldownMinutes: 30,
            maxPagesPerSource: 20,
          }),
        ),
        saveSettings: vi.fn(),
      },
      scan: {
        startAll: vi.fn(),
        startSource: vi.fn(),
        stop: vi.fn(),
        getStatus: vi.fn(() => ok(idleScan)),
      },
      vacancies: {
        list: vi.fn(() => ok({ items: [], total: 0, totalAll: 0, available: 0, unchecked: 0 })),
        get: vi.fn(),
        open: vi.fn(),
        clearHistory: vi.fn(),
      },
      applications: {
        check: vi.fn(),
      },
      availability: {
        start: vi.fn(),
        stop: vi.fn(),
        getStatus: vi.fn(() =>
          ok({
            running: false,
            total: 0,
            processed: 0,
            available: 0,
            unavailable: 0,
            alreadyApplied: 0,
            failed: 0,
            currentJobTitle: null,
            startedAt: null,
            finishedAt: null,
            lastError: null,
          }),
        ),
      },
      review: {
        list: vi.fn(() => ok([])),
        analyze: vi.fn(),
        update: vi.fn(),
      },
      evaluation: {
        run: vi.fn(),
        retry: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
        getStatus: vi.fn(() => ok(idleEvaluation)),
        getSettings: vi.fn(() =>
          ok({
            minMatchScore: 65,
            minConfidence: 0.7,
            stackFilter: {
              enabled: true,
              skills: ['React', 'Next.js', 'HTML', 'CSS'],
              requiredTechnologies: ['React', 'Next.js'],
              undesirableTechnologies: ['Shopify', 'Angular', 'Vue.js'],
            },
          }),
        ),
        saveSettings: vi.fn(),
      },
    },
  });
}

beforeEach(() => {
  installApi();
});

describe('application shell', () => {
  it('renders the dashboard and loads data only through window.api', async () => {
    render(<App />);

    expect(screen.getByRole('heading', { name: 'Обзор' })).toBeInTheDocument();
    expect(await screen.findByText('43.9.1')).toBeInTheDocument();
    expect(await screen.findByText('7')).toBeInTheDocument();
    expect(window.api.app.getInfo).toHaveBeenCalledTimes(1);
    expect(window.api.db.getHealth).toHaveBeenCalledTimes(1);
    expect(window.api.dashboard.getSummary).toHaveBeenCalledTimes(1);
  });

  it('shows browser setup notice when browser is not installed', async () => {
    render(<App />);

    expect(await screen.findByText('Для работы нужен браузер')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Открыть настройки браузера' })).toBeInTheDocument();
  });

  it('does not show removed status badges and banners', () => {
    render(<App />);

    expect(screen.queryByText('Автоотклики выключены')).not.toBeInTheDocument();
    expect(screen.queryByText(/Безопасный режим по умолчанию/)).not.toBeInTheDocument();
  });

  it('navigates between sections', async () => {
    render(<App />);

    fireEvent.click(screen.getByRole('link', { name: 'Источники' }));

    expect(await screen.findByRole('heading', { name: 'Источники' })).toBeInTheDocument();
    expect(await screen.findByText('Источников нет')).toBeInTheDocument();
  });

  it('applies the selected theme', async () => {
    render(<App />);

    fireEvent.click(screen.getByRole('link', { name: 'Настройки' }));
    fireEvent.click(await screen.findByRole('radio', { name: 'Тёмная' }));

    await waitFor(() => {
      expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    });
    expect(window.localStorage.getItem('avh.theme')).toBe('dark');
  });

  it('loads the profile form', async () => {
    render(<App />);

    fireEvent.click(screen.getByRole('link', { name: 'Профиль и документы' }));

    expect(await screen.findByLabelText('Полное имя')).toBeInTheDocument();
    expect(
      screen.queryByDisplayValue(/Военная тематика и оборонная промышленность/),
    ).not.toBeInTheDocument();
  });

  it('allows typing commas in list fields', async () => {
    render(<App />);

    fireEvent.click(screen.getByRole('link', { name: 'Профиль и документы' }));
    const input = await screen.findByLabelText(/Желаемые должности/);

    fireEvent.change(input, { target: { value: 'Fullstack, React' } });
    expect(input).toHaveValue('Fullstack, React');
  });

  it('hides support UI when donation details are not configured', () => {
    render(<App />);

    expect(screen.queryByRole('link', { name: 'Поддержать' })).not.toBeInTheDocument();
    expect(screen.queryByText('Поддержать AI Vacancy Hunter')).not.toBeInTheDocument();
  });

  it('shows an honest empty state when no vacancies were collected', async () => {
    render(<App />);

    fireEvent.click(screen.getByRole('link', { name: 'Вакансии' }));

    expect(await screen.findByRole('heading', { name: 'Вакансии' })).toBeInTheDocument();
    expect(await screen.findByText('Вакансий пока нет')).toBeInTheDocument();
  });
});
