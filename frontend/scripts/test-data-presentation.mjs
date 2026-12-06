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
assert.equal(adapt(null, { loading: true }), 'loading');
assert.equal(adapt(null, { error: true }), 'error');
assert.equal(adapt(null, { loading: true, error: true }), 'conflicting');
assert.equal(adapt(null, { verifiedNone: true, missingAtSource: true }), 'conflicting');
assert.throws(() => assertEvidence('verified-none'), /requires source evidence/);
assert.throws(() => assertEvidence('missing-at-source', ['  ']), /requires source evidence/);
assert.throws(() => assertEvidence('conflicting', [], [1]), /requires at least two conflicting values/);
assert.doesNotThrow(() => assertEvidence('verified-none', ['Provider confirms no value']));
assert.doesNotThrow(() => assertEvidence('conflicting', [], [0, false]));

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
