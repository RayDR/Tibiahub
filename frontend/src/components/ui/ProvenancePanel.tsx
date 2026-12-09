import React, { useState } from 'react';
import { ChevronDown, Database, Eye, Radio, ShieldCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from './cn';
import { formatProvenanceDate, safeProvenanceHref, type ProvenanceDateValue, type ProvenanceValue } from './provenanceModel';

export interface ProvenanceMetadata {
  origin?: ProvenanceValue;
  verification?: ProvenanceValue;
  publication?: ProvenanceValue;
  freshness?: ProvenanceValue;
  observedAt?: ProvenanceDateValue;
  confidence?: string | number | null;
}

interface ProvenancePanelProps extends Omit<React.HTMLAttributes<HTMLElement>, 'title'> {
  metadata?: ProvenanceMetadata;
  entityMetadata?: ProvenanceMetadata;
  variant?: 'card' | 'row' | 'preview' | 'detail' | 'field';
  hasException?: boolean;
  title?: React.ReactNode;
  defaultOpen?: boolean;
}

export function ProvenancePanel({
  metadata = {},
  entityMetadata,
  variant = 'detail',
  hasException = false,
  title,
  defaultOpen = false,
  className,
  ...props
}: ProvenancePanelProps) {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(defaultOpen);
  const locale = i18n.resolvedLanguage || i18n.language;
  const observedAt = metadata.observedAt == null ? null : formatProvenanceDate(metadata.observedAt, locale);
  const rows = [
    { key: 'origin', icon: <Database className="size-4" aria-hidden="true" />, label: t('foundation.provenance.origin'), value: metadata.origin },
    { key: 'verification', icon: <ShieldCheck className="size-4" aria-hidden="true" />, label: t('foundation.provenance.verification'), value: metadata.verification },
    { key: 'publication', icon: <Eye className="size-4" aria-hidden="true" />, label: t('foundation.provenance.publication'), value: metadata.publication },
    { key: 'freshness', icon: <Radio className="size-4" aria-hidden="true" />, label: t('foundation.provenance.freshness'), value: observedAt ?? metadata.freshness },
  ];
  const originSummary = compactValue(metadata.origin, t('foundation.provenance.notRecorded'));
  const freshnessSummary = compactValue(observedAt ?? metadata.freshness, t('foundation.provenance.notRecorded'));
  const fieldKeys = ['origin', 'verification', 'publication', 'freshness', 'observedAt', 'confidence'] as const;
  const hasFieldDifference = !entityMetadata || fieldKeys.some((key) => (
    metadata[key] !== undefined && !sameValue(metadata[key], entityMetadata[key])
  ));
  const isDenseVariant = variant === 'card' || variant === 'row';

  if (variant === 'field' && !hasFieldDifference) return null;
  if (isDenseVariant && !hasException) return null;

  const renderValue = (value: ProvenanceValue) => {
    if (typeof value !== 'object' || value === null) {
      return typeof value === 'string' && !value.trim() ? t('foundation.provenance.notRecorded') : value ?? t('foundation.provenance.notRecorded');
    }
    if (!value.label.trim()) return t('foundation.provenance.notRecorded');
    const safeHref = safeProvenanceHref(value.href);
    if (!safeHref) return value.label;
    return (
      <a
        href={safeHref.href}
        target={safeHref.external ? '_blank' : undefined}
        rel={safeHref.external ? 'noopener noreferrer' : undefined}
        className="text-primary underline-offset-2 hover:underline"
      >
        {value.label}
      </a>
    );
  };

  const detailRows = (
    <div className="grid gap-3 border-t border-line px-4 py-4 sm:grid-cols-2">
      {rows.map((row) => (
        <div key={row.key} className="min-w-0 rounded-lg bg-surface-base/50 p-3">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-content-secondary">
            {row.icon}<span>{row.label}</span>
          </div>
          <div className="mt-2 break-words text-sm text-content-primary">{renderValue(row.value)}</div>
        </div>
      ))}
      {metadata.confidence !== undefined && metadata.confidence !== null && metadata.confidence !== '' ? (
        <div className="sm:col-span-2 text-xs text-content-muted">
          {t('foundation.provenance.confidence')}: {metadata.confidence}
        </div>
      ) : null}
    </div>
  );
  const summaryText = variant === 'preview'
    ? `${originSummary} · ${freshnessSummary}`
    : variant === 'field'
      ? t('foundation.provenance.fieldSpecific')
      : `${t('foundation.provenance.summary')}: ${originSummary} · ${freshnessSummary}`;

  if (isDenseVariant) {
    return (
      <details
        open={open}
        onToggle={(event) => setOpen(event.currentTarget.open)}
        className={cn('relative inline-flex max-w-full align-middle', className)}
        data-provenance-variant={variant}
        {...props}
      >
        <summary
          className={cn(
            'grid cursor-pointer place-items-center rounded-full text-content-muted hover:bg-surface-hover hover:text-content-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
            variant === 'row' ? 'size-6' : 'size-7',
          )}
          aria-label={t('foundation.provenance.exception')}
          title={t('foundation.provenance.exception')}
        >
          <ShieldCheck className="size-4" aria-hidden="true" />
        </summary>
        <div className="ds-dropdown absolute z-dropdown mt-8 w-[min(24rem,calc(100vw-2rem))] p-2 shadow-xl">
          {detailRows}
        </div>
      </details>
    );
  }

  return (
    <section className={cn('min-w-0 rounded-xl border border-line bg-surface-raised', className)} data-provenance-variant={variant} {...props}>
      <button
        type="button"
        className="flex min-h-11 w-full min-w-0 items-center justify-between gap-3 px-4 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <span className={cn('min-w-0 truncate text-sm font-medium text-content-secondary', variant === 'detail' && 'text-content-primary')}>{title ?? summaryText}</span>
        <ChevronDown className={cn('size-4 shrink-0 text-content-secondary transition-transform', open && 'rotate-180')} aria-hidden="true" />
      </button>
      {open ? detailRows : null}
    </section>
  );
}

function compactValue(value: ProvenanceValue | string | null, fallback: string): string {
  if (value == null || value === '') return fallback;
  if (typeof value === 'object') return value.label || fallback;
  return String(value);
}

function sameValue(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (typeof left !== 'object' || left === null || typeof right !== 'object' || right === null) return false;
  return 'label' in left && 'href' in left && 'label' in right && 'href' in right
    ? left.label === right.label && left.href === right.href
    : false;
}
