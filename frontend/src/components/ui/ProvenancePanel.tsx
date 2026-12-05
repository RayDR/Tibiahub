import React, { useState } from 'react';
import { ChevronDown, Database, Eye, Radio, ShieldCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from './cn';

export interface ProvenanceMetadata {
  origin?: React.ReactNode;
  verification?: React.ReactNode;
  publication?: React.ReactNode;
  freshness?: React.ReactNode;
  confidence?: React.ReactNode;
}

interface ProvenancePanelProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'title'> {
  metadata?: ProvenanceMetadata;
  title?: React.ReactNode;
  defaultOpen?: boolean;
}

export function ProvenancePanel({
  metadata = {},
  title,
  defaultOpen = false,
  className,
  ...props
}: ProvenancePanelProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(defaultOpen);
  const rows = [
    { key: 'origin', icon: <Database className="size-4" aria-hidden="true" />, label: t('provenance.origin'), value: metadata.origin },
    { key: 'verification', icon: <ShieldCheck className="size-4" aria-hidden="true" />, label: t('provenance.verification'), value: metadata.verification },
    { key: 'publication', icon: <Eye className="size-4" aria-hidden="true" />, label: t('provenance.publication'), value: metadata.publication },
    { key: 'freshness', icon: <Radio className="size-4" aria-hidden="true" />, label: t('provenance.freshness'), value: metadata.freshness },
  ];

  return (
    <section className={cn('rounded-xl border border-line bg-surface-raised', className)} {...props}>
      <button
        type="button"
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="font-semibold text-content-primary">{title ?? t('provenance.summary')}</span>
        <ChevronDown className={cn('size-4 shrink-0 text-content-secondary transition-transform', open && 'rotate-180')} aria-hidden="true" />
      </button>
      {open ? (
        <div className="grid gap-3 border-t border-line px-4 py-4 sm:grid-cols-2">
          {rows.map((row) => (
            <div key={row.key} className="rounded-lg bg-surface-base/50 p-3">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-content-secondary">
                {row.icon}<span>{row.label}</span>
              </div>
              <div className="mt-2 text-sm text-content-primary">{row.value ?? t('provenance.notRecorded')}</div>
            </div>
          ))}
          {metadata.confidence ? (
            <div className="sm:col-span-2 text-xs text-content-muted">
              {t('provenance.confidence')}: {metadata.confidence}
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
