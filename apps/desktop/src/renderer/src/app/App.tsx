import type { ReactElement } from 'react';
import { HashRouter, Link, Route, Routes } from 'react-router-dom';
import { AppShell } from './AppShell';
import { ThemeProvider } from './theme';
import { DashboardPage } from '@/features/dashboard/DashboardPage';
import { SourcesPage } from '@/features/sources/SourcesPage';
import { VacanciesPage } from '@/features/vacancies/VacanciesPage';
import { ReviewQueuePage } from '@/features/review-queue/ReviewQueuePage';
import { ApplicationsPage } from '@/features/applications/ApplicationsPage';
import { ProfilePage } from '@/features/profile/ProfilePage';
import { SettingsPage } from '@/features/settings/SettingsPage';
import { SupportPage } from '@/features/support/SupportPage';
import { t } from '@/i18n';

function NotFoundPage(): ReactElement {
  return (
    <div className="page-stack">
      <h1 className="page-title">{t('notfound.title')}</h1>
      <p className="page-subtitle">{t('notfound.text')}</p>
      <Link className="button button--primary" to="/">
        {t('notfound.back')}
      </Link>
    </div>
  );
}

export function App(): ReactElement {
  return (
    <ThemeProvider>
      <HashRouter>
        <Routes>
          <Route element={<AppShell />}>
            <Route index element={<DashboardPage />} />
            <Route path="sources" element={<SourcesPage />} />
            <Route path="vacancies" element={<VacanciesPage />} />
            <Route path="review" element={<ReviewQueuePage />} />
            <Route path="applications" element={<ApplicationsPage />} />
            <Route path="profile" element={<ProfilePage />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="support" element={<SupportPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </HashRouter>
    </ThemeProvider>
  );
}
