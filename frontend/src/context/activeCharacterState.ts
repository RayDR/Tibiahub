import type { CharacterIdentity } from '../services/profile';

export interface ActiveCharacterState {
  userId: number | null;
  characters: CharacterIdentity[];
  selectedCharacterId: number | null;
  isVisitorMode: boolean;
  preVisitorCharacterId: number | null;
}

export type ActiveCharacterAction =
  | { type: 'reset'; userId: number | null; isVisitorMode?: boolean }
  | {
    type: 'profile-loaded';
    userId: number;
    characters: CharacterIdentity[];
    preferredCharacterId: number | null;
    primaryCharacterId: number | null;
  }
  | { type: 'profile-failed'; userId: number }
  | { type: 'select'; userId: number; characterId: number }
  | { type: 'visitor'; userId: number; enabled: boolean };

export const initialActiveCharacterState: ActiveCharacterState = {
  userId: null,
  characters: [],
  selectedCharacterId: null,
  isVisitorMode: false,
  preVisitorCharacterId: null,
};

export function activeCharacterReducer(
  state: ActiveCharacterState,
  action: ActiveCharacterAction,
): ActiveCharacterState {
  if (action.type === 'reset') {
    return {
      userId: action.userId,
      characters: [],
      selectedCharacterId: null,
      isVisitorMode: action.isVisitorMode ?? false,
      preVisitorCharacterId: null,
    };
  }

  if (action.type === 'profile-loaded') {
    if (state.userId !== action.userId) return state;
    const characters = action.characters.filter((character) => character.ownership_status === 'verified');
    const currentSelection = characters.find((character) => character.id === state.selectedCharacterId);
    const preferred = characters.find((character) => character.id === action.preferredCharacterId)
      || characters.find((character) => character.id === action.primaryCharacterId)
      || characters.find((character) => character.is_primary)
      || characters[0]
      || null;

    return {
      ...state,
      characters,
      selectedCharacterId: currentSelection?.id ?? preferred?.id ?? null,
      preVisitorCharacterId: state.preVisitorCharacterId, // Preserve this across profile loads
    };
  }

  if (state.userId !== action.userId) return state;

  if (action.type === 'profile-failed') {
    return { ...state, characters: [], selectedCharacterId: null };
  }

  if (action.type === 'select') {
    if (!state.characters.some((character) => character.id === action.characterId)) return state;
    return { ...state, selectedCharacterId: action.characterId, isVisitorMode: false, preVisitorCharacterId: null };
  }

  // visitor mode toggle
  if (action.type === 'visitor') {
    if (action.enabled && !state.isVisitorMode) {
      // Entering visitor mode: save the current character
      return { ...state, isVisitorMode: true, preVisitorCharacterId: state.selectedCharacterId };
    } else if (!action.enabled && state.isVisitorMode) {
      // Exiting visitor mode: restore the saved character
      const restoreTo = state.preVisitorCharacterId || state.selectedCharacterId;
      return { ...state, isVisitorMode: false, selectedCharacterId: restoreTo, preVisitorCharacterId: null };
    }
  }

  return { ...state, isVisitorMode: action.enabled };
}

export function effectiveCharacterId(
  state: ActiveCharacterState,
  currentUserId: number | null,
  isAuthenticated: boolean,
): number | null {
  if (!isAuthenticated || currentUserId == null || state.userId !== currentUserId || state.isVisitorMode) return null;
  return state.characters.some((character) => (
    character.id === state.selectedCharacterId && character.ownership_status === 'verified'
  )) ? state.selectedCharacterId : null;
}

export function isCurrentCharacterRequest(
  requestUserId: number,
  currentUserId: number | null,
  requestId: number,
  currentRequestId: number,
): boolean {
  return requestUserId === currentUserId && requestId === currentRequestId;
}

export function isCharacterScopeCurrent(
  requestUserId: number,
  requestCharacterId: number,
  currentUserId: number | null,
  currentCharacterId: number | null,
  isVisitorMode: boolean,
): boolean {
  return !isVisitorMode
    && requestUserId === currentUserId
    && requestCharacterId === currentCharacterId;
}
