import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const source = readFileSync(
  'src/utils/boostedDestination.ts', 'utf8'
);

const compiled = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.ESNext,
    target: ts.ScriptTarget.ES2020,
  },
}).outputText;

const { getBoostedDestination } = await import(
  `data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`
);

const creatures = { to: '/cyclopedia?tab=creatures' };
const bosses = { to: '/cyclopedia?tab=bosses' };

const cases = [
  [creatures, { resolution_state: 'resolved', slug: 'dragon' },
    '/creatures/dragon'],
  [bosses, { resolution_state: 'resolved', slug: 'ferumbras' },
    '/creatures/ferumbras'],
  [creatures, { resolution_state: 'unresolved', slug: null },
    creatures.to],
  [bosses, { resolution_state: 'unavailable', slug: null },
    bosses.to],
  [creatures, { resolution_state: 'resolved', slug: null },
    creatures.to],
  [creatures, { resolution_state: 'resolved', slug: 'test/name' },
    '/creatures/test%2Fname'],
  [creatures, undefined, creatures.to],
];

for (const [option, boosted, expected] of cases) {
  assert.equal(getBoostedDestination(option, boosted), expected);
}

const home = readFileSync('src/pages/HomePage.tsx', 'utf8');

assert.equal(
  [...home.matchAll(/const destination = getBoostedDestination\(option, current\);/g)].length,
  2
);

assert.equal(
  [...home.matchAll(/<Link\s+to=\{destination\}/g)].length,
  2
);

console.log('PASS: 7 destination cases and both Home card bindings');
