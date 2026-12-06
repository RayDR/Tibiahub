#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';

const frontend = path.resolve(process.cwd());
const locales = ['en', 'es', 'pt-BR'];

function visitLocaleObject(value, keys, namespace, parent = '') {
  for (const [key, child] of Object.entries(value)) {
    const full = parent ? `${parent}.${key}` : key;
    if (child && typeof child === 'object' && !Array.isArray(child)) {
      visitLocaleObject(child, keys, namespace, full);
    } else if (typeof child === 'string') {
      keys.set(`${namespace}.${full}`, child);
    }
  }
}

function leafKeys(locale) {
  const dir = path.join(frontend, 'src/locales', locale);
  const keys = new Map();
  if (!fs.existsSync(dir)) return keys;
  for (const file of fs.readdirSync(dir).filter((name) => name.endsWith('.json')).sort()) {
    const namespace = path.basename(file, '.json');
    const parsed = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
    visitLocaleObject(parsed, keys, namespace);
  }
  return keys;
}

const resources = Object.fromEntries(locales.map((locale) => [locale, leafKeys(locale)]));
let failures = 0;
for (const locale of locales) {
  for (const key of resources.en.keys()) {
    if (!resources[locale].has(key)) {
      failures += 1;
      console.error(`Missing ${locale} key: ${key}`);
    }
  }
}

if (failures) process.exit(1);
console.log(`Structural locale check passed: ${locales.join(', ')} contain the same ${resources.en.size} EN keys.`);
