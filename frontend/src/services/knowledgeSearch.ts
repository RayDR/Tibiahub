import {
  creaturesApi,
  huntZonesApi,
  itemsApi,
  namedKnowledgeApi,
  questsApi,
} from './api';

import { availableItemMediaUrl } from '../utils/entityMedia';
import { buildKnowledgeSearchPath } from '../utils/cyclopediaNavigation';
import { localNpcMediaUrl } from '../utils/npcCyclopedia';

export type KnowledgeSearchSection =
  | 'creatures'
  | 'bosses'
  | 'items'
  | 'quests'
  | 'zones'
  | 'npcs';

type KnowledgeSuggestionKind =
  | 'creature'
  | 'boss'
  | 'item'
  | 'quest'
  | 'zone'
  | 'npc';

export interface KnowledgeSuggestion {
  key: string;
  section: KnowledgeSearchSection;
  kind: KnowledgeSuggestionKind;
  label: string;
  subtitle?: string;
  to: string;
  imageUrl?: string;
}

const CACHE_STORAGE_KEY =
  'tibiahub:knowledge-search-suggestions:v2';
const CACHE_SEPARATOR = '\u0000';
const MAX_CACHE_ENTRIES = 32;
const MAX_REMOTE_RESULTS = 50;
export const MAX_VISIBLE_SUGGESTIONS = 8;

const suggestionCache = new Map<
  string,
  KnowledgeSuggestion[]
>();

let cacheHydrated = false;

export const normalize = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLocaleLowerCase()
    .replace(/\s+/g, ' ');

const cacheKey = (
  section: KnowledgeSearchSection,
  query: string,
) => `${section}${CACHE_SEPARATOR}${normalize(query)}`;

const fallbackUrl = (
  section: KnowledgeSearchSection,
  query: string,
): string => buildKnowledgeSearchPath(section, query);

function hydrateSuggestionCache() {
  if (cacheHydrated) {
    return;
  }

  cacheHydrated = true;

  try {
    const raw = sessionStorage.getItem(CACHE_STORAGE_KEY);

    if (!raw) {
      return;
    }

    const stored = JSON.parse(raw) as Record<
      string,
      KnowledgeSuggestion[]
    >;

    for (const [key, suggestions] of Object.entries(stored)) {
      if (Array.isArray(suggestions)) {
        suggestionCache.set(key, suggestions);
      }
    }
  } catch {
    sessionStorage.removeItem(CACHE_STORAGE_KEY);
  }
}

function persistSuggestionCache() {
  try {
    sessionStorage.setItem(
      CACHE_STORAGE_KEY,
      JSON.stringify(Object.fromEntries(suggestionCache)),
    );
  } catch {
    // Search continues with the in-memory cache.
  }
}

function storeSuggestions(
  section: KnowledgeSearchSection,
  query: string,
  suggestions: KnowledgeSuggestion[],
) {
  const key = cacheKey(section, query);

  suggestionCache.delete(key);
  suggestionCache.set(key, suggestions);

  while (suggestionCache.size > MAX_CACHE_ENTRIES) {
    const oldestKey = suggestionCache.keys().next().value;

    if (typeof oldestKey !== 'string') {
      break;
    }

    suggestionCache.delete(oldestKey);
  }

  persistSuggestionCache();
}

function suggestionRank(
  query: string,
  suggestion: KnowledgeSuggestion,
) {
  const normalizedQuery = normalize(query);
  const normalizedLabel = normalize(suggestion.label);

  if (normalizedLabel === normalizedQuery) {
    return 0;
  }

  if (normalizedLabel.startsWith(normalizedQuery)) {
    return 1;
  }

  if (normalizedLabel.includes(normalizedQuery)) {
    return 2;
  }

  return 3;
}

export function rankSuggestions(
  query: string,
  suggestions: KnowledgeSuggestion[],
) {
  return suggestions
    .map((suggestion) => ({
      suggestion,
      rank: suggestionRank(query, suggestion),
      normalizedLabel: normalize(suggestion.label),
    }))
    .filter(({ rank }) => rank < 3)
    .sort(
      (left, right) =>
        left.rank - right.rank ||
        left.normalizedLabel.length -
          right.normalizedLabel.length ||
        left.normalizedLabel.localeCompare(
          right.normalizedLabel,
        ),
    )
    .map(({ suggestion }) => suggestion);
}

function cachedSuggestionsFor(
  section: KnowledgeSearchSection,
  query: string,
): KnowledgeSuggestion[] | null {
  hydrateSuggestionCache();

  const exact = suggestionCache.get(cacheKey(section, query));

  if (exact) {
    return rankSuggestions(query, exact);
  }

  const normalizedQuery = normalize(query);
  const prefix = `${section}${CACHE_SEPARATOR}`;

  const ancestors = [...suggestionCache.entries()]
    .filter(([key]) => key.startsWith(prefix))
    .map(([key, suggestions]) => ({
      cachedQuery: key.slice(prefix.length),
      suggestions,
    }))
    .filter(
      ({ cachedQuery }) =>
        cachedQuery.length >= 2 &&
        normalizedQuery.startsWith(cachedQuery),
    )
    .sort(
      (left, right) =>
        right.cachedQuery.length - left.cachedQuery.length,
    );

  for (const ancestor of ancestors) {
    const filtered = rankSuggestions(
      normalizedQuery,
      ancestor.suggestions,
    );

    if (filtered.length >= 3) {
      return filtered;
    }
  }

  return null;
}

