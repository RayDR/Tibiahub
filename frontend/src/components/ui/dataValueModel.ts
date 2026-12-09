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
  observations?: readonly DataValueObservation[];
  error?: boolean;
  loading?: boolean;
}

export interface DataValueObservation {
  value: unknown;
  source: string;
}

const fallbackObjectIds = new WeakMap<object, number>();
let nextFallbackObjectId = 0;

export function normalizeObservationValue(value: unknown): string {
  if (typeof value === 'number' && Number.isFinite(value)) return `number:${value}`;
  if (typeof value === 'boolean') return `boolean:${value}`;
  if (typeof value === 'string') return `string:${value.trim().replace(/\s+/g, ' ').toLowerCase()}`;
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  if (typeof value === 'bigint') return `bigint:${value.toString()}`;
  if (typeof value === 'symbol') return `symbol:${value.description ?? ''}`;
  if (typeof value === 'function') return `function:${value.name}`;
  if (typeof value === 'object') {
    try {
      const serialized = JSON.stringify(value, (_key, item) => (
        typeof item === 'bigint' ? `${item.toString()}n` : item
      ));
      if (serialized !== undefined) return `object:${serialized}`;
    } catch {
      let id = fallbackObjectIds.get(value);
      if (id === undefined) {
        id = ++nextFallbackObjectId;
        fallbackObjectIds.set(value, id);
      }
      return `unserializable-object:${id}`;
    }
    return 'object:undefined';
  }
  return `other:${String(value)}`;
}

export function distinctObservations(observations: readonly DataValueObservation[]): DataValueObservation[] {
  const distinct = new Map<string, { value: unknown; sources: Map<string, string> }>();
  for (const item of Array.isArray(observations) ? observations : []) {
    if (!isObservation(item)) continue;
    const observation = item;
    const key = normalizeObservationValue(observation.value);
    const source = observation.source.trim().replace(/\s+/g, ' ');
    const normalizedSource = source.toLowerCase();
    const existing = distinct.get(key);
    if (existing) {
      if (source && !existing.sources.has(normalizedSource)) existing.sources.set(normalizedSource, source);
    } else {
      distinct.set(key, { value: observation.value, sources: new Map(source ? [[normalizedSource, source]] : []) });
    }
  }
  return [...distinct.values()].map(({ value, sources }) => ({ value, source: [...sources.values()].join('; ') }));
}

export function dataValueEvidenceError(
  state: DataValuePresentationState | undefined,
  evidence?: readonly string[],
  conflictingValues?: readonly unknown[],
  observations?: readonly DataValueObservation[],
  value?: unknown,
): string | null {
  const states: readonly string[] = [
    'known',
    'zero',
    'verified-none',
    'missing-at-source',
    'not-yet-recovered',
    'conflicting',
    'not-applicable',
    'loading',
    'error',
    'unavailable',
  ];
  if (state !== undefined && !states.includes(state)) return `DataValue received unknown state "${String(state)}".`;
  if (evidence !== undefined && (!Array.isArray(evidence) || evidence.some((item) => typeof item !== 'string'))) {
    return 'DataValue source evidence must contain only strings.';
  }
  if (conflictingValues !== undefined && !Array.isArray(conflictingValues)) {
    return 'DataValue conflict values must be an array.';
  }
  if (observations !== undefined && (!Array.isArray(observations) || observations.some((item) => !isObservation(item)))) {
    return 'DataValue observations must contain a value and a string source.';
  }
  const hasSourceEvidence = evidence?.some((item) => item.trim().length > 0) ?? false;
  if ((state === 'verified-none' || state === 'missing-at-source') && !hasSourceEvidence) {
    return `DataValue state "${state}" requires source evidence.`;
  }
  const hasValue = value !== null && value !== undefined && !(Array.isArray(value) && value.length === 0);
  if ((state === 'verified-none' || state === 'missing-at-source') && hasValue) {
    return `DataValue state "${state}" conflicts with a supplied value.`;
  }
  if (state === 'known' && !hasValue) return 'DataValue state "known" requires a value.';
  if (state === 'zero' && value !== 0) return 'DataValue state "zero" requires the numeric value 0.';
  if (state === 'conflicting') {
    const values = observations?.map((observation) => observation.value) ?? conflictingValues ?? [];
    if (distinctObservations(values.map((value, index) => ({ value, source: observations?.[index]?.source ?? '' }))).length < 2) {
      return 'DataValue state "conflicting" requires at least two distinct observations.';
    }
  }
  return null;
}

function isObservation(value: unknown): value is DataValueObservation {
  return typeof value === 'object'
    && value !== null
    && 'value' in value
    && 'source' in value
    && typeof value.source === 'string';
}

export function assertDataValueEvidence(
  state: DataValuePresentationState | undefined,
  evidence?: readonly string[],
  conflictingValues?: readonly unknown[],
  observations?: readonly DataValueObservation[],
): void {
  const error = dataValueEvidenceError(state, evidence, conflictingValues, observations);
  if (error) throw new Error(error);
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
  const observations = evidence.observations ?? (
    evidence.conflictingValues?.length
      ? evidence.conflictingValues.map((item, index) => ({ value: item, source: evidence.conflicting?.[index] ?? '' }))
      : (evidence.conflicting ?? []).map((item) => ({ value: item, source: '' }))
  );
  if (distinctObservations(observations).length > 1) return 'conflicting';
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
