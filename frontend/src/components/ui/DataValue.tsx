import React from 'react';
import { AlertCircle, CircleHelp, LoaderCircle, MinusCircle, Scale, ShieldCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from './cn';
import { formatNumber, normalizeLocale } from '../../i18n';
import {
  assertDataValueEvidence,
  adaptDataValueState,
  type DataValuePresentationState,
} from './dataValueModel';

export type { DataValueState, DataValuePresentationState, DataValueAdapterEvidence, NeutralDataValueState } from './dataValueModel';
export { adaptDataValueState, assertDataValueEvidence };

export interface DataValueProps<T = React.ReactNode> {
  value?: T | null;
  state?: DataValuePresentationState;
  format?: (value: T) => React.ReactNode;
  evidence?: readonly string[];
  reason?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
  label?: React.ReactNode;
  loadingLabel?: React.ReactNode;
  errorLabel?: React.ReactNode;
  conflictingValues?: readonly unknown[];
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
  conflictingValues,
}: DataValueProps<T>) {
  const { t, i18n } = useTranslation();
  assertDataValueEvidence(state, evidence, conflictingValues);
  const resolved = state === 'verified-none'
    ? adaptDataValueState(value, { verifiedNone: true })
    : state === 'missing-at-source'
      ? adaptDataValueState(value, { missingAtSource: true })
      : state === 'conflicting'
        ? adaptDataValueState(value, { conflictingValues })
        : state ?? adaptDataValueState(value, { conflictingValues });
  const locale = normalizeLocale(i18n.resolvedLanguage || i18n.language);

  if (resolved === 'known' || resolved === 'zero') {
    const knownValue = resolved === 'known'
      ? format
        ? format(value as T)
        : typeof value === 'boolean'
          ? t(value ? 'foundation.dataValue.booleanTrue' : 'foundation.dataValue.booleanFalse')
          : typeof value === 'number'
            ? formatNumber(value, locale)
            : value as React.ReactNode
      : format
        ? format(value as T)
        : typeof value === 'number'
          ? formatNumber(value, locale)
          : String(value);
    return (
      <span className={cn('inline-flex min-w-0 items-baseline gap-1.5', className)} data-data-state={resolved}>
        {label ? <span className="text-content-secondary">{label}</span> : null}
        <span className="font-medium tabular-nums text-content-primary">{knownValue}</span>
      </span>
    );
  }

  const stateContent: Record<Exclude<DataValuePresentationState, 'known' | 'zero'>, { icon: React.ReactNode; text: React.ReactNode; tone: string }> = {
    unavailable: { icon: <CircleHelp className="size-4" aria-hidden="true" />, text: t('foundation.dataValue.notAvailable'), tone: 'muted' },
    'verified-none': { icon: <ShieldCheck className="size-4" aria-hidden="true" />, text: t('foundation.dataValue.verifiedNone'), tone: 'muted' },
    'missing-at-source': { icon: <CircleHelp className="size-4" aria-hidden="true" />, text: t('foundation.dataValue.notAvailable'), tone: 'muted' },
    'not-yet-recovered': { icon: <LoaderCircle className="size-4" aria-hidden="true" />, text: t('foundation.dataValue.notYetRecovered'), tone: 'info' },
    conflicting: { icon: <Scale className="size-4" aria-hidden="true" />, text: t('foundation.dataValue.conflicting'), tone: 'warning' },
    'not-applicable': { icon: <MinusCircle className="size-4" aria-hidden="true" />, text: t('foundation.dataValue.notApplicable'), tone: 'muted' },
    loading: { icon: <span className="ds-skeleton size-4 rounded-full" aria-hidden="true" />, text: loadingLabel ?? t('foundation.dataValue.loading'), tone: 'muted' },
    error: { icon: <AlertCircle className="size-4" aria-hidden="true" />, text: errorLabel ?? t('foundation.dataValue.error'), tone: 'danger' },
  };
  const current = stateContent[resolved];
  const conflicting = conflictingValues ?? evidence ?? [];
  const toneClass = current.tone === 'danger'
    ? 'text-danger'
    : current.tone === 'warning'
      ? 'text-warning'
      : current.tone === 'info'
        ? 'text-info'
        : 'text-content-muted';

  return (
    <span className={cn('inline-flex max-w-full flex-wrap items-center gap-1.5 rounded-md text-sm', toneClass, className)} data-data-state={resolved}>
      <span className="inline-flex items-center gap-1.5">
        {current.icon}
        {label ? <span>{label}:</span> : null}
        <span>{current.text}</span>
      </span>
      {reason ? <span className="text-xs text-content-muted">{reason}</span> : resolved === 'unavailable' ? <span className="text-xs text-content-muted">{t('foundation.dataValue.missingReason')}</span> : null}
      {resolved === 'conflicting' && conflicting.length ? (
        <details className="basis-full text-xs text-content-secondary" onClick={(event) => event.stopPropagation()}>
          <summary className="cursor-pointer text-primary">{t('foundation.dataValue.viewEvidence')}</summary>
          <ul className="mt-1 list-disc pl-5">{conflicting.map((item, index) => <li key={`${String(item)}-${index}`}>{String(item)}</li>)}</ul>
        </details>
      ) : null}
      {resolved === 'error' || resolved === 'missing-at-source' ? action : null}
    </span>
  );
}
