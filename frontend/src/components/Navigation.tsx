import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ChevronDown } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { useAuth } from '../context/AuthContext';
import { useAppearance } from '../context/AppearanceContext';
import { cyclopediaSections } from '../config/cyclopediaSections';
import LanguageSwitcher from './LanguageSwitcher';
import NotificationIndicator from './NotificationIndicator';
import ThemeSwitcher from './ThemeSwitcher';
import AccountMenu from './account/AccountMenu';
import CharacterSwitcher from './account/CharacterSwitcher';
import MoreMenu from './MoreMenu';
import { Container } from './ui';
import KnowledgeCategoryIcon, { categoryForTab } from './knowledge/KnowledgeCategoryIcon';
import BrandNavigationIcon, { type BrandNavigationIconKey } from './icons/BrandNavigationIcon';
import GlobalCyclopediaSearch from './search/GlobalCyclopediaSearch';
import {
  DEFAULT_SITE_PRESENTATION,
  sitePresentationApi,
  type SitePresentationSettings,
} from '../services/sitePresentation';

interface NavigationItem {
  path: string;
  label: string;
  shortLabel?: string;
  icon: BrandNavigationIconKey;
  iconOnly?: boolean;
}

export default function Navigation() {
  const location = useLocation();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { isAuthenticated } = useAuth();
  const { layout } = useAppearance();
  const compactLayout = layout === 'compact';
  const [cyclopediaMenuOpen, setCyclopediaMenuOpen] = useState(false);
  const [presentation, setPresentation] = useState<SitePresentationSettings>(DEFAULT_SITE_PRESENTATION);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const isActive = (path: string) => {
    if (path === '/') return location.pathname === '/';
    if (path === '/cyclopedia') return location.pathname === '/cyclopedia' || location.pathname === '/npcs' || /^\/(creatures|items|quests|hunt-zones|npcs|locations)\//.test(location.pathname);
    if (path === '/profile' || path === '/login') return ['/profile', '/login', '/register', '/reset-password'].includes(location.pathname);
    return location.pathname === path || location.pathname.startsWith(`${path}/`);
  };

  const primaryItems: NavigationItem[] = [
    { path: '/', label: t('nav.home'), icon: 'home' },
    { path: '/cyclopedia', label: t('nav.search'), icon: 'cyclopedia' },
    { path: '/map', label: t('nav.map'), shortLabel: t('nav.map'), icon: 'map' },
    { path: '/planner', label: t('nav.hunts'), shortLabel: t('nav.hunts'), icon: 'planner' },
    { path: isAuthenticated ? '/profile' : '/login', label: t('nav.character'), shortLabel: t('nav.me'), icon: 'character' },
  ];

  useEffect(() => {
    let active = true;
    void sitePresentationApi.getPublic().then((next) => {
      if (active) setPresentation(next);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!cyclopediaMenuOpen) return undefined;
    const closeOutside = (event: MouseEvent | TouchEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setCyclopediaMenuOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setCyclopediaMenuOpen(false);
    };
    document.addEventListener('mousedown', closeOutside);
    document.addEventListener('touchstart', closeOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('mousedown', closeOutside);
      document.removeEventListener('touchstart', closeOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [cyclopediaMenuOpen]);

  return (
    <>
      <header className="app-primary-nav fixed inset-x-0 top-0 z-navbar">
        <Container className="app-nav-container pt-2 sm:pt-3">
          <div className="app-nav-shell app-nav-grid rounded-xl px-2 py-1.5 shadow-lg backdrop-blur-md sm:px-3">
            <Link to="/" className="app-nav-brand flex min-h-11 min-w-0 items-center gap-2 rounded-lg px-1.5" aria-label={t('shell.homeLabel')}>
              <img src="/assets/logo/tibiahub.png" alt="" className="size-8 shrink-0 rounded-lg sm:size-9" />
              <span className="hidden font-serif text-sm font-bold text-content-primary sm:inline"><span className="text-primary">Tibia</span>Hub</span>
            </Link>

            <div className="app-nav-center hidden min-w-0 items-center gap-3 lg:flex" data-alignment={presentation.navbar_alignment} data-layout={layout}>
              <nav className="app-nav-links flex min-w-0 items-center gap-1" aria-label={t('shell.primaryNavigation')} data-alignment={presentation.navbar_alignment}>
                {primaryItems.map(item => {
                  if (item.path === '/cyclopedia') {
                    return <div ref={menuRef} key={item.path} className="relative flex">
                      <Link to={item.path} className="app-nav-link flex min-h-11 items-center gap-2 rounded-l-lg px-3" data-active={isActive(item.path)}>
                        {presentation.navbar_show_icons ? <BrandNavigationIcon icon={item.icon} className="size-4" /> : null}
                        <span>{item.label}</span>
                      </Link>
                      <button type="button" className="app-nav-link min-h-11 rounded-r-lg px-2" aria-label={t('a11y.openCyclopediaMenu')} aria-expanded={cyclopediaMenuOpen} onClick={() => setCyclopediaMenuOpen(value => !value)}><ChevronDown className={`size-4 transition-transform ${cyclopediaMenuOpen ? 'rotate-180' : ''}`} /></button>
                      {cyclopediaMenuOpen ? <div className="ds-dropdown absolute left-0 top-full mt-2 w-56">
                        {cyclopediaSections.map(entry => <button key={entry.key} type="button" onClick={() => { setCyclopediaMenuOpen(false); navigate(`/cyclopedia?tab=${entry.key}`); }} className="flex min-h-11 w-full items-center gap-2 rounded-sm px-3 text-left text-sm text-content-secondary hover:bg-surface-hover hover:text-content-primary"><KnowledgeCategoryIcon category={categoryForTab(entry.key)} label={t(entry.i18nLabel)} className="size-8" mediaClassName="size-7" /><span>{t(entry.i18nLabel)}</span></button>)}
                      </div> : null}
                    </div>;
                  }
                  return <Link key={item.path} to={item.path} title={item.iconOnly ? item.label : undefined} aria-label={item.iconOnly ? item.label : undefined} className="app-nav-link flex min-h-11 items-center gap-2 rounded-lg px-3" data-active={isActive(item.path)}>
                    {presentation.navbar_show_icons ? <BrandNavigationIcon icon={item.icon} className="size-4" /> : null}
                    {item.iconOnly ? <span className="sr-only">{item.label}</span> : <span><span className="xl:hidden">{item.shortLabel || item.label}</span><span className="hidden xl:inline">{item.label}</span></span>}
                  </Link>;
                })}
              </nav>

              {presentation.navbar_show_global_search && !compactLayout ? (
                <>
                  <div className="2xl:hidden"><GlobalCyclopediaSearch compact /></div>
                  <GlobalCyclopediaSearch className="app-navbar-global-search hidden w-[min(22rem,28vw)] shrink-0 2xl:block" />
                </>
              ) : null}
              <div className="hidden xl:block"><MoreMenu /></div>
              <div className="xl:hidden"><MoreMenu compact /></div>
            </div>

            <div className="app-nav-utilities flex shrink-0 items-center gap-0.5">
              {presentation.navbar_show_global_search ? (compactLayout
                ? <GlobalCyclopediaSearch compact />
                : <div className="lg:hidden"><GlobalCyclopediaSearch compact /></div>) : null}
              <div className="lg:hidden"><MoreMenu compact /></div>
              <CharacterSwitcher />
              {isAuthenticated ? <NotificationIndicator /> : null}
              <LanguageSwitcher />
              {isAuthenticated ? <AccountMenu /> : <>
                <ThemeSwitcher />
                <Link to="/login" className="app-button-primary app-button-sm ml-1 hidden lg:inline-flex">{t('auth.login')}</Link>
              </>}
            </div>
          </div>
        </Container>
      </header>

      <nav className="app-primary-nav app-mobile-nav fixed inset-x-0 bottom-0 z-navbar border-t border-line bg-surface-overlay px-1 pt-1 backdrop-blur-md lg:hidden" aria-label={t('shell.mobileNavigation')}>
        <div className="app-mobile-nav-grid mx-auto max-w-xl" style={{ '--mobile-nav-count': 5 } as React.CSSProperties}>
          {primaryItems.map(item => (
            <Link key={item.path} to={item.path} className="app-mobile-nav-link" data-active={isActive(item.path)} aria-label={item.shortLabel || item.label} aria-current={isActive(item.path) ? 'page' : undefined}>
              {presentation.navbar_show_icons ? <BrandNavigationIcon icon={item.icon} className="size-5" /> : null}
              <span className="max-w-full truncate px-1">{item.shortLabel || item.label}</span>
            </Link>
          ))}
        </div>
      </nav>
    </>
  );
}
