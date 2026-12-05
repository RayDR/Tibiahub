import React from 'react';
import { AlertCircle, Ban, CircleHelp, LoaderCircle, MinusCircle, Scale, ShieldCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from './cn';

export type DataValueState =
  | 'known'
  | 'zero'
  | 'verified-none'
  | 'missing-at-source'
  | 'not-yet-recovered'
  | 'conflicting'
  | 'not-applicable'
  | 'loading'
  | 'error';

export interface DataValueAdapterEvidence {
  verifiedNone?: boolean;
  missingAtSource?: boolean;
  notYetRecovered?: boolean;
  notApplicable?: boolean;
  conflicting?: readonly string[];
  error?: boolean;
  loading?: boolean;
}

export interface DataValueProps<T = React.ReactNode> {
  value?: T | null;
  state?: DataValueState;
  format?: (value: T) => React.ReactNode;
  evidence?: readonly string[];
  reason?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
  label?: React.ReactNode;
  loadingLabel?: React.ReactNode;
  errorLabel?: React.ReactNode;
}

export function adaptDataValueState(value: unknown, evidence: DataValueAdapterEvidence = {}): DataValueState {
  if (evidence.loading) return 'loading';
  if (evidence.error) return 'error';
  if (evidence.conflicting?.length) return 'conflicting';
  if (evidence.notApplicable) return 'not-applicable';
  if (evidence.notYetRecovered) return 'not-yet-recovered';
  if (evidence.verifiedNone) return 'verified-none';
  if (evidence.missingAtSource) return 'missing-at-source';
  if (value === null || value === undefined) return 'missing-at-source';
  if (typeof value === 'number' && value === 0) return 'zero';
  if (typeof value === 'boolean' && value === false) return 'known';
  return 'known';
}

export function DataValue<T = React.ReactNode>({
  value,
  state,
  format,
  evidence,
  reason,
  action,
  className,
  label,
  loadingLabel,
  errorLabel,
}: DataValueProps<T>) {
  const { t } = useTranslation();
  const resolved = state ?? adaptDataValueState(value);

  if (resolved === 'known' || resolved === 'zero') {
    const knownValue = resolved === 'known'
      ? format
        ? format(value as T)
        : typeof value === 'boolean'
          ? String(value)
          : typeof value === 'number'
            ? String(value)
            : value as React.ReactNode
      : format ? format(value as T) : String(value);
    return (
      <span className={cn('inline-flex min-w-0 items-baseline gap-1.5', className)} data-data-state={resolved}>
        {label ? <span className="text-content-secondary">{label}</span> : null}
        <span className="font-medium tabular-nums text-content-primary">{knownValue}</span>
      </span>
    );
  }

  const stateContent: Record<Exclude<DataValueState, 'known' | 'zero'>, { icon: React.ReactNode; text: React.ReactNode }> = {
    'verified-none': { icon: <ShieldCheck className="size-4" aria-hidden="true" />, text: t('dataValue.verifiedNone') },
    'missing-at-source': { icon: <CircleHelp className="size-4" aria-hidden="true" />, text: t('dataValue.notAvailable') },
    'not-yet-recovered': { icon: <LoaderCircle className="size-4" aria-hidden="true" />, text: t('dataValue.notYetRecovered') },
    conflicting: { icon: <Scale className="size-4" aria-hidden="true" />, text: t('dataValue.conflicting') },
    'not-applicable': { icon: <MinusCircle className="size-4" aria-hidden="true" />, text: t('dataValue.notApplicable') },
    loading: { icon: <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />, text: loadingLabel ?? t('dataValue.loading') },
    error: { icon: <AlertCircle className="size-4" aria-hidden="true" />, text: errorLabel ?? t('dataValue.error') },
  };
  const current = stateContent[resolved as Exclude<DataValueState, 'known' | 'zero'>];

  return (
    <div className={cn('inline-flex max-w-full flex-wrap items-center gap-2 rounded-md text-sm text-content-secondary', className)} data-data-state={resolved}>
      <span className="inline-flex items-center gap-1.5" role={resolved === 'error' ? 'alert' : 'status'}>
        {resolved === 'not-applicable' ? <Ban className="hidden" aria-hidden="true" /> : null}
        {current.icon}
        {label ? <span>{label}:</span> : null}
        <span>{current.text}</span>
      </span>
      {reason ? <span className="text-xs text-content-muted">{reason}</span> : null}
      {resolved === 'conflicting' && evidence?.length ? (
        <details className="basis-full text-xs text-content-secondary">
          <summary className="cursor-pointer text-primary">{t('dataValue.viewEvidence')}</summary>
          <ul className="mt-1 list-disc pl-5">{evidence.map((item, index) => <li key={`${item}-${index}`}>{item}</li>)}</ul>
        </details>
      ) : null}
      {resolved === 'error' || resolved === 'missing-at-source' ? action : null}
    </div>
  );
}
