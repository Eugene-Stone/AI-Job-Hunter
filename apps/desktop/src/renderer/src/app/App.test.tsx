import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppInfo, DashboardSummary, DbHealth, IpcResult } from '@shared/contracts';
import { App } from './App';

const appInfo: AppInfo = {
  name: 'AI Job Hunter',
  version: '0.1.0',
  electronVersion: '45.6.1',
  chromeVersion: '156.0.0',
  nodeVersion: '24.23.0',
  platform: 'darwin',
  arch: 'x64',
  isPackaged: false,
  userDataPath: '/tmp/ai-job-hunter',
};

const dbHealth: DbHealth = {
  status: 'ok',
  file: '/tmp/ai-job-hunter/data/app.db',
  schemaVersion: 1,
  appliedMigrations: ['0000_initial'],
};

const summary: DashboardSummary = {
  jobsTotal: 7,
  reviewPending: 2,
  applicationsSubmitted: 1,
  sourcesTotal: 13,
  sourcesEnabled: 11,
};

function ok<T>(data: T): Promise<IpcResult<T>> {
  return Promise.resolve({ ok: true, data });
}

function installApi(): void {
  Object.defineProperty(window, 'api', {
    configurable: true,
    value: {
      app: { getInfo: vi.fn(() => ok(appInfo)) },
      db: { getHealth: vi.fn(() => ok(dbHealth)) },
      dashboard: { getSummary: vi.fn(() => ok(summary)) },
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
    expect(await screen.findByText('45.6.1')).toBeInTheDocument();
    expect(await screen.findByText('7')).toBeInTheDocument();
    expect(window.api.app.getInfo).toHaveBeenCalledTimes(1);
    expect(window.api.db.getHealth).toHaveBeenCalledTimes(1);
    expect(window.api.dashboard.getSummary).toHaveBeenCalledTimes(1);
  });

  it('shows that automatic applications are disabled', () => {
    render(<App />);

    expect(screen.getAllByText('Автоотклики выключены').length).toBeGreaterThan(0);
    expect(screen.getByText(/Безопасный режим по умолчанию/)).toBeInTheDocument();
  });

  it('navigates between sections', async () => {
    render(<App />);

    fireEvent.click(screen.getByRole('link', { name: 'Источники' }));

    expect(await screen.findByRole('heading', { name: 'Источники' })).toBeInTheDocument();
    expect(screen.getByText(/В Phase 2 здесь появятся 13 стартовых URL/)).toBeInTheDocument();
  });

  it('applies the selected theme', async () => {
    render(<App />);

    fireEvent.click(screen.getByRole('link', { name: 'Настройки' }));
    fireEvent.click(await screen.findByRole('radio', { name: 'Тёмная' }));

    await waitFor(() => {
      expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    });
    expect(window.localStorage.getItem('ajh.theme')).toBe('dark');
  });
});
