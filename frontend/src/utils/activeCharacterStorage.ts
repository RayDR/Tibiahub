export const ACTIVE_CHARACTER_SESSION_KEY = 'tibiahub:active-character-id';
export const ACTIVE_CHARACTER_SESSION_USER_KEY = 'tibiahub:active-character-user-id';
export const ACTIVE_CHARACTER_CHANGED_EVENT = 'tibiahub:active-character-changed';

let fallbackCharacterId: number | null = null;
let hasCharacterFallback = false;
let fallbackVisitorMode: boolean | null = null;
let currentUserId: number | null = null;
let hasCurrentIdentity = false;

export function activeCharacterPreferenceKey(userId: number): string {
  return `tibiahub:user:${userId}:active-character`;
}

export function activeCharacterVisitorKey(userId: number): string {
  return `tibiahub:user:${userId}:visitor-mode`;
}

export function setActiveCharacterIdentity(userId: number | null): void {
  if (hasCurrentIdentity && currentUserId === userId) return;
  currentUserId = userId;
  hasCurrentIdentity = true;
  fallbackCharacterId = null;
  hasCharacterFallback = true;
  fallbackVisitorMode = null;
  try {
    sessionStorage.removeItem(ACTIVE_CHARACTER_SESSION_KEY);
    sessionStorage.removeItem(ACTIVE_CHARACTER_SESSION_USER_KEY);
  } catch {
    // The in-memory effective-character bridge remains fail-closed.
  }
}

export function getActiveCharacterId(): number | null {
  if (!hasCurrentIdentity || currentUserId == null) return null;
  if (isActiveCharacterVisitorMode()) return null;
  if (hasCharacterFallback) return fallbackCharacterId;
  try {
    if (Number(sessionStorage.getItem(ACTIVE_CHARACTER_SESSION_USER_KEY)) !== currentUserId) return null;
    const raw = sessionStorage.getItem(ACTIVE_CHARACTER_SESSION_KEY);
    if (!raw) return null;
    const value = Number(raw);
    return Number.isInteger(value) && value > 0 ? value : null;
  } catch {
    return fallbackCharacterId;
  }
}

export function isActiveCharacterVisitorMode(): boolean {
  if (!hasCurrentIdentity || currentUserId == null) return false;
  if (fallbackVisitorMode != null) return fallbackVisitorMode;
  try {
    return sessionStorage.getItem(activeCharacterVisitorKey(currentUserId)) === '1';
  } catch {
    return false;
  }
}

export function getActiveCharacterVisitorMode(userId: number): boolean {
  if (hasCurrentIdentity && currentUserId !== userId) return false;
  try {
    return sessionStorage.getItem(activeCharacterVisitorKey(userId)) === '1';
  } catch {
    return false;
  }
}

export function setActiveCharacterVisitorMode(userId: number | null, enabled: boolean): void {
  if (userId == null || !hasCurrentIdentity || currentUserId !== userId) return;
  fallbackVisitorMode = enabled;
  try {
    const key = activeCharacterVisitorKey(userId);
    if (enabled) sessionStorage.setItem(key, '1');
    else sessionStorage.removeItem(key);
  } catch {
    // React remains authoritative when browser storage is unavailable.
  }
}

export function setActiveCharacterSessionId(characterId: number | null, userId: number | null): void {
  if (userId == null || !hasCurrentIdentity || currentUserId !== userId) {
    fallbackCharacterId = null;
    hasCharacterFallback = true;
    return;
  }
  fallbackCharacterId = characterId;
  hasCharacterFallback = true;
  try {
    if (characterId == null) sessionStorage.removeItem(ACTIVE_CHARACTER_SESSION_KEY);
    else {
      sessionStorage.setItem(ACTIVE_CHARACTER_SESSION_KEY, String(characterId));
      sessionStorage.setItem(ACTIVE_CHARACTER_SESSION_USER_KEY, String(userId));
    }
  } catch {
    // Browser storage is an optional bridge for non-React service calls.
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(ACTIVE_CHARACTER_CHANGED_EVENT, {
      detail: { characterId: getActiveCharacterId(), visitorMode: isActiveCharacterVisitorMode() },
    }));
  }
}

export function getPreferredCharacterId(userId: number): number | null {
  try {
    const raw = localStorage.getItem(activeCharacterPreferenceKey(userId));
    if (!raw) return null;
    const value = Number(raw);
    return Number.isInteger(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

export function setPreferredCharacterId(userId: number, characterId: number | null): void {
  try {
    const key = activeCharacterPreferenceKey(userId);
    if (characterId == null) localStorage.removeItem(key);
    else localStorage.setItem(key, String(characterId));
  } catch {
    // The active character still works for the current React lifetime.
  }
}
