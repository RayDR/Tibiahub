import React, { useEffect, useId, useRef } from 'react';
import { AlertCircle, Ban, CircleHelp, Clock3, Database, MinusCircle, Scale, ShieldCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from './cn';
import { formatNumber, normalizeLocale } from '../../i18n';
import {
  adaptDataValueState,
  dataValueEvidenceError,
  distinctObservations,
  type DataValueObservation,
  type DataValuePresentationState,
} from './dataValueModel';

export type { DataValueState, DataValuePresentationState, DataValueAdapterEvidence, DataValueObservation, NeutralDataValueState } from './dataValueModel';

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
  observations?: readonly DataValueObservation[];
  variant?: 'default' | 'compact';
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
  observations,
  variant = 'default',
}: DataValueProps<T>) {
  const { t, i18n } = useTranslation();
  const detailId = useId();
  const validationError = dataValueEvidenceError(state, evidence, conflictingValues, observations);
  const reportedErrorRef = useRef<string | null>(null);
  useEffect(() => {
    if (validationError && reportedErrorRef.current !== validationError) {
      console.error('Invalid DataValue evidence; rendering a safe error state.', validationError);
      reportedErrorRef.current = validationError;
    }
    if (!validationError) reportedErrorRef.current = null;
  }, [validationError]);
  const resolved = validationError ? 'error' : state === 'verified-none'
    ? adaptDataValueState(value, { verifiedNone: true })
    : state === 'missing-at-source'
      ? adaptDataValueState(value, { missingAtSource: true })
      : state === 'conflicting'
        ? adaptDataValueState(value, { conflictingValues, observations })
        : state ?? adaptDataValueState(value, { conflictingValues, observations });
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
      <span className={cn('inline-flex min-w-0 items-baseline gap-1.5', className)} data-data-state={resolved} data-variant={variant}>
        {label ? <span className="text-content-secondary">{label}</span> : null}
        <span className="font-medium tabular-nums text-content-primary">{knownValue}</span>
      </span>
    );
  }

  const missingAtSourceIcon = (
    <span className="relative inline-grid size-4 shrink-0 place-items-center" aria-hidden="true">
      <Database className="size-3.5" />
      <Ban className="absolute -right-1 -top-1 size-2.5 bg-surface-base" />
    </span>
  );
  const safeEvidence = (Array.isArray(evidence) ? evidence : [])
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
  const stateContent: Record<Exclude<DataValuePresentationState, 'known' | 'zero'>, { icon: React.ReactNode; text: React.ReactNode; tone: string }> = {
    unavailable: { icon: <CircleHelp className="size-4" aria-hidden="true" />, text: t('foundation.dataValue.notAvailable'), tone: 'muted' },
    'verified-none': { icon: <ShieldCheck className="size-4" aria-hidden="true" />, text: t('foundation.dataValue.verifiedNone'), tone: 'muted' },
    'missing-at-source': { icon: missingAtSourceIcon, text: t('foundation.dataValue.missingAtSource'), tone: 'muted' },
    'not-yet-recovered': { icon: <Clock3 className="size-4" aria-hidden="true" />, text: t('foundation.dataValue.notYetRecovered'), tone: 'info' },
    conflicting: { icon: <Scale className="size-4" aria-hidden="true" />, text: t('foundation.dataValue.conflicting'), tone: 'warning' },
    'not-applicable': { icon: <MinusCircle className="size-4" aria-hidden="true" />, text: t('foundation.dataValue.notApplicable'), tone: 'muted' },
    loading: { icon: <span className="ds-skeleton h-4 w-16 rounded-sm" aria-hidden="true" />, text: loadingLabel ?? t('foundation.dataValue.loading'), tone: 'muted' },
    error: { icon: <AlertCircle className="size-4" aria-hidden="true" />, text: errorLabel ?? t('foundation.dataValue.error'), tone: 'danger' },
  };
  const current = stateContent[resolved];
  const rawObservations = (Array.isArray(observations) ? observations : undefined)
    ?? (Array.isArray(conflictingValues) ? conflictingValues : []).map((item, index) => ({
    value: item,
    source: safeEvidence[index] || t('foundation.dataValue.sourceUnknown'),
  }));
  const conflictRows = distinctObservations(rawObservations);
  const sourceEvidence = safeEvidence.join('; ');
  const tooltipDetail = resolved === 'missing-at-source'
    ? sourceEvidence
    : resolved === 'unavailable'
      ? typeof reason === 'string' ? reason : t('foundation.dataValue.missingReason')
      : resolved === 'verified-none'
        ? sourceEvidence
        : typeof reason === 'string' ? reason : undefined;
  const tooltip = [String(current.text), tooltipDetail].filter(Boolean).join(': ');
  const formatConflictValue = (item: unknown) => typeof item === 'number'
    ? formatNumber(item, locale)
    : typeof item === 'boolean'
      ? t(item ? 'foundation.dataValue.booleanTrue' : 'foundation.dataValue.booleanFalse')
      : String(item);
  const toneClass = current.tone === 'danger'
    ? 'text-danger'
    : current.tone === 'warning'
      ? 'text-warning'
      : current.tone === 'info'
        ? 'text-info'
        : 'text-content-muted';

  return (
    <span
      className={cn(
        variant === 'compact'
          ? 'inline-flex max-w-full flex-wrap items-center gap-1 text-xs'
          : 'inline-flex max-w-full flex-wrap items-center gap-1.5 rounded-md text-sm',
        toneClass,
        className,
      )}
      data-data-state={resolved}
      data-variant={variant}
      title={tooltip || undefined}
      aria-describedby={tooltipDetail ? detailId : undefined}
    >
      <span className="inline-flex items-center gap-1.5">
        {current.icon}
        {label ? <span>{label}:</span> : null}
        <span className="break-words">{current.text}</span>
      </span>
      {resolved === 'conflicting' && conflictRows.length ? (
        <>
          {variant !== 'compact' ? <span className="font-medium text-content-primary">{conflictRows.slice(0, 2).map((item) => formatConflictValue(item.value)).join(' / ')}</span> : null}
          <span className="text-xs text-content-muted">
            {t('foundation.dataValue.conflictCount', { count: conflictRows.length })}
          </span>
          <details className="basis-full text-xs text-content-secondary" onClick={(event) => event.stopPropagation()}>
            <summary className="cursor-pointer text-primary">{t('foundation.dataValue.viewEvidence')}</summary>
            <ul className="mt-1 list-disc pl-5">
              {conflictRows.map((item, index) => (
                <li key={`${String(item.value)}-${index}`}>
                  <strong>{formatConflictValue(item.value)}</strong> — {item.source || t('foundation.dataValue.sourceUnknown')}
                </li>
              ))}
            </ul>
          </details>
        </>
      ) : null}
      {variant !== 'compact' && reason && resolved !== 'unavailable' && resolved !== 'missing-at-source' ? (
        <span className="text-xs text-content-muted">{reason}</span>
      ) : null}
      {variant !== 'compact' && resolved === 'error' ? (
        <span className="text-xs text-content-muted">{validationError || reason}</span>
      ) : null}
      {variant !== 'compact' && (resolved === 'error' || resolved === 'missing-at-source') ? action : null}
      {tooltipDetail ? <span id={detailId} className="sr-only">{tooltipDetail}</span> : null}
    </span>
  );
}
