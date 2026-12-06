#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const failures = [];

function visitObject(object, locale, namespace, leaves, parentPath) {
    for (const [name, value] of Object.entries(object)) {
        const key = parentPath ? `${parentPath}.${name}` : name;
        if (value && typeof value === 'object' && !Array.isArray(value)) {
            visitObject(value, locale, namespace, leaves, key);
        } else if (typeof value === 'string') {
            leaves.set(`${namespace}.${key}`, value);
        } else {
            failures.push(`${locale}:${namespace}.${key} must be a string or nested object`);
        }
    }
}

function findDuplicateJsonKeys(text) {
    const duplicates = new Set();
    let index = 0;
    const skipWhitespace = () => {
        while (index < text.length && /\s/.test(text[index])) index += 1;
    };
    const parseString = () => {
        const start = index;
        index += 1;
        while (index < text.length) {
            if (text[index] === '\\') {
                index += 2;
            } else if (text[index] === '"') {
                index += 1;
                break;
            } else {
                index += 1;
            }
        }
        return JSON.parse(text.slice(start, index));
    };
    const parseObject = () => {
        const seen = new Set();
        index += 1;
        skipWhitespace();
        while (index < text.length && text[index] !== '}') {
            skipWhitespace();
            const key = parseString();
            skipWhitespace();
            if (text[index] === ':') index += 1;
            skipWhitespace();
            if (seen.has(key)) duplicates.add(key);
            seen.add(key);
            parseValue();
            skipWhitespace();
            if (text[index] === ',') index += 1;
            skipWhitespace();
        }
        if (text[index] === '}') index += 1;
    };
    const parseArray = () => {
        index += 1;
        skipWhitespace();
        while (index < text.length && text[index] !== ']') {
            parseValue();
            skipWhitespace();
            if (text[index] === ',') index += 1;
            skipWhitespace();
        }
        if (text[index] === ']') index += 1;
    };
    const parseValue = () => {
        skipWhitespace();
        if (text[index] === '{') parseObject();
        else if (text[index] === '[') parseArray();
        else if (text[index] === '"') parseString();
        else {
            while (index < text.length && !/[,}\]]/.test(text[index])) index += 1;
        }
    };
    skipWhitespace();
    parseValue();
    return [...duplicates];
}

function readNamespaceLocale(locale) {
    const localeDir = path.resolve(process.cwd(), 'src/locales', locale);
    const leaves = new Map();
    if (!fs.existsSync(localeDir)) {
        failures.push(`Locale directory ${locale} does not exist`);
        return leaves;
    }
    for (const file of fs.readdirSync(localeDir).filter((name) => name.endsWith('.json')).sort()) {
        const namespace = path.basename(file, '.json');
        let parsed;
        const text = fs.readFileSync(path.join(localeDir, file), 'utf8');
        try {
            parsed = JSON.parse(text);
        } catch (error) {
            failures.push(`${locale}/${file} is invalid JSON: ${error.message}`);
            continue;
        }
        const duplicates = findDuplicateJsonKeys(text);
        for (const key of duplicates) failures.push(`${locale}/${file} contains duplicate JSON key "${key}"`);
        visitObject(parsed, locale, namespace, leaves, '');
    }
    return leaves;
}

const english = readNamespaceLocale('en');
const spanish = readNamespaceLocale('es');
const portuguese = readNamespaceLocale('pt-BR');
const englishKeys = new Set(english.keys());
const spanishKeys = new Set(spanish.keys());
const portugueseKeys = new Set(portuguese.keys());
const missingInSpanish = [...englishKeys].filter((key) => !spanishKeys.has(key)).sort();
const missingInEnglish = [...spanishKeys].filter((key) => !englishKeys.has(key)).sort();

if (missingInSpanish.length) {
    failures.push(`English keys missing in Spanish (${missingInSpanish.length}):\n  ${missingInSpanish.join('\n  ')}`);
}
if (missingInEnglish.length) {
    failures.push(`Spanish keys missing in English (${missingInEnglish.length}):\n  ${missingInEnglish.join('\n  ')}`);
}
const missingInPortuguese = [...englishKeys].filter((key) => !portugueseKeys.has(key)).sort();
const missingInEnglishFromPortuguese = [...portugueseKeys].filter((key) => !englishKeys.has(key)).sort();
if (missingInPortuguese.length) failures.push(`English keys missing in Portuguese (${missingInPortuguese.length}):\n  ${missingInPortuguese.join('\n  ')}`);
if (missingInEnglishFromPortuguese.length) failures.push(`Portuguese keys missing in English (${missingInEnglishFromPortuguese.length}):\n  ${missingInEnglishFromPortuguese.join('\n  ')}`);

function interpolationVariables(value) {
    const variables = new Set();
    const interpolation = /{{\s*([A-Za-z0-9_.-]+)(?:\s*,[^}]+)?\s*}}/g;
    for (const match of value.matchAll(interpolation)) variables.add(match[1]);
    return [...variables].sort();
}

const allKeys = new Set([...englishKeys, ...spanishKeys, ...portugueseKeys]);
for (const [locale, translations] of [['en', english], ['es', spanish], ['pt-BR', portuguese]]) {
    for (const [key, value] of translations) {
        const normalizedValue = value.trim();
        if (!normalizedValue) failures.push(`${locale}:${key} has an empty value`);
        if (allKeys.has(normalizedValue)) {
            failures.push(`${locale}:${key} exposes translation key ${normalizedValue} as its value`);
        }
    }
}

for (const key of [...englishKeys].sort()) {
    const englishVariables = interpolationVariables(english.get(key) || '');
    for (const [locale, translations] of [['es', spanish], ['pt-BR', portuguese]]) {
        if (!translations.has(key)) continue;
        const variables = interpolationVariables(translations.get(key) || '');
        if (englishVariables.join('\0') !== variables.join('\0')) {
            failures.push(`${key} has mismatched interpolation variables: English [${englishVariables.join(', ') }], ${locale} [${variables.join(', ')}]`);
        }
    }

    const pluralSuffixes = ['_zero', '_one', '_two', '_few', '_many', '_other', '_plural'];
    for (const [locale, translations] of [['en', english], ['es', spanish], ['pt-BR', portuguese]]) {
        for (const key of [...translations.keys()].filter((candidate) => pluralSuffixes.some((suffix) => candidate.endsWith(suffix)))) {
            const base = pluralSuffixes.reduce((value, suffix) => value.endsWith(suffix) ? value.slice(0, -suffix.length) : value, key);
            if (![...translations.keys()].some((candidate) => candidate === base || candidate.startsWith(`${base}_`))) {
                failures.push(`${locale}:${key} has no matching base-key family`);
            }
        }
    }
}

console.log(`English translation keys: ${english.size}`);
console.log(`Spanish translation keys: ${spanish.size}`);
console.log(`Portuguese (Brazil) translation keys: ${portuguese.size}`);
console.log(`English keys missing in Spanish: ${missingInSpanish.length}`);
console.log(`Spanish keys missing in English: ${missingInEnglish.length}`);

if (failures.length) {
    console.error(`\ni18n validation failed with ${failures.length} issue(s):`);
    for (const failure of failures) console.error(`- ${failure}`);
    process.exit(1);
}

console.log('i18n translation parity, values, duplicates, and interpolation variables are valid.');
