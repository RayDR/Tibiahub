export interface ProvenanceLinkValue {
  label: string;
  href: string;
}

export type ProvenanceValue = string | number | ProvenanceLinkValue | null | undefined;
export type ProvenanceDateValue = string | number | Date;

export interface SafeProvenanceHref {
  href: string;
  external: boolean;
}

export function safeProvenanceHref(href: string): SafeProvenanceHref | null {
  const trimmed = href.trim();
  if (!trimmed || trimmed.startsWith('//')) return null;

  let url: URL;
  try {
    url = new URL(trimmed, 'https://tibiahub.invalid');
  } catch (error) {
    if (error instanceof TypeError) return null;
    throw error;
  }
  if (url.protocol !== 'https:' || url.username || url.password) return null;
  const external = url.origin !== 'https://tibiahub.invalid';
  if (external && !/^https:\/\//i.test(trimmed)) return null;
  return {
    href: external ? url.href : `${url.pathname}${url.search}${url.hash}`,
    external,
  };
}

export function formatProvenanceDate(value: ProvenanceDateValue, locale: string): string | null {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}