async function loadRemoteSuggestions(
  section: KnowledgeSearchSection,
  query: string,
  signal: AbortSignal,
  limit = MAX_REMOTE_RESULTS,
): Promise<KnowledgeSuggestion[]> {
  if (section === 'creatures') {
    const rows = await creaturesApi.getAll(
      {
        search: query,
        is_boss: false,
        skip: 0,
        limit: limit,
      },
      signal,
    );

    return rows
      .filter((row) => !row.is_boss)
      .map((row) => ({
        key: `creature:${row.id}`,
        section,
        kind: 'creature',
        label: row.name,
        subtitle: row.classification || row.difficulty || undefined,
        to: `/creatures/${row.slug || row.id}`,
        imageUrl:
          `/api/v1/creatures/${row.id}/image` +
          '?placeholder=false',
      }));
  }

  if (section === 'bosses') {
    const rows = await creaturesApi.getBosses(
      {
        search: query,
        skip: 0,
        limit: limit,
      },
      signal,
    );

    return rows.map((row) => ({
      key: `boss:${row.id}`,
      section,
      kind: 'boss',
      label: row.name,
      subtitle: row.difficulty || undefined,
      to: `/creatures/${row.slug || row.id}`,
      imageUrl:
        `/api/v1/creatures/${row.id}/image` +
        '?placeholder=false',
    }));
  }

  if (section === 'items') {
    const rows = await itemsApi.search(
      query,
      limit,
      signal,
    );

    return rows.map((row) => {
      return {
        key: `item:${row.normalized_name}`,
        section,
        kind: 'item',
        label: row.item_name,
        subtitle: row.item_type || row.category || undefined,
        to: `/items/${row.slug || row.normalized_name.split(' ').join('-')}`,
        imageUrl: availableItemMediaUrl(row.media),
      };
    });
  }

  if (section === 'quests') {
    const rows = await questsApi.search(
      query,
      limit,
      signal,
    );

    return rows.map((row) => ({
      key: `quest:${row.id || row.slug || row.name}`,
      section,
      kind: 'quest',
      label: row.name,
      subtitle: row.group_name || row.category || undefined,
      to:
        row.slug || row.id != null
          ? `/quests/${row.slug || row.id}`
          : fallbackUrl(section, row.name),
    }));
  }

  if (section === 'npcs') {
    const page = await namedKnowledgeApi.listNpcs(
      { search: query, skip: 0, limit: limit },
      signal,
    );

    return page.items.map((row) => ({
      key: `npc:${row.canonical_id}`,
      section,
      kind: 'npc',
      label: row.name,
      subtitle: row.title || row.occupation || row.location_name || undefined,
      to: `/npcs/${row.canonical_id}`,
      imageUrl: localNpcMediaUrl(row.media) || undefined,
    }));
  }

  const rows = await huntZonesApi.getAll(
    {
      search: query,
      skip: 0,
      limit: limit,
    },
    signal,
  );

  return rows.map((row) => ({
    key: `zone:${row.id}`,
    section,
    kind: 'zone',
    label: row.name,
    subtitle: row.region || row.city || undefined,
    to: `/hunt-zones/${row.slug || row.id}`,
    imageUrl: `/api/v1/hunt-zones/${row.id}/map-image`,
  }));
}

export async function loadSuggestions(
  section: KnowledgeSearchSection,
  query: string,
  signal: AbortSignal,
): Promise<KnowledgeSuggestion[]> {
  const cached = cachedSuggestionsFor(section, query);

  if (cached) {
    return cached.slice(0, MAX_VISIBLE_SUGGESTIONS);
  }

  const remote = await loadRemoteSuggestions(
    section,
    query,
    signal,
  );

  storeSuggestions(section, query, remote);

  return rankSuggestions(query, remote).slice(
    0,
    MAX_VISIBLE_SUGGESTIONS,
  );
}



export const knowledgeSearchSections: KnowledgeSearchSection[] = [
  'creatures',
  'bosses',
  'items',
  'quests',
  'zones',
  'npcs',
];

export interface UniversalKnowledgeSearchResult {
  suggestions: KnowledgeSuggestion[];
  failedSections: KnowledgeSearchSection[];
}

export async function loadUniversalKnowledgeSuggestions(
  query: string,
  signal: AbortSignal,
  limit = 4,
): Promise<UniversalKnowledgeSearchResult> {
  const normalized = query.trim();

  if (normalized.length < 2 || signal.aborted) {
    return { suggestions: [], failedSections: [] };
  }

  const responses = await Promise.allSettled(
    knowledgeSearchSections.map(section =>
      loadRemoteSuggestions(section, normalized, signal, limit),
    ),
  );

  if (signal.aborted) {
    return { suggestions: [], failedSections: [] };
  }

  const suggestions: KnowledgeSuggestion[] = [];
  const failedSections: KnowledgeSearchSection[] = [];

  responses.forEach((response, index) => {
    if (response.status === 'fulfilled') {
      suggestions.push(...response.value);
    } else {
      failedSections.push(knowledgeSearchSections[index]);
    }
  });

  return { suggestions, failedSections };
}
