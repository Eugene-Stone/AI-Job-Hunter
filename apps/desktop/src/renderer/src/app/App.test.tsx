import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createEmptyCandidateProfile } from '@ai-vacancy-hunter/domain';
import type { AppInfo, DashboardSummary, DbHealth, IpcResult } from '@shared/contracts';
import { setLocale } from '@/i18n';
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
  jobsReviewed: 7,
  jobsAvailable: 5,
  reviewPending: 2,
  applicationsSent: 1,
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
  currentJobSourceName: null,
  currentJobAdapterKey: null,
  startedAt: null,
  finishedAt: null,
  lastError: null,
  pendingAll: 0,
  pendingSimple: 0,
  pendingComplex: 0,
  evaluatedAll: 0,
  evaluatedSimple: 0,
  evaluatedComplex: 0,
};

const idleLetterBatch = {
  running: false,
  total: 0,
  processed: 0,
  generated: 0,
  failed: 0,
  available: 0,
  availableSimple: 0,
  availableComplex: 0,
  availableAiApproved: 0,
  currentJobId: null,
  currentJobTitle: null,
  currentJobSourceName: null,
  currentJobAdapterKey: null,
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
        dryRun: vi.fn(),
        submit: vi.fn(),
        openScreenshot: vi.fn(),
        list: vi.fn(),
        retry: vi.fn(),
        reconcile: vi.fn(),
        batchStart: vi.fn(() =>
          ok({
            running: true,
            total: 0,
            available: 0,
            availableAiApproved: 0,
            processed: 0,
            submitted: 0,
            unconfirmed: 0,
            failed: 0,
            skipped: 0,
            currentJobTitle: null,
            currentJobSourceName: null,
            currentJobAdapterKey: null,
            startedAt: null,
            finishedAt: null,
            lastError: null,
          }),
        ),
        batchStop: vi.fn(),
        batchStatus: vi.fn(() =>
          ok({
            running: false,
            total: 0,
            available: 0,
            availableAiApproved: 0,
            processed: 0,
            submitted: 0,
            unconfirmed: 0,
            failed: 0,
            skipped: 0,
            currentJobTitle: null,
            currentJobSourceName: null,
            currentJobAdapterKey: null,
            startedAt: null,
            finishedAt: null,
            lastError: null,
          }),
        ),
      },
      availability: {
        start: vi.fn(() =>
          ok({
            running: false,
            total: 0,
            processed: 0,
            available: 0,
            unavailable: 0,
            alreadyApplied: 0,
            failed: 0,
            currentJobTitle: null,
            currentJobSourceName: null,
            currentJobAdapterKey: null,
            startedAt: null,
            finishedAt: null,
            lastError: null,
          }),
        ),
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
      coverLetters: {
        generate: vi.fn(),
        save: vi.fn(),
        batchStart: vi.fn(() => ok(idleLetterBatch)),
        batchStop: vi.fn(),
        batchStatus: vi.fn(() => ok(idleLetterBatch)),
        getSettings: vi.fn(() => ok({ defaultLanguage: 'auto', maxCharacters: 1000 })),
        saveSettings: vi.fn((input) => ok(input)),
      },
      evaluation: {
        run: vi.fn(),
        retry: vi.fn(),
        start: vi.fn(() => ok(idleEvaluation)),
        stop: vi.fn(),
        getStatus: vi.fn(() => ok(idleEvaluation)),
        getSettings: vi.fn(() =>
          ok({
            minMatchScore: 65,
            minConfidence: 0.7,
            useResumeInEvaluation: false,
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
  window.localStorage.removeItem('avh.locale');
  setLocale('uk');
  installApi();
});

describe('application shell', () => {
  it('renders the dashboard and loads data only through window.api', async () => {
    render(<App />);

    expect(screen.getByRole('heading', { name: 'Огляд' })).toBeInTheDocument();
    expect(await screen.findByText('43.9.1')).toBeInTheDocument();
    expect(await screen.findByText('7')).toBeInTheDocument();
    expect(window.api.app.getInfo).toHaveBeenCalledTimes(1);
    expect(window.api.db.getHealth).toHaveBeenCalledTimes(1);
    expect(window.api.dashboard.getSummary).toHaveBeenCalledTimes(1);
  });

  it('shows browser setup notice when browser is not installed', async () => {
    render(<App />);

    expect(await screen.findByText('Для роботи потрібен браузер')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Відкрити налаштування браузера' }),
    ).toBeInTheDocument();
  });

  it('shows the first-run checklist and marks the AI key step as optional', async () => {
    render(<App />);

    expect(await screen.findByRole('heading', { name: 'Перший запуск' })).toBeInTheDocument();
    expect(screen.getByText('AI-ключ')).toBeInTheDocument();
    expect(screen.getByText('Необов’язково')).toBeInTheDocument();
    expect(screen.getByText(/без AI-ключа працюють збір вакансій/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Налаштувати браузер' })).toBeInTheDocument();
  });

  it('does not show removed status badges and banners', () => {
    render(<App />);

    expect(screen.queryByText('Автоотклики выключены')).not.toBeInTheDocument();
    expect(screen.queryByText(/Безопасный режим по умолчанию/)).not.toBeInTheDocument();
  });

  it('navigates between sections', async () => {
    render(<App />);

    fireEvent.click(screen.getByRole('link', { name: 'Джерела' }));

    expect(await screen.findByRole('heading', { name: 'Джерела' })).toBeInTheDocument();
    expect(await screen.findByText('Немає джерел')).toBeInTheDocument();
  });

  it('applies the selected theme', async () => {
    render(<App />);

    fireEvent.click(screen.getByRole('link', { name: 'Налаштування' }));
    fireEvent.click(await screen.findByRole('radio', { name: 'Темна' }));

    await waitFor(() => {
      expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    });
    expect(window.localStorage.getItem('avh.theme')).toBe('dark');
  });

  it('loads the profile form', async () => {
    render(<App />);

    fireEvent.click(screen.getByRole('link', { name: 'Профіль і документи' }));

    expect(await screen.findByLabelText('Повне ім’я')).toBeInTheDocument();
    expect(
      screen.queryByDisplayValue(/Военная тематика и оборонная промышленность/),
    ).not.toBeInTheDocument();
  });

  it('allows typing commas in list fields', async () => {
    render(<App />);

    fireEvent.click(screen.getByRole('link', { name: 'Профіль і документи' }));
    const input = await screen.findByLabelText(/Бажані посади/);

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

    fireEvent.click(screen.getByRole('link', { name: 'Вакансії' }));

    expect(await screen.findByRole('heading', { name: 'Вакансії' })).toBeInTheDocument();
    expect(await screen.findByText('Вакансій поки немає')).toBeInTheDocument();
    expect(window.api.vacancies.list).toHaveBeenCalledWith(
      expect.objectContaining({ limit: 5000, offset: 0 }),
    );
  });

  it('shows the scan loader globally and on the dashboard and vacancies pages', async () => {
    vi.mocked(window.api.scan.getStatus).mockResolvedValue({
      ok: true,
      data: {
        ...idleScan,
        running: true,
        totalSources: 14,
        processedSources: 2,
        currentSourceName: 'Robota.ua — Рекомендації',
        pagesScanned: 16,
        jobsFound: 240,
        jobsCreated: 3,
        jobsUpdated: 151,
        startedAt: '2026-12-15T10:00:00.000Z',
      },
    });

    render(<App />);

    expect(await screen.findAllByText(/Robota\.ua — Рекомендації/)).not.toHaveLength(0);
    await waitFor(() => {
      expect(document.querySelector('.scan-global')).not.toBeNull();
      expect(document.querySelector('.scan-progress.panel')).not.toBeNull();
    });
    fireEvent.click(screen.getByRole('link', { name: 'Вакансії' }));
    expect(await screen.findByRole('heading', { name: 'Вакансії' })).toBeInTheDocument();
    await waitFor(() => {
      expect(document.querySelector('.scan-global')).not.toBeNull();
      expect(document.querySelector('.scan-progress.panel')).not.toBeNull();
    });

    vi.mocked(window.api.scan.stop).mockResolvedValue({
      ok: true,
      data: {
        ...idleScan,
        running: false,
        finishedAt: '2026-12-15T10:05:00.000Z',
      },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Зупинити сканування' }));
    await waitFor(() => {
      expect(window.api.scan.stop).toHaveBeenCalledTimes(1);
    });
  });

  it('offers evaluation and letter scope choice including complex forms', async () => {
    const sampleJob = {
      id: 'job-1',
      sourceId: 'source-1',
      sourceName: 'Djinni',
      title: 'React Developer',
      company: 'Demo',
      location: 'Remote',
      workFormat: 'remote',
      employmentType: null,
      salaryMin: null,
      salaryMax: null,
      salaryCurrency: null,
      salaryPeriod: null,
      status: 'REVIEW',
      applicationAvailable: true,
      canonicalUrl: 'https://example.test/job-1',
      externalId: null,
      discoveredAt: '2026-12-15T10:00:00.000Z',
      rejectionReason: null,
      rejectionKind: null,
      evaluationCategory: 'REVIEW' as const,
      appliedAt: null,
      formClassification: 'SIMPLE' as const,
    };
    vi.mocked(window.api.vacancies.list).mockImplementation((filters) =>
      Promise.resolve({
        ok: true as const,
        data: filters.hiddenGroup
          ? { items: [], total: 0, totalAll: 0, available: 0, unchecked: 0 }
          : { items: [sampleJob], total: 1, totalAll: 1, available: 1, unchecked: 3 },
      }),
    );
    vi.mocked(window.api.evaluation.getStatus).mockResolvedValue({
      ok: true,
      data: { ...idleEvaluation, pendingAll: 5, pendingSimple: 2, pendingComplex: 3 },
    });
    vi.mocked(window.api.evaluation.start).mockResolvedValue({
      ok: true,
      data: { ...idleEvaluation, pendingAll: 5, pendingSimple: 2, pendingComplex: 3 },
    });
    vi.mocked(window.api.coverLetters.batchStatus).mockResolvedValue({
      ok: true,
      data: {
        ...idleLetterBatch,
        available: 4,
        availableSimple: 2,
        availableComplex: 2,
        availableAiApproved: 1,
      },
    });
    vi.mocked(window.api.coverLetters.batchStart).mockResolvedValue({
      ok: true,
      data: { ...idleLetterBatch, running: true, total: 2 },
    });

    render(<App />);
    fireEvent.click(screen.getByRole('link', { name: 'Вакансії' }));
    expect(await screen.findByText('React Developer')).toBeInTheDocument();
    expect(screen.getByText('Можна відгукнутися')).toBeInTheDocument();
    expect(screen.getByText('AI: На розгляд')).toBeInTheDocument();

    fireEvent.click(await screen.findByRole('button', { name: 'Перевірити решту' }));
    await waitFor(() => {
      expect(window.api.availability.start).toHaveBeenCalledWith(undefined, true);
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Оцінювання AI' }));
    expect(
      await screen.findByRole('heading', { name: 'Які вакансії оцінити?' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /Усі доступні.*5/ })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /Лише з простою.*2/ })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /Лише зі складною.*3/ })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Вакансії для оцінювання'), {
      target: { value: 'simple' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Оцінити' }));
    await waitFor(() => {
      expect(window.api.evaluation.start).toHaveBeenCalledWith(undefined, 'simple', false, 'uk');
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Сформувати відгуки' }));
    expect(await screen.findByRole('heading', { name: 'Сформувати відгуки' })).toBeInTheDocument();
    expect(screen.getByLabelText('Вакансії для листів')).toHaveValue('simple');
    expect(screen.getByRole('option', { name: /Усі доступні.*4/ })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /Лише з простою.*2/ })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /Лише зі складною.*2/ })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /Схвалені AI.*1/ })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Вакансії для листів'), {
      target: { value: 'aiApproved' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Сформувати' }));
    await waitFor(() => {
      expect(window.api.coverLetters.batchStart).toHaveBeenCalledWith('auto', 'aiApproved');
    });
  });

  it('asks before repeating evaluation when every vacancy is already evaluated', async () => {
    const sampleJob = {
      id: 'job-1',
      sourceId: 'source-1',
      sourceName: 'Djinni',
      title: 'React Developer',
      company: 'Demo',
      location: 'Remote',
      workFormat: 'remote',
      employmentType: null,
      salaryMin: null,
      salaryMax: null,
      salaryCurrency: null,
      salaryPeriod: null,
      status: 'REVIEW',
      applicationAvailable: true,
      canonicalUrl: 'https://example.test/job-1',
      externalId: null,
      discoveredAt: '2026-12-15T10:00:00.000Z',
      rejectionReason: null,
      rejectionKind: null,
      evaluationCategory: 'REVIEW' as const,
      appliedAt: null,
      formClassification: 'SIMPLE' as const,
    };
    vi.mocked(window.api.vacancies.list).mockImplementation((filters) =>
      Promise.resolve({
        ok: true as const,
        data: filters.hiddenGroup
          ? { items: [], total: 0, totalAll: 0, available: 0, unchecked: 0 }
          : { items: [sampleJob], total: 1, totalAll: 1, available: 1, unchecked: 0 },
      }),
    );
    vi.mocked(window.api.evaluation.getStatus).mockResolvedValue({
      ok: true,
      data: {
        ...idleEvaluation,
        pendingAll: 0,
        pendingSimple: 0,
        pendingComplex: 0,
        evaluatedAll: 5,
        evaluatedSimple: 2,
        evaluatedComplex: 3,
      },
    });
    vi.mocked(window.api.evaluation.start).mockResolvedValue({
      ok: true,
      data: { ...idleEvaluation, evaluatedAll: 5, evaluatedSimple: 2, evaluatedComplex: 3 },
    });

    render(<App />);
    fireEvent.click(screen.getByRole('link', { name: 'Вакансії' }));
    expect(await screen.findByText('React Developer')).toBeInTheDocument();

    fireEvent.click(await screen.findByRole('button', { name: 'Оцінювання AI' }));
    expect(
      await screen.findByRole('heading', { name: 'Повторити оцінювання?' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Які вакансії оцінити?' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Повторити оцінювання' }));
    expect(
      await screen.findByRole('heading', { name: 'Які вакансії оцінити повторно?' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /Усі доступні.*5/ })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /Лише з простою.*2/ })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /Лише зі складною.*3/ })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Вакансії для оцінювання'), {
      target: { value: 'simple' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Оцінити' }));
    await waitFor(() => {
      expect(window.api.evaluation.start).toHaveBeenCalledWith(undefined, 'simple', true, 'uk');
    });
  });

  it('keeps resume-in-evaluation off by default and saves opt-in', async () => {
    const evaluationSettings = {
      minMatchScore: 65,
      minConfidence: 0.7,
      useResumeInEvaluation: false,
      stackFilter: {
        enabled: true,
        skills: ['React', 'Next.js', 'HTML', 'CSS'],
        requiredTechnologies: ['React', 'Next.js'],
        undesirableTechnologies: ['Shopify', 'Angular', 'Vue.js'],
      },
    };
    vi.mocked(window.api.evaluation.saveSettings).mockResolvedValue({
      ok: true,
      data: { ...evaluationSettings, useResumeInEvaluation: true },
    });

    render(<App />);
    fireEvent.click(screen.getByRole('link', { name: 'Налаштування' }));
    const checkbox = await screen.findByLabelText(/Враховувати текст резюме при AI-оцінці/);
    expect(checkbox).not.toBeChecked();

    fireEvent.click(checkbox);
    expect(checkbox).toBeChecked();
    const section = checkbox.closest('section');
    expect(section).not.toBeNull();
    fireEvent.click(within(section as HTMLElement).getByRole('button', { name: 'Зберегти' }));
    await waitFor(() => {
      expect(window.api.evaluation.saveSettings).toHaveBeenCalledWith(
        expect.objectContaining({ useResumeInEvaluation: true }),
      );
    });
  });

  it('keeps a dismissed availability panel hidden after switching tabs', async () => {
    vi.mocked(window.api.availability.getStatus).mockResolvedValue({
      ok: true,
      data: {
        running: false,
        total: 1,
        processed: 1,
        available: 1,
        unavailable: 0,
        alreadyApplied: 0,
        failed: 0,
        currentJobTitle: null,
        currentJobSourceName: null,
        currentJobAdapterKey: null,
        startedAt: '2026-12-15T11:00:00.000Z',
        finishedAt: '2026-12-15T11:01:00.000Z',
        lastError: null,
      },
    });

    render(<App />);
    fireEvent.click(screen.getByRole('link', { name: 'Вакансії' }));
    expect(await screen.findByText('Перевірка доступності відгуків')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Приховати' }));
    await waitFor(() => {
      expect(screen.queryByText('Перевірка доступності відгуків')).not.toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('link', { name: 'Огляд' }));
    expect(await screen.findByRole('heading', { name: 'Огляд' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: 'Вакансії' }));
    expect(await screen.findByRole('heading', { name: 'Вакансії' })).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByText('Перевірка доступності відгуків')).not.toBeInTheDocument();
    });
  });

  it('recalculates batch send count when only AI-approved vacancies are selected', async () => {
    vi.mocked(window.api.limits.getSettings).mockResolvedValue({
      ok: true,
      data: {
        maxApplicationsPerRun: 1,
        maxApplicationsPerDay: 5,
        allowRealSubmission: true,
        minActionDelayMs: 3000,
        maxActionDelayMs: 3000,
        sourceCooldownMinutes: 30,
        maxPagesPerSource: 20,
      },
    });
    vi.mocked(window.api.vacancies.list).mockResolvedValue({
      ok: true,
      data: { items: [], total: 0, totalAll: 1, available: 0, unchecked: 0 },
    });
    const idleBatch = {
      running: false,
      total: 0,
      available: 5,
      availableAiApproved: 2,
      processed: 0,
      submitted: 0,
      unconfirmed: 0,
      failed: 0,
      skipped: 0,
      currentJobTitle: null,
      currentJobSourceName: null,
      currentJobAdapterKey: null,
      startedAt: null,
      finishedAt: null,
      lastError: null,
    };
    vi.mocked(window.api.applications.batchStatus).mockResolvedValue({ ok: true, data: idleBatch });
    vi.mocked(window.api.applications.batchStart).mockResolvedValue({
      ok: true,
      data: { ...idleBatch, running: true, total: 2 },
    });

    render(<App />);
    fireEvent.click(screen.getByRole('link', { name: 'Вакансії' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Надіслати відгуки' }));
    expect(await screen.findByText('Доступно для надсилання: 5.')).toBeInTheDocument();
    const checkbox = screen.getByLabelText(/Надсилати лише вакансії, схвалені AI/);
    expect(checkbox).not.toBeChecked();

    fireEvent.click(checkbox);
    expect(await screen.findByText('Доступно для надсилання: 2.')).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Усі доступні (2)' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Надіслати (2)' }));
    await waitFor(() => {
      expect(window.api.applications.batchStart).toHaveBeenCalledWith(undefined, true);
    });
  });

  it('switches the full interface to Russian and saves the language choice', async () => {
    render(<App />);

    fireEvent.click(screen.getByRole('link', { name: 'Налаштування' }));
    const language = await screen.findByLabelText('Мова інтерфейсу');
    fireEvent.change(language, { target: { value: 'ru' } });

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Настройки' })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Обзор' })).toBeInTheDocument();
      expect(window.localStorage.getItem('avh.locale')).toBe('ru');
      expect(document.documentElement).toHaveAttribute('lang', 'ru');
    });
  });

  it('lists all supported browser engines in settings and saves selection', async () => {
    vi.mocked(window.api.browser.saveSettings).mockResolvedValue({
      ok: true,
      data: { engine: 'brave', headless: false, showBackgroundWindow: false },
    });

    render(<App />);
    fireEvent.click(screen.getByRole('link', { name: 'Налаштування' }));

    const engineSelect = (await screen.findByLabelText('Рушій')) as HTMLSelectElement;
    const values = Array.from(engineSelect.options).map((option) => option.value);
    expect(values).toEqual([
      'camoufox',
      'chromium',
      'firefox',
      'chrome',
      'brave',
      'edge',
      'vivaldi',
      'opera',
      'system-chromium',
      'thorium',
    ]);

    fireEvent.change(engineSelect, { target: { value: 'brave' } });
    const browserPanel = engineSelect.closest('section');
    expect(browserPanel).not.toBeNull();
    const saveButtons = screen.getAllByRole('button', { name: 'Зберегти' });
    const browserSave = saveButtons.find((button) => browserPanel?.contains(button));
    expect(browserSave).toBeDefined();
    fireEvent.click(browserSave!);

    await waitFor(() => {
      expect(window.api.browser.saveSettings).toHaveBeenCalledWith({
        engine: 'brave',
        headless: false,
        showBackgroundWindow: false,
      });
    });
  });
});
