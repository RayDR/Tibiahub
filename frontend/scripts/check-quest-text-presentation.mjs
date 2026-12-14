import assert from 'node:assert/strict';
import { build } from 'esbuild';

const bundle = await build({
  entryPoints: [
    new URL('../src/utils/questPresentation.ts', import.meta.url).pathname,
  ],
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false,
});

const moduleUrl = 'data:text/javascript;base64,'
  + Buffer.from(bundle.outputFiles[0].text).toString('base64');

const { cleanQuestText: clean } = await import(moduleUrl);

const cases = [
  [null, ''],
  ['', ''],
  ['[[Thais]]', 'Thais'],
  ['[[Thais|the city]]', 'the city'],
  ["'''Mission 1'''", 'Mission 1'],
  ["''Important''", 'Important'],
  ["Don't lose the key.", "Don't lose the key."],
  ['[[File:Map.png|thumb|right|Entrance]]', 'Entrance'],
  ['[[File:Map.png|thumb|200px]]', ''],
  ['[[Image:Map.png|left|alt=Entrance|Go north]]', 'Go north'],
  ['[[File:Map.png|thumb|Entrance to [[Thais]]]]', 'Entrance to Thais'],
  ['[[Category:Quests]]', ''],
  ['== Mission 2 ==', 'Mission 2'],
  ['Bring 10 gold coins to 32000, 32100, 7.', 'Bring 10 gold coins to 32000, 32100, 7.'],
  ['First step\n\nSecond step', 'First step\n\nSecond step'],
  ['{{UnknownTemplate|value=10}}', '{{UnknownTemplate|value=10}}'],
  ['<script>alert(1)</script>', '<script>alert(1)</script>'],
];

for (const [input, expected] of cases) {
  assert.equal(clean(input), expected, JSON.stringify(input));
}

console.log(`QUEST TEXT PRESENTATION: ${cases.length}/${cases.length} PASS`);
