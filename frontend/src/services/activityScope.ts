export function resolveActivityCharacterId(
  explicitCharacterId: number | null | undefined,
  effectiveCharacterId: number | null,
): number | undefined {
  const characterId = explicitCharacterId === undefined
    ? effectiveCharacterId
    : explicitCharacterId;
  return characterId == null ? undefined : characterId;
}
