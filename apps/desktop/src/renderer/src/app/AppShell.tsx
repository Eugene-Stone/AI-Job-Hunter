import type { ReactElement } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { NavIcon, type NavIconName } from '@/components/NavIcon';
import { useTheme, type ThemeMode } from '@/app/theme';
import { t } from '@/i18n';

interface NavItem {
  to: string;
  label: string;
  icon: NavIconName;
  end?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { to: '/', label: t('nav.dashboard'), icon: 'dashboard', end: true },
  { to: '/sources', label: t('nav.sources'), icon: 'sources' },
  { to: '/vacancies', label: t('nav.vacancies'), icon: 'vacancies' },
  { to: '/review', label: t('nav.review'), icon: 'review' },
  { to: '/applications', label: t('nav.applications'), icon: 'applications' },
  { to: '/profile', label: t('nav.profile'), icon: 'profile' },
  { to: '/settings', label: t('nav.settings'), icon: 'settings' },
];

const THEME_CYCLE: ThemeMode[] = ['system', 'light', 'dark'];

const THEME_LABELS: Record<ThemeMode, string> = {
  system: t('theme.system'),
  light: t('theme.light'),
  dark: t('theme.dark'),
};

export function AppShell(): ReactElement {
  const { mode, setMode } = useTheme();

  const cycleTheme = (): void => {
    const index = THEME_CYCLE.indexOf(mode);
    setMode(THEME_CYCLE[(index + 1) % THEME_CYCLE.length] ?? 'system');
  };

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand__mark" aria-hidden="true">
            AJ
          </span>
          <span className="brand__text">
            <span className="brand__name">{t('app.name')}</span>
            <span className="brand__tagline">{t('app.tagline')}</span>
          </span>
        </div>

        <nav className="nav" aria-label={t('app.name')}>
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end === true}
              className={({ isActive }) => (isActive ? 'nav-link nav-link--active' : 'nav-link')}
            >
              <NavIcon name={item.icon} />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="sidebar__footer">
          <button
            type="button"
            className="theme-toggle"
            onClick={cycleTheme}
            title={`${t('theme.label')}: ${THEME_LABELS[mode]}`}
          >
            <span className="theme-toggle__dot" aria-hidden="true" />
            <span>
              {t('theme.label')}: {THEME_LABELS[mode]}
            </span>
          </button>
        </div>
      </aside>

      <main className="workspace">
        <header className="topbar">
          <span className="status-pill" title={t('shell.autoApplyOffHint')}>
            <span className="status-pill__dot" aria-hidden="true" />
            {t('shell.autoApplyOff')}
          </span>
        </header>

        <div className="workspace__content">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
