import i18n from 'i18next';
import LanguageDetector from 'i18next-browser-languagedetector';
import { initReactI18next } from 'react-i18next';

type TranslationNamespace = Record<string, unknown>;

const localeModules = {
  en: import.meta.glob('./locales/en/*.json', { eager: true, import: 'default' }),
  es: import.meta.glob('./locales/es/*.json', { eager: true, import: 'default' }),
  'pt-BR': import.meta.glob('./locales/pt-BR/*.json', { eager: true, import: 'default' }),
} as const;

function namespaceResources(modules: Record<string, unknown>): TranslationNamespace {
  const resources: TranslationNamespace = {};
  for (const [modulePath, namespace] of Object.entries(modules)) {
    const name = modulePath.split('/').pop()?.replace(/\.json$/, '');
    if (name) resources[name] = namespace as TranslationNamespace;
  }
  return resources;
}

export const SUPPORTED_LOCALES = ['en', 'es', 'pt-BR'] as const;
export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];

export function normalizeLocale(language?: string): SupportedLocale {
  if (language?.toLowerCase().startsWith('pt')) return 'pt-BR';
  if (language?.toLowerCase().startsWith('es')) return 'es';
  return 'en';
}

export function intlLocale(language = i18n.resolvedLanguage || i18n.language): string {
  return normalizeLocale(language) === 'pt-BR' ? 'pt-BR' : normalizeLocale(language);
}

export function formatNumber(value: number, language?: string, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(intlLocale(language), options).format(value);
}

export function formatDate(value: Date | number | string, language?: string, options?: Intl.DateTimeFormatOptions): string {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime())
    ? ''
    : new Intl.DateTimeFormat(intlLocale(language), options).format(date);
}

function applyDocumentLanguage(language?: string) {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = normalizeLocale(language);
  document.documentElement.dir = 'ltr';
}

i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: {
      en: { translation: namespaceResources(localeModules.en as Record<string, unknown>) },
      es: { translation: namespaceResources(localeModules.es as Record<string, unknown>) },
      'pt-BR': { translation: namespaceResources(localeModules['pt-BR'] as Record<string, unknown>) },
    },
    supportedLngs: [...SUPPORTED_LOCALES],
    fallbackLng: 'en',
    load: 'currentOnly',
    interpolation: { escapeValue: false },
    detection: {
      order: ['localStorage', 'navigator', 'htmlTag'],
      caches: ['localStorage'],
      lookupLocalStorage: 'i18nextLng',
      convertDetectedLanguage: normalizeLocale,
    },
  });

applyDocumentLanguage(i18n.resolvedLanguage || i18n.language);
i18n.on('languageChanged', applyDocumentLanguage);

export default i18n;
