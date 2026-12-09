import api from './api';
import { getActiveCharacterId, isActiveCharacterVisitorMode } from '../utils/activeCharacterStorage';
import { resolveActivityCharacterId } from './activityScope';

export type UserActivityType =
  | 'search'
  | 'view_creature'
  | 'view_boss'
  | 'view_item'
  | 'view_quest'
  | 'view_zone'
  | 'hunt_search';

export interface UserActivityEntry {
  id: number;
  character_id?: number | null;
  activity_type: UserActivityType | string;
  entity_type?: string | null;
  entity_id?: string | null;
  query?: string | null;
  metadata?: Record<string, any> | null;
  created_at: string;
}

interface ActivityCreatePayload {
  activity_type: UserActivityType | string;
  character_id?: number | null;
  entity_type?: string;
  entity_id?: string;
  query?: string;
  metadata?: Record<string, any>;
}

function scopedCharacterId(explicit?: number | null): number | undefined {
  return resolveActivityCharacterId(explicit, getActiveCharacterId());
}

function assertNotVisitorMode(operation: string): void {
  if (isActiveCharacterVisitorMode()) {
    throw new Error(`Personal activity ${operation} is unavailable in visitor mode.`);
  }
}

export const activityApi = {
  async getMine(limit: number = 40, signal?: AbortSignal, characterId?: number | null): Promise<UserActivityEntry[]> {
    assertNotVisitorMode('cannot be read');
    const scoped = scopedCharacterId(characterId);
    const response = await api.get('/me/activity', {
      params: { limit, ...(scoped ? { character_id: scoped } : {}) },
      signal,
    });
    return response.data;
  },

  async clearMine(characterId?: number | null): Promise<{ status: string; deleted: number }> {
    assertNotVisitorMode('cannot be cleared');
    const scoped = scopedCharacterId(characterId);
    const response = await api.delete('/me/activity', {
      params: scoped ? { character_id: scoped } : undefined,
    });
    return response.data;
  },

  async record(payload: ActivityCreatePayload): Promise<UserActivityEntry> {
    assertNotVisitorMode('cannot be recorded');
    const characterId = scopedCharacterId(payload.character_id);
    const response = await api.post('/me/activity', {
      ...payload,
      ...(characterId ? { character_id: characterId } : {}),
    });
    return response.data;
  },
};
