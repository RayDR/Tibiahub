#!/usr/bin/node

import assert from 'node:assert/strict';
import { build } from 'esbuild';

const result = await build({
  entryPoints: ['src/components/ui/dataValueModel.ts'],
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false,
});
const moduleUrl = `data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`;
const model = await import(moduleUrl);

const adapt = model.adaptDataValueState;
const assertEvidence = model.assertDataValueEvidence;
const evidenceError = model.dataValueEvidenceError;
const distinctObservations = model.distinctObservations;

assert.equal(adapt(42), 'known');
assert.equal(adapt(0), 'zero');
assert.equal(adapt(false), 'known');
assert.equal(adapt(null), 'unavailable');
assert.equal(adapt(undefined), 'unavailable');
assert.equal(adapt([]), 'unavailable');
assert.equal(adapt(null, { verifiedNone: true }), 'verified-none');
assert.equal(adapt(null, { missingAtSource: true }), 'missing-at-source');
assert.equal(adapt(0, { verifiedNone: true }), 'conflicting');
assert.equal(adapt(false, { missingAtSource: true }), 'conflicting');
assert.equal(adapt(null, { notYetRecovered: true }), 'not-yet-recovered');
assert.equal(adapt(null, { notApplicable: true }), 'not-applicable');
assert.equal(adapt(null, { conflictingValues: [0, 'unknown'] }), 'conflicting');
assert.equal(adapt(null, { conflicting: ['Source A', 'Source B'] }), 'conflicting');
assert.equal(adapt(42, { conflicting: ['Source A'] }), 'known');
assert.equal(adapt(null, { observations: [{ value: 10, source: 'Provider A' }, { value: 10, source: 'Provider B' }] }), 'unavailable');
assert.equal(adapt(null, { observations: [{ value: 10, source: 'Provider A' }, { value: 12, source: 'Provider B' }] }), 'conflicting');
assert.equal(adapt(null, { loading: true }), 'loading');
assert.equal(adapt(null, { error: true }), 'error');
assert.equal(adapt(null, { loading: true, error: true }), 'conflicting');
assert.equal(adapt(null, { verifiedNone: true, missingAtSource: true }), 'conflicting');
assert.throws(() => assertEvidence('verified-none'), /requires source evidence/);
assert.throws(() => assertEvidence('missing-at-source', ['  ']), /requires source evidence/);
assert.throws(() => assertEvidence('conflicting', [], [1]), /requires at least two distinct observations/);
assert.throws(() => assertEvidence('conflicting', [], [1, 1]), /requires at least two distinct observations/);
assert.doesNotThrow(() => assertEvidence('verified-none', ['Provider confirms no value']));
assert.doesNotThrow(() => assertEvidence('conflicting', [], [0, false]));
assert.equal(evidenceError('missing-at-source', undefined), 'DataValue state "missing-at-source" requires source evidence.');
assert.equal(evidenceError('conflicting', [], [1, 1]), 'DataValue state "conflicting" requires at least two distinct observations.');
assert.equal(evidenceError('known', undefined, undefined, undefined, null), 'DataValue state "known" requires a value.');
assert.equal(evidenceError('zero', undefined, undefined, undefined, 1), 'DataValue state "zero" requires the numeric value 0.');
assert.equal(evidenceError('not-a-state'), 'DataValue received unknown state "not-a-state".');
assert.equal(evidenceError('conflicting', [], undefined, [null]), 'DataValue observations must contain a value and a string source.');
assert.deepEqual(
  distinctObservations([
    { value: 12, source: 'Provider A' },
    { value: 12, source: 'Provider B' },
    { value: 10, source: 'Provider C' },
  ]),
  [
    { value: 12, source: 'Provider A; Provider B' },
    { value: 10, source: 'Provider C' },
  ],
);
const circular = {};
circular.self = circular;
assert.equal(adapt(null, { observations: [{ value: circular, source: 'A' }, { value: circular, source: 'B' }] }), 'unavailable');
assert.equal(adapt(null, { observations: [{ value: circular, source: 'A' }, { value: {}, source: 'B' }] }), 'conflicting');

const provenanceResult = await build({
  entryPoints: ['src/components/ui/provenanceModel.ts'],
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false,
});
const provenanceUrl = `data:text/javascript;base64,${Buffer.from(provenanceResult.outputFiles[0].text).toString('base64')}`;
const provenance = await import(provenanceUrl);

assert.deepEqual(provenance.safeProvenanceHref('/sources/entity'), { href: '/sources/entity', external: false });
assert.deepEqual(provenance.safeProvenanceHref('https://example.com/source'), { href: 'https://example.com/source', external: true });
assert.equal(provenance.safeProvenanceHref('//example.com/source'), null);
assert.equal(provenance.safeProvenanceHref('/\\\\example.com/source'), null);
assert.equal(provenance.safeProvenanceHref('javascript:alert(1)'), null);
assert.equal(provenance.safeProvenanceHref('https://user:pass@example.com/source'), null);
assert.equal(provenance.safeProvenanceHref('https://['), null);
assert.equal(provenance.formatProvenanceDate('not a date', 'en'), null);
assert.equal(
  provenance.formatProvenanceDate('2026-01-02T03:04:00Z', 'pt-BR'),
  new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date('2026-01-02T03:04:00Z')),
);

console.log('DataValue adapter regression tests passed.');
