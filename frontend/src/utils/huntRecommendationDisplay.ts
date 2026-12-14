interface ZoneLevels {
  min_level?: number | null;
  max_level?: number | null;
}

function validLevel(value?: number | null): value is number {
  return typeof value === 'number'
    && Number.isInteger(value)
    && value > 0;
}

export function formatRecommendationLevel(
  zone: ZoneLevels,
): string | null {
  const min = validLevel(zone.min_level) ? zone.min_level : null;
  const max = validLevel(zone.max_level) ? zone.max_level : null;

  if (min !== null && max !== null) {
    if (max < min) return null;
    return min === max ? `Lv. ${min}` : `Lv. ${min}–${max}`;
  }

  if (min !== null) return `Lv. ${min}+`;
  if (max !== null) return `Lv. ≤${max}`;

  return null;
}

export function recommendationRisk(
  value?: string | null,
): 'low' | 'medium' | 'high' | 'unknown' {
  const normalized = String(value || '').trim().toLowerCase();

  if (/\b(hard|high|deadly|extreme|challenging|dangerous)\b/.test(normalized)) return 'high';
  if (/\b(low|easy|safe|beginner|trivial)\b/.test(normalized)) return 'low';
  if (/\b(medium|moderate|normal)\b/.test(normalized)) return 'medium';

  return 'unknown';
}
