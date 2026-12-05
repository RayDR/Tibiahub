#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import ts from 'typescript';

const translationFile = path.resolve(process.cwd(), 'src/i18n.ts');
const sourceText = fs.readFileSync(translationFile, 'utf8');
const sourceFile = ts.createSourceFile(translationFile, sourceText, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);

const failures = [];

function propertyName(property) {
    const { name } = property;
    if (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNumericLiteral(name)) {
        return name.text;
    }
    failures.push(`Unsupported computed translation property at ${sourceFile.getLineAndCharacterOfPosition(name.getStart()).line + 1}`);
    return null;
}

function objectProperty(object, expectedName, context) {
    if (!ts.isObjectLiteralExpression(object)) {
        failures.push(`${context} must be an object literal`);
        return null;
    }
    const matches = object.properties.filter(
        (property) => ts.isPropertyAssignment(property) && propertyName(property) === expectedName,
    );
    if (matches.length !== 1) {
        failures.push(`${context} must contain exactly one ${expectedName} property; found ${matches.length}`);
        return null;
    }
    return matches[0].initializer;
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
        try {
            parsed = JSON.parse(fs.readFileSync(path.join(localeDir, file), 'utf8'));
        } catch (error) {
            failures.push(`${locale}/${file} is invalid JSON: ${error.message}`);
            continue;
        }
        function visit(object, parentPath) {
            for (const [name, value] of Object.entries(object)) {
                const key = parentPath ? `${parentPath}.${name}` : name;
                if (value && typeof value === 'object' && !Array.isArray(value)) visit(value, key);
                else if (typeof value === 'string') leaves.set(`${namespace}.${key}`, value);
                else failures.push(`${locale}:${namespace}.${key} must be a string or nested object`);
            }
        }
        visit(parsed, '');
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
