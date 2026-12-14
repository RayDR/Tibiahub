import type { QuestDetail, QuestSearchResult } from '../types';

const DETAIL_FIELDS = new Set([
  'description', 'summary', 'missions', 'required_items', 'rewarded_items',
  'required_quests', 'requirements', 'locations', 'starting_npcs', 'related_npcs',
  'access_unlocks', 'relationships', 'related_creatures',
]);

const meaningfulText = (value?: string, name?: string) => {
  const normalized = value?.trim();
  return Boolean(normalized && normalized.toLocaleLowerCase() !== name?.trim().toLocaleLowerCase());
};

export function hasDetailedQuestSummary(quest: QuestSearchResult): boolean {
  return meaningfulText(quest.description, quest.name)
    || Boolean(quest.location?.trim() || quest.npc?.trim())
    || quest.supplied_fields.some((field) => DETAIL_FIELDS.has(field));
}

export function hasDetailedQuestData(quest: QuestDetail): boolean {
  return meaningfulText(quest.summary || quest.description, quest.name)
    || quest.missions.length > 0
    || quest.required_items.length > 0
    || quest.required_quests.length > 0
    || quest.requirements.length > 0
    || quest.rewarded_items.length > 0
    || Boolean(quest.rewards?.length)
    || quest.locations.length > 0
    || quest.starting_npcs.length > 0
    || quest.related_npcs.length > 0
    || quest.access_unlocks.length > 0
    || quest.related_creatures.length > 0
    || quest.relationships.some((relationship) => relationship.resolution_status === 'resolved');
}

export function questDetailCounts(quest?: QuestDetail | null) {
  return {
    missions: quest?.missions.length || 0,
    rewards: quest ? Math.max(quest.rewarded_items.length, quest.rewards?.length || 0) : 0,
    requirements: quest ? Math.max(quest.required_items.length + quest.required_quests.length, quest.requirements.length) : 0,
    locations: quest ? Math.max(quest.locations.length, quest.location?.trim() ? 1 : 0) : 0,
  };
}


/**
 * Presentation-only cleanup of known MediaWiki text fragments.
 * Never modifies canonical knowledge or interprets HTML.
 */
export function cleanQuestText(value?: string | null): string {
  if (!value) return '';

  let text = value;

  // Resolve ordinary wiki links before processing media captions.
  text = text.replace(
    /\[\[([^|[\]\n]+)(?:\|([^[\]\n]*))?\]\]/g,
    (original, target: string, label?: string) => {
      if (/^(?:File|Image|Category):/i.test(target.trim())) {
        return original;
      }

      return label?.trim() || target.trim();
    },
  );

  // Remove media references, retaining human-readable captions.
  text = text.replace(
    /\[\[(?:File|Image):([^[\]\n]+)\]\]/gi,
    (_, body: string) => {
      const options = body.split('|').slice(1);

      const captions = options
        .map(option => option.trim())
        .filter(option => option
          && !/^(?:thumb|thumbnail|frame|frameless|border|left|right|center|none)$/i.test(option)
          && !/^(?:\d+(?:x\d+)?px|upright(?:=.*)?)$/i.test(option)
          && !/^(?:alt|link|class|lang|page|start|end|thumbtime)=/i.test(option)
        );

      return captions[captions.length - 1] || '';
    },
  );

  // Categories are metadata, not quest instructions.
  text = text.replace(/\[\[Category:[^[\]\n]+\]\]/gi, '');

  // Remove paired wiki emphasis while preserving ordinary apostrophes.
  text = text
    .replace(/'''''(.+?)'''''/g, '$1')
    .replace(/'''(.+?)'''/g, '$1')
    .replace(/''(.+?)''/g, '$1');

  // Preserve readable headings and paragraph boundaries.
  text = text.replace(/^(={2,6})\s*(.*?)\s*\1\s*$/gm, '$2');

  return text
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
