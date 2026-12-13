import { useEffect } from 'react';
import type { ReactElement } from 'react';
import { HashRouter, Link, Route, Routes } from 'react-router-dom';
import { AppShell } from './AppShell';
import { ThemeProvider } from './theme';
import { DashboardPage } from '@/features/dashboard/DashboardPage';
import { SourcesPage } from '@/features/sources/SourcesPage';
import { VacanciesPage } from '@/features/vacancies/VacanciesPage';
import { ApplicationsPage } from '@/features/applications/ApplicationsPage';
import { ProfilePage } from '@/features/profile/ProfilePage';
import { SettingsPage } from '@/features/settings/SettingsPage';
import { SupportPage } from '@/features/support/SupportPage';
import { t, useLocale } from '@/i18n';
import { isPersonalEdition } from '@shared/edition';
import { hasDonationDetails } from '@/config/donation';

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
  const locale = useLocale();

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  return (
    <ThemeProvider>
      <HashRouter>
        <Routes>
          <Route element={<AppShell />}>
            <Route index element={<DashboardPage />} />
            <Route path="sources" element={<SourcesPage />} />
            <Route path="vacancies" element={<VacanciesPage />} />
            {isPersonalEdition ? (
              <Route path="applications" element={<ApplicationsPage />} />
            ) : null}
            <Route path="profile" element={<ProfilePage />} />
            <Route path="settings" element={<SettingsPage />} />
            {hasDonationDetails ? <Route path="support" element={<SupportPage />} /> : null}
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </HashRouter>
    </ThemeProvider>
  );
}
