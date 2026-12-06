#!/usr/bin/node

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { build } from 'esbuild';

const storage = new Map([['i18nextLng', 'pt-PT']]);
const localStorage = {
  getItem: (key) => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, String(value)),
  removeItem: (key) => storage.delete(key),
};
globalThis.window = { localStorage, sessionStorage: localStorage, location: { search: '', hash: '', pathname: '/' } };
globalThis.document = {
  cookie: '',
  documentElement: {
    lang: '',
    dir: '',
    getAttribute: () => null,
  },
};
Object.defineProperty(globalThis, 'navigator', {
  configurable: true,
  value: { languages: ['pt-PT'], language: 'pt-PT' },
});

const resourcePlugin = {
  name: 'replace-vite-locale-glob',
  setup(buildContext) {
    buildContext.onLoad({ filter: /\/src\/i18n\.ts$/ }, (args) => {
      let source = fs.readFileSync(args.path, 'utf8');
      source = source.replace(
        /import\.meta\.glob\('\.\/locales\/(en|es|pt-BR)\/\*\.json', \{ eager: true, import: 'default' \}\)/g,
        (_match, locale) => {
          const localeDir = path.resolve(process.cwd(), 'src/locales', locale);
          const resources = Object.fromEntries(
            fs.readdirSync(localeDir)
              .filter((file) => file.endsWith('.json'))
              .map((file) => [
                `./locales/${locale}/${file}`,
                JSON.parse(fs.readFileSync(path.join(localeDir, file), 'utf8')),
              ]),
          );
          return JSON.stringify(resources);
        },
      );
      return { contents: source, loader: 'ts' };
    });
  },
};

const i18nBundle = await build({
  entryPoints: ['src/i18n.ts'],
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false,
  plugins: [resourcePlugin],
});
const bundleUrl = `data:text/javascript;base64,${Buffer.from(i18nBundle.outputFiles[0].text).toString('base64')}`;
const loadI18n = async (version) => {
  const { default: instance } = await import(`${bundleUrl}#${version}`);
  if (!instance.isInitialized) {
    await new Promise((resolve) => instance.on('initialized', resolve));
  }
  return instance;
};

const i18n = await loadI18n('initial');
assert.equal(i18n.language, 'pt-BR', 'detected Portuguese variants must normalize to the supported UI locale');
assert.equal(i18n.resolvedLanguage, 'pt-BR');
assert.equal(i18n.t('language.portugueseBrazil'), 'Português do Brasil');
assert.equal(document.documentElement.lang, 'pt-BR');

await i18n.changeLanguage('es');
assert.equal(storage.get('i18nextLng'), 'es');
assert.equal(document.documentElement.lang, 'es');

const reloadedSpanish = await loadI18n('reload-spanish');
assert.equal(reloadedSpanish.resolvedLanguage, 'es', 'stored Spanish selection must survive module reload');
assert.equal(reloadedSpanish.t('common.notAvailable'), 'No disponible');

await reloadedSpanish.changeLanguage('pt-BR');
const reloadedPortuguese = await loadI18n('reload-portuguese');
assert.equal(reloadedPortuguese.resolvedLanguage, 'pt-BR', 'stored Portuguese selection must survive module reload');
assert.equal(reloadedPortuguese.t('language.portugueseBrazil'), 'Português do Brasil');
assert.equal(document.documentElement.lang, 'pt-BR');

for (const language of ['en', 'es', 'pt-BR']) {
  const dir = path.resolve('src/locales', language);
  assert.equal(fs.existsSync(dir), true, `missing locale directory ${language}`);
  const files = fs.readdirSync(dir).filter((file) => file.endsWith('.json'));
  assert.ok(files.length > 50, `${language} locale resources are incomplete`);
  for (const file of files) JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
}

console.log('Language integration passed: detection, locale normalization, translated resources, persistence, reload, and HTML lang.');
