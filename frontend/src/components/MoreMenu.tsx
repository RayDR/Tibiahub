import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { BookOpen, ChevronDown, Ellipsis, ExternalLink, MessageSquarePlus, UsersRound } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

import { useAuth } from '../context/AuthContext';
import { buildIssueUrl } from './feedback/GitHubFeedbackLink';

interface MoreMenuProps {
  compact?: boolean;
}

export default function MoreMenu({ compact = false }: MoreMenuProps) {
  const { t } = useTranslation();
  const { isAuthenticated, user } = useAuth();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return undefined;
    const closeOutside = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const closeOnEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      requestAnimationFrame(() => triggerRef.current?.focus());
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [open]);

  useEffect(() => {
    if (open) requestAnimationFrame(() => rootRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus());
  }, [open]);

  const items = [
    { to: '/#assistant', label: t('shell.assistant'), icon: BookOpen },
    { to: '/guild', label: t('shell.community'), icon: UsersRound },
  ];
  const menuKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const entries = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]'));
    const activeIndex = entries.indexOf(document.activeElement as HTMLElement);
    if (!entries.length) return;
    let next = activeIndex;
    if (event.key === 'ArrowDown') next = (activeIndex + 1) % entries.length;
    else if (event.key === 'ArrowUp') next = (activeIndex - 1 + entries.length) % entries.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = entries.length - 1;
    else return;
    event.preventDefault();
    entries[next]?.focus();
  };
  const improvementUrl = buildIssueUrl({ template: 'feature-request.yml', title: '[Suggestion] ' });

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        className={`app-nav-link flex min-h-11 items-center gap-2 rounded-lg px-3 ${compact ? 'min-w-11 justify-center px-2' : ''}`}
        aria-label={t('nav.more')}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        {compact ? <Ellipsis className="size-5" aria-hidden="true" /> : <>{t('nav.more')}<ChevronDown className={`size-4 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" /></>}
      </button>
      {open ? (
        <div
          role="menu"
          aria-label={t('shell.moreNavigation')}
          onKeyDown={menuKey}
          className="ds-dropdown absolute right-0 top-full z-dropdown mt-2 w-[min(19rem,calc(100vw-1rem))] p-2 shadow-xl"
        >
          {items.map(({ to, label, icon: Icon }) => (
            <Link key={to} role="menuitem" to={to} onClick={() => setOpen(false)} className="flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm text-content-primary hover:bg-surface-hover">
              <Icon className="size-4 text-primary" aria-hidden="true" />{label}
            </Link>
          ))}
          {isAuthenticated ? (
            <Link role="menuitem" to="/guild/hunts" onClick={() => setOpen(false)} className="flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm text-content-primary hover:bg-surface-hover">
              <UsersRound className="size-4 text-primary" aria-hidden="true" />{t('nav.guild')} · {t('nav.hunts')}
            </Link>
          ) : null}
          {user?.is_superuser ? (
            <Link role="menuitem" to="/admin" onClick={() => setOpen(false)} className="flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm text-content-primary hover:bg-surface-hover">
              <BookOpen className="size-4 text-primary" aria-hidden="true" />{t('nav.admin')}
            </Link>
          ) : null}
          <a role="menuitem" href={improvementUrl} target="_blank" rel="noreferrer" onClick={() => setOpen(false)} className="flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm text-content-primary hover:bg-surface-hover">
            <MessageSquarePlus className="size-4 text-primary" aria-hidden="true" />{t('shell.contribute')}<ExternalLink className="ml-auto size-3.5 text-content-muted" aria-hidden="true" />
          </a>
        </div>
      ) : null}
    </div>
  );
}
