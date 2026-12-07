import { ReactNode, useCallback, useLayoutEffect, useState } from 'react';
import { ChevronRight, Home } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

import { TIBIAHUB_WORLD_BACKGROUND } from '../../assets/brand/brandBackground';
import Navigation from '../Navigation';
import { Container } from '../ui';
import CyclopediaCreatureWorkspace from '../cyclopedia/CyclopediaCreatureWorkspace';
import SiteFooter from './SiteFooter';
import { EntityBreadcrumbProvider, type EntityBreadcrumbState } from './EntityBreadcrumbContext';

function currentContext(pathname: string, t: (key: string) => string): { parent?: { label: string; to: string }; label: string; entity?: boolean } | null {
  if (pathname === '/') return null;
  if (pathname.startsWith('/admin')) return { parent: pathname === '/admin' ? undefined : { label: t('nav.admin'), to: '/admin' }, label: pathname === '/admin' ? t('nav.admin') : t('shell.context.admin') };
  if (pathname.startsWith('/guild')) return { parent: pathname === '/guild' ? undefined : { label: t('nav.guild'), to: '/guild' }, label: pathname === '/guild' ? t('nav.guild') : t('shell.context.guild') };
  if (pathname === '/cyclopedia') return { label: t('nav.search') };
  if (pathname.startsWith('/creatures/')) return { parent: { label: t('nav.search'), to: '/cyclopedia?tab=creatures' }, label: t('shell.context.creature') };
  if (pathname.startsWith('/items/')) return { parent: { label: t('nav.search'), to: '/cyclopedia?tab=loot' }, label: t('shell.context.item'), entity: true };
  if (pathname.startsWith('/hunt-zones/')) return { parent: { label: t('nav.search'), to: '/cyclopedia?tab=zones' }, label: t('shell.context.huntZone'), entity: true };
  if (pathname.startsWith('/quests/')) return { parent: { label: t('nav.search'), to: '/cyclopedia?tab=quests' }, label: t('shell.context.quest'), entity: true };
  if (pathname === '/npcs') return { parent: { label: t('nav.search'), to: '/cyclopedia?tab=npcs' }, label: t('nav.npcs') };
  if (pathname.startsWith('/npcs/')) return { parent: { label: t('nav.npcs'), to: '/cyclopedia?tab=npcs' }, label: t('shell.context.npc'), entity: true };
  if (pathname.startsWith('/locations/')) return { parent: { label: t('nav.search'), to: '/cyclopedia' }, label: t('shell.context.location'), entity: true };
  if (pathname === '/planner') return { label: t('nav.planner') };
  if (pathname === '/map') return { label: t('nav.map') };
  if (pathname === '/profile') return { label: t('shell.profile') };
  if (pathname.startsWith('/login') || pathname.startsWith('/register') || pathname.startsWith('/reset-password')) return { label: t('shell.context.account') };
  return null;
}

export default function AppShell({ children, dataVersion }: { children: ReactNode; dataVersion?: string }) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const context = currentContext(pathname, t);
  const isMapWorkspace = pathname === '/map';
  const isCyclopediaWorkspace = pathname === '/cyclopedia';
  const showWorldAmbience = !pathname.startsWith('/admin');
  const [entityBreadcrumb, setEntityBreadcrumb] = useState<{ pathname: string; label: string | null; state: EntityBreadcrumbState }>({ pathname, label: null, state: 'loading' });
  const updateEntityBreadcrumb = useCallback((label: string | null, state: EntityBreadcrumbState) => {
    setEntityBreadcrumb({ pathname, label, state });
  }, [pathname]);

  useLayoutEffect(() => {
    setEntityBreadcrumb({ pathname, label: null, state: 'loading' });
  }, [pathname]);

  return (
    <EntityBreadcrumbProvider setBreadcrumb={updateEntityBreadcrumb}>
      <div className="app-shell relative flex min-h-screen flex-col text-content-primary" data-workspace={isCyclopediaWorkspace ? 'cyclopedia' : undefined}>
        {showWorldAmbience ? <>
          <div
            aria-hidden="true"
            className="app-world-background pointer-events-none fixed inset-0 bg-cover bg-center bg-no-repeat opacity-30"
            style={{ backgroundImage: `url(${TIBIAHUB_WORLD_BACKGROUND})` }}
          />
          <div aria-hidden="true" className="app-world-scrim pointer-events-none fixed inset-0 bg-surface-base/80" />
        </> : null}
        <Navigation />
        <div className={`app-shell-main relative flex min-h-0 flex-1 flex-col ${isMapWorkspace ? 'app-shell-main-map' : ''}`}>
          {context && !isMapWorkspace && !isCyclopediaWorkspace ? <Container><nav className="app-context-bar gap-1 text-xs text-content-muted" aria-label={t('shell.breadcrumbs')}>
            <Link to="/" className="inline-flex min-h-9 items-center gap-1 rounded px-1 hover:text-content-primary"><Home className="size-3.5" /><span className="sr-only">{t('nav.home')}</span></Link>
            <ChevronRight className="size-3.5" aria-hidden="true" />
            {context.parent ? <><Link to={context.parent.to} className="rounded px-1 hover:text-content-primary">{context.parent.label}</Link><ChevronRight className="size-3.5" aria-hidden="true" /></> : null}
            <span className="truncate text-content-secondary" aria-current="page">{context.entity
              ? entityBreadcrumb.pathname === pathname && entityBreadcrumb.state === 'ready' && entityBreadcrumb.label
                ? entityBreadcrumb.label
                : entityBreadcrumb.pathname === pathname && entityBreadcrumb.state === 'unavailable'
                  ? t('shell.entityUnavailable')
                  : t('shell.entityLoading')
              : context.label}</span>
          </nav></Container> : null}
          {isCyclopediaWorkspace ? (
            <CyclopediaCreatureWorkspace>{children}</CyclopediaCreatureWorkspace>
          ) : (
            <main className="relative min-h-0 flex-1">
              {isMapWorkspace ? children : <Container>{children}</Container>}
            </main>
          )}
          {!isMapWorkspace ? <SiteFooter dataVersion={dataVersion} /> : null}
        </div>
      </div>
    </EntityBreadcrumbProvider>
  );
}