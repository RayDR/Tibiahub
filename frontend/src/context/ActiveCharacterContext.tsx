import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import { useAuth } from './AuthContext';
import { profileApi, type CharacterIdentity } from '../services/profile';
import {
  getActiveCharacterVisitorMode,
  getPreferredCharacterId,
  setActiveCharacterIdentity,
  setActiveCharacterSessionId,
  setActiveCharacterVisitorMode,
  setPreferredCharacterId,
} from '../utils/activeCharacterStorage';
import {
  activeCharacterReducer,
  effectiveCharacterId,
  initialActiveCharacterState,
  isCurrentCharacterRequest,
  type ActiveCharacterAction,
  type ActiveCharacterState,
} from './activeCharacterState';

export { ACTIVE_CHARACTER_CHANGED_EVENT } from '../utils/activeCharacterStorage';

interface ActiveCharacterContextValue {
  characters: CharacterIdentity[];
  activeCharacter: CharacterIdentity | null;
  activeCharacterId: number | null;
  activeCharacterUserId: number | null;
  selectedCharacter: CharacterIdentity | null;
  selectedCharacterId: number | null;
  isVisitorMode: boolean;
  loading: boolean;
  error: boolean;
  selectCharacter: (characterId: number) => void;
  setVisitorMode: (enabled: boolean) => void;
  refreshCharacters: () => Promise<void>;
}

const ActiveCharacterContext = createContext<ActiveCharacterContextValue | undefined>(undefined);

function isVerified(character: CharacterIdentity | null): character is CharacterIdentity {
  return character?.ownership_status === 'verified';
}

