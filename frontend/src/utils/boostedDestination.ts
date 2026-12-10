import type { BoostedCreatureProjection } from '../types';

export function getBoostedDestination(
  option: { to: string },
  current: BoostedCreatureProjection | undefined,
): string {
  if (
    current
    && current.resolution_state === 'resolved'
    && current.slug
  ) {
    return `/creatures/${encodeURIComponent(current.slug)}`;
  }
  return option.to;
}
