import { useEffect, useState, type ReactElement } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { NavIcon, type NavIconName } from '@/components/NavIcon';
import { useTheme, type ThemeMode } from '@/app/theme';
import { t } from '@/i18n';
import { isPersonalEdition } from '@shared/edition';
import logoUrl from '@/assets/logo.png';
import { ToastHost } from '@/components/ToastHost';
import { GlobalScanIndicator } from '@/components/ScanProgress';
import type { ScanStatus } from '@shared/contracts';
import { hasDonationDetails } from '@/config/donation';

interface NavItem {
  to: string;
  label: string;
  icon: NavIconName;
  end?: boolean;
}

const THEME_CYCLE: ThemeMode[] = ['system', 'light', 'dark'];

export function AppShell(): ReactElement {
  const { mode, setMode } = useTheme();
  const location = useLocation();
  const [debugBrowser, setDebugBrowser] = useState(false);
  const showDebugBrowser = isPersonalEdition && debugBrowser;
  const [browserReady, setBrowserReady] = useState<boolean | null>(null);
  const [scanStatus, setScanStatus] = useState<ScanStatus | null>(null);
  const [scanStopping, setScanStopping] = useState(false);
  const navItems: NavItem[] = [
    { to: '/', label: t('nav.dashboard'), icon: 'dashboard', end: true },
    { to: '/sources', label: t('nav.sources'), icon: 'sources' },
    { to: '/vacancies', label: t('nav.vacancies'), icon: 'vacancies' },
    ...(isPersonalEdition
      ? [{ to: '/applications', label: t('nav.applications'), icon: 'applications' as const }]
      : []),
    { to: '/profile', label: t('nav.profile'), icon: 'profile' },
    { to: '/settings', label: t('nav.settings'), icon: 'settings' },
    ...(hasDonationDetails
      ? [{ to: '/support', label: t('nav.support'), icon: 'support' as const }]
      : []),
  ];
  const themeLabels: Record<ThemeMode, string> = {
    system: t('theme.system'),
    light: t('theme.light'),
    dark: t('theme.dark'),
  };

  useEffect(() => {
    let active = true;

    const load = async (): Promise<void> => {
      try {
        const result = await window.api.browser.getSettings();
        if (active && result.ok) setDebugBrowser(result.data.showBackgroundWindow);
      } catch {
        // Бейдж не должен ломать интерфейс при недоступном IPC.
      }
    };

    void load();
    const onChange = (): void => void load();
    window.addEventListener('avh:browser-settings-changed', onChange);
    return () => {
      active = false;
      window.removeEventListener('avh:browser-settings-changed', onChange);
    };
  }, []);

  useEffect(() => {
    let active = true;

    const loadBrowserStatus = async (): Promise<void> => {
      try {
        const result = await window.api.browser.getStatus();
        if (!active) return;
        if (!result.ok) {
          setBrowserReady(true);
          return;
        }
        setBrowserReady(result.data.installed && result.data.phase !== 'error');
      } catch {
        setBrowserReady(true);
      }
    };

    void loadBrowserStatus();
    const timer = setInterval(() => void loadBrowserStatus(), 5000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [location.pathname]);

  useEffect(() => {
    let active = true;

    const loadScanStatus = async (): Promise<void> => {
      try {
        const result = await window.api.scan.getStatus();
        if (active && result.ok) setScanStatus(result.data);
      } catch {
        // Глобальный индикатор не должен ломать интерфейс при недоступном IPC.
      }
    };

    void loadScanStatus();
    const timer = setInterval(() => void loadScanStatus(), 1200);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  const stopScan = async (): Promise<void> => {
    setScanStopping(true);
    try {
      const result = await window.api.scan.stop();
      if (result.ok) setScanStatus(result.data);
    } catch {
      // Остановка не должна ломать интерфейс при недоступном IPC;
      // следующий опрос статуса подхватит актуальное состояние.
    } finally {
      setScanStopping(false);
    }
  };

  const cycleTheme = (): void => {
    const index = THEME_CYCLE.indexOf(mode);
    setMode(THEME_CYCLE[(index + 1) % THEME_CYCLE.length] ?? 'system');
  };

  return (
    <div className="app-shell">
      <ToastHost />
      <aside className="sidebar">
        <div className="brand">
          <img className="brand__mark" src={logoUrl} alt="" aria-hidden="true" />
          <span className="brand__text">
            <span className="brand__title-row">
              <span className="brand__name">{t('app.name')}</span>
              {isPersonalEdition ? (
                <span className="brand__edition">{t('app.edition.personal')}</span>
              ) : null}
            </span>
            <span className="brand__tagline">{t('app.tagline')}</span>
          </span>
        </div>

        <nav className="nav" aria-label={t('app.name')}>
          {navItems.map((item) => (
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
            title={`${t('theme.label')}: ${themeLabels[mode]}`}
          >
            <span className="theme-toggle__dot" aria-hidden="true" />
            <span>
              {t('theme.label')}: {themeLabels[mode]}
            </span>
          </button>
        </div>
      </aside>

      <main className="workspace">
        <header className="topbar">
          <GlobalScanIndicator
            status={scanStatus}
            onStop={() => void stopScan()}
            stopping={scanStopping}
          />
          {showDebugBrowser ? (
            <span className="status-pill status-pill--debug" title={t('shell.debugBrowserHint')}>
              <span className="status-pill__dot" aria-hidden="true" />
              {t('shell.debugBrowser')}
            </span>
          ) : null}
        </header>

        {browserReady === false ? (
          <div className="onboarding-banner" role="status">
            <div className="onboarding-banner__body">
              <strong>{t('shell.browserMissingTitle')}</strong>
              <p className="muted-small">{t('shell.browserMissingText')}</p>
            </div>
            <Link className="button button--primary" to="/settings?focus=browser">
              {t('shell.browserMissingAction')}
            </Link>
          </div>
        ) : null}

        <div className="workspace__content" key={location.pathname}>
          <Outlet />
        </div>
      </main>
    </div>
  );
}