export function ActiveCharacterProvider({ children }: { children: ReactNode }) {
  const { user, isAuthenticated, loading: authLoading } = useAuth();
  const userId = isAuthenticated && user ? user.id : null;
  setActiveCharacterIdentity(userId);
  const [characterState, dispatch] = useReducer(activeCharacterReducer, initialActiveCharacterState);
  const stateRef = useRef<ActiveCharacterState>(characterState);
  stateRef.current = characterState;
  const currentUserIdRef = useRef<number | null>(userId);
  currentUserIdRef.current = userId;
  const requestIdRef = useRef(0);
  const requestControllerRef = useRef<AbortController | null>(null);
  const [requestState, setRequestState] = useState<{ userId: number | null; loading: boolean; error: boolean }>({
    userId: null,
    loading: false,
    error: false,
  });

  const commitState = useCallback((action: ActiveCharacterAction, effectiveUserId: number | null) => {
    const next = activeCharacterReducer(stateRef.current, action);
    stateRef.current = next;
    dispatch(action);
    setActiveCharacterVisitorMode(effectiveUserId, next.isVisitorMode);
    setActiveCharacterSessionId(effectiveCharacterId(next, effectiveUserId, effectiveUserId != null), effectiveUserId);
  }, []);

  const applyProfile = useCallback((ownerId: number, profileCharacters: CharacterIdentity[], primaryId?: number) => {
    if (currentUserIdRef.current !== ownerId) return;
    const action: ActiveCharacterAction = {
      type: 'profile-loaded',
      userId: ownerId,
      characters: profileCharacters,
      preferredCharacterId: getPreferredCharacterId(ownerId),
      primaryCharacterId: primaryId ?? null,
    };
    const next = activeCharacterReducer(stateRef.current, action);
    if (next.userId !== ownerId) return;
    stateRef.current = next;
    dispatch(action);
    if (next.selectedCharacterId != null) setPreferredCharacterId(ownerId, next.selectedCharacterId);
    setActiveCharacterVisitorMode(ownerId, next.isVisitorMode);
    setActiveCharacterSessionId(effectiveCharacterId(next, ownerId, true), ownerId);
  }, []);

  const fetchProfile = useCallback(async (ownerId: number, requestId: number, signal: AbortSignal) => {
    try {
      const profile = await profileApi.me(signal);
      if (profile.id !== ownerId) throw new Error('Profile response identity did not match the authenticated user.');
      if (signal.aborted || !isCurrentCharacterRequest(ownerId, currentUserIdRef.current, requestId, requestIdRef.current)) return;
      applyProfile(ownerId, profile.character_details, profile.primary_character_id);
      setRequestState({ userId: ownerId, loading: false, error: false });
    } catch (error) {
      if (!signal.aborted && isCurrentCharacterRequest(ownerId, currentUserIdRef.current, requestId, requestIdRef.current)) {
        commitState({ type: 'profile-failed', userId: ownerId }, ownerId);
        setRequestState({ userId: ownerId, loading: false, error: true });
        console.error('Unable to refresh verified characters.', error);
      }
    }
  }, [applyProfile, commitState]);

  const startProfileRequest = useCallback((ownerId: number) => {
    requestControllerRef.current?.abort();
    const controller = new AbortController();
    requestControllerRef.current = controller;
    const requestId = ++requestIdRef.current;
    setRequestState({ userId: ownerId, loading: true, error: false });
    const promise = fetchProfile(ownerId, requestId, controller.signal);
    return { controller, promise };
  }, [fetchProfile]);

  useEffect(() => {
    if (authLoading) return undefined;
    requestControllerRef.current?.abort();
    requestControllerRef.current = null;
    const reset: ActiveCharacterAction = {
      type: 'reset',
      userId,
      isVisitorMode: userId != null && getActiveCharacterVisitorMode(userId),
    };
    stateRef.current = activeCharacterReducer(stateRef.current, reset);
    dispatch(reset);
    setActiveCharacterVisitorMode(userId, reset.isVisitorMode || false);
    setActiveCharacterSessionId(null, userId);
    setRequestState({ userId, loading: false, error: false });

    if (userId == null) return undefined;
    const { controller } = startProfileRequest(userId);
    return () => {
      controller.abort();
      if (requestControllerRef.current === controller) requestControllerRef.current = null;
    };
  }, [authLoading, startProfileRequest, userId]);

  useEffect(() => () => {
    requestControllerRef.current?.abort();
    setActiveCharacterSessionId(null, currentUserIdRef.current);
  }, []);

  const refreshCharacters = useCallback(async () => {
    if (authLoading || userId == null) {
      commitState({ type: 'reset', userId: null }, null);
      setRequestState({ userId: null, loading: false, error: false });
      return;
    }
    const { promise } = startProfileRequest(userId);
    await promise;
  }, [authLoading, commitState, startProfileRequest, userId]);

  const selectCharacter = useCallback((characterId: number) => {
    if (userId == null || stateRef.current.userId !== userId) return;
    const action: ActiveCharacterAction = { type: 'select', userId, characterId };
    const next = activeCharacterReducer(stateRef.current, action);
    if (next === stateRef.current) return;
    stateRef.current = next;
    dispatch(action);
    setPreferredCharacterId(userId, characterId);
    setActiveCharacterVisitorMode(userId, false);
    setActiveCharacterSessionId(effectiveCharacterId(next, userId, true), userId);
  }, [userId]);

  const setVisitorMode = useCallback((enabled: boolean) => {
    if (userId == null || stateRef.current.userId !== userId) return;
    const next = activeCharacterReducer(stateRef.current, { type: 'visitor', userId, enabled });
    if (next === stateRef.current) return;
    stateRef.current = next;
    dispatch({ type: 'visitor', userId, enabled });
    setActiveCharacterVisitorMode(userId, next.isVisitorMode);
    setActiveCharacterSessionId(effectiveCharacterId(next, userId, userId != null), userId);
    // When exiting visitor mode, update the preferred character
    if (!enabled && next.selectedCharacterId != null) {
      setPreferredCharacterId(userId, next.selectedCharacterId);
    }
  }, [userId]);

  const stateMatchesUser = userId != null && characterState.userId === userId;
  const characters = useMemo(
    () => stateMatchesUser ? characterState.characters : [],
    [characterState.characters, stateMatchesUser],
  );
  const selectedCharacter = stateMatchesUser
    ? characters.find((character) => character.id === characterState.selectedCharacterId) || null
    : null;
  const activeCharacter = !characterState.isVisitorMode && isVerified(selectedCharacter) ? selectedCharacter : null;
  const activeCharacterId = activeCharacter?.id ?? null;
  const isVisitorMode = userId != null && (
    stateMatchesUser
      ? characterState.isVisitorMode
      : getActiveCharacterVisitorMode(userId)
  );

  const value = useMemo<ActiveCharacterContextValue>(() => ({
    characters,
    activeCharacter,
    activeCharacterId,
    activeCharacterUserId: activeCharacter ? userId : null,
    selectedCharacter,
    selectedCharacterId: selectedCharacter?.id ?? null,
    isVisitorMode,
    loading: authLoading || (userId != null && !stateMatchesUser) || (requestState.userId === userId && requestState.loading),
    error: requestState.userId === userId && requestState.error,
    selectCharacter,
    setVisitorMode,
    refreshCharacters,
  }), [activeCharacter, activeCharacterId, authLoading, characters, isVisitorMode, refreshCharacters, requestState, selectCharacter, selectedCharacter, setVisitorMode, userId]);

  return <ActiveCharacterContext.Provider value={value}>{children}</ActiveCharacterContext.Provider>;
}

export function useActiveCharacter(): ActiveCharacterContextValue {
  const context = useContext(ActiveCharacterContext);
  if (!context) throw new Error('useActiveCharacter must be used within ActiveCharacterProvider');
  return context;
}
