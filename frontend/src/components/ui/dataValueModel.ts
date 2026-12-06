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

export type NeutralDataValueState = 'unavailable';
export type DataValuePresentationState = DataValueState | NeutralDataValueState;

export interface DataValueAdapterEvidence {
  verifiedNone?: boolean;
  missingAtSource?: boolean;
  notYetRecovered?: boolean;
  notApplicable?: boolean;
  conflicting?: readonly string[];
  conflictingValues?: readonly unknown[];
  error?: boolean;
  loading?: boolean;
}

export function assertDataValueEvidence(
  state: DataValuePresentationState | undefined,
  evidence?: readonly string[],
  conflictingValues?: readonly unknown[],
): void {
  const hasSourceEvidence = evidence?.some((item) => item.trim().length > 0) ?? false;
  if ((state === 'verified-none' || state === 'missing-at-source') && !hasSourceEvidence) {
    throw new Error(`DataValue state "${state}" requires source evidence.`);
  }
  if (state === 'conflicting' && (conflictingValues?.length ?? 0) < 2) {
    throw new Error('DataValue state "conflicting" requires at least two conflicting values.');
  }
}

export function adaptDataValueState(value: unknown, evidence: DataValueAdapterEvidence = {}): DataValuePresentationState {
  const explicitStates = [
    evidence.verifiedNone,
    evidence.missingAtSource,
    evidence.notYetRecovered,
    evidence.notApplicable,
  ].filter(Boolean).length;

  if (explicitStates > 1) return 'conflicting';
  if (evidence.loading && evidence.error) return 'conflicting';
  if ((evidence.conflicting?.length ?? 0) > 1 || (evidence.conflictingValues?.length ?? 0) > 1) return 'conflicting';
  const hasValue = value !== null && value !== undefined && !(Array.isArray(value) && value.length === 0);
  if (hasValue && (evidence.verifiedNone || evidence.missingAtSource)) return 'conflicting';
  if (evidence.loading) return 'loading';
  if (evidence.error) return 'error';
  if (evidence.notApplicable) return 'not-applicable';
  if (evidence.notYetRecovered) return 'not-yet-recovered';
  if (evidence.verifiedNone) return 'verified-none';
  if (evidence.missingAtSource) return 'missing-at-source';
  if (value === null || value === undefined) return 'unavailable';
  if (Array.isArray(value) && value.length === 0) return 'unavailable';
  if (typeof value === 'number' && value === 0) return 'zero';
  return 'known';
}
