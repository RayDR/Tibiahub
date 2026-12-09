import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

async function loadTypeScriptModule(path) {
  const source = readFileSync(new URL(path, import.meta.url), 'utf8');
  const javascript = ts.transpile(source, {
    module: ts.ModuleKind.ES2022,
    target: ts.ScriptTarget.ES2022,
  });
  return import(`data:text/javascript;base64,${Buffer.from(javascript).toString('base64')}`);
}

class MemoryStorage {
  values = new Map();
  getItem(key) { return this.values.get(key) ?? null; }
  setItem(key, value) { this.values.set(key, String(value)); }
  removeItem(key) { this.values.delete(key); }
}

const sessionStorage = new MemoryStorage();
const localStorage = new MemoryStorage();
const events = [];
Object.defineProperties(globalThis, {
  sessionStorage: { configurable: true, value: sessionStorage },
  localStorage: { configurable: true, value: localStorage },
  window: { configurable: true, value: { dispatchEvent: (event) => events.push(event) } },
});

const [storage, characterState, activityScope] = await Promise.all([
  loadTypeScriptModule('../src/utils/activeCharacterStorage.ts'),
  loadTypeScriptModule('../src/context/activeCharacterState.ts'),
  loadTypeScriptModule('../src/services/activityScope.ts'),
]);

storage.setActiveCharacterIdentity(1);
const charA = { id: 11, ownership_status: 'verified', is_primary: true };
const charB = { id: 22, ownership_status: 'verified', is_primary: false };
const pending = { id: 33, ownership_status: 'pending', is_primary: false };

let state = characterState.activeCharacterReducer(characterState.initialActiveCharacterState, {
  type: 'reset',
  userId: 1,
});
state = characterState.activeCharacterReducer(state, {
  type: 'profile-loaded',
  userId: 1,
  characters: [charA, charB, pending],
  preferredCharacterId: null,
  primaryCharacterId: 11,
});
assert.equal(characterState.effectiveCharacterId(state, 1, true), 11);

state = characterState.activeCharacterReducer(state, { type: 'select', userId: 1, characterId: 22 });
storage.setPreferredCharacterId(1, 22);
storage.setActiveCharacterSessionId(22, 1);
assert.equal(storage.getActiveCharacterId(), 22);
assert.equal(storage.getPreferredCharacterId(1), 22);
assert.equal(characterState.effectiveCharacterId(
  characterState.activeCharacterReducer(state, { type: 'select', userId: 1, characterId: 33 }),
  1,
  true,
), 22, 'pending characters cannot become active');

state = characterState.activeCharacterReducer(state, { type: 'visitor', userId: 1, enabled: true });
storage.setActiveCharacterVisitorMode(1, true);
storage.setActiveCharacterSessionId(characterState.effectiveCharacterId(state, 1, true), 1);
state = characterState.activeCharacterReducer(characterState.initialActiveCharacterState, {
  type: 'reset',
  userId: 1,
  isVisitorMode: storage.getActiveCharacterVisitorMode(1),
});
assert.equal(characterState.effectiveCharacterId(state, 1, true), null, 'character to visitor clears the effective ID');
assert.equal(state.isVisitorMode, true, 'visitor mode is restored from this session for the authenticated identity');
assert.equal(storage.getActiveCharacterId(), null);
assert.equal(storage.isActiveCharacterVisitorMode(), true);
assert.equal(storage.getPreferredCharacterId(1), 22, 'visitor mode preserves the preferred character');
assert.deepEqual(events.at(-1).detail, { characterId: null, visitorMode: true });

state = characterState.activeCharacterReducer(state, {
  type: 'profile-loaded',
  userId: 1,
  characters: [charA, charB, pending],
  preferredCharacterId: storage.getPreferredCharacterId(1),
  primaryCharacterId: 11,
});
assert.equal(state.selectedCharacterId, 22, 'profile refresh preserves a still-verified selection');
assert.equal(state.isVisitorMode, true, 'profile refresh does not exit visitor mode');
assert.equal(characterState.effectiveCharacterId(state, 1, true), null);

state = characterState.activeCharacterReducer(state, { type: 'visitor', userId: 1, enabled: false });
storage.setActiveCharacterVisitorMode(1, false);
storage.setActiveCharacterSessionId(characterState.effectiveCharacterId(state, 1, true), 1);
assert.equal(characterState.effectiveCharacterId(state, 1, true), 22, 'visitor to character restores the verified selection');

state = characterState.activeCharacterReducer(state, {
  type: 'profile-loaded',
  userId: 1,
  characters: [charA, { ...charB, ownership_status: 'unverified' }, pending],
  preferredCharacterId: 22,
  primaryCharacterId: 11,
});
assert.equal(characterState.effectiveCharacterId(state, 1, true), 11, 'a no-longer-verified character is replaced by a verified fallback');

state = characterState.activeCharacterReducer(state, { type: 'reset', userId: 2 });
storage.setActiveCharacterIdentity(2);
assert.deepEqual(state.characters, [], 'changing authenticated identity does not expose the prior profile');
assert.equal(characterState.effectiveCharacterId(state, 2, true), null);
assert.equal(storage.getActiveCharacterId(), null, 'the effective bridge does not carry a character across identities');
assert.equal(characterState.isCurrentCharacterRequest(1, 2, 4, 4), false, 'late responses from a prior account are ignored');
assert.equal(characterState.isCurrentCharacterRequest(2, 2, 3, 4), false, 'out-of-order responses are ignored');
assert.equal(characterState.isCurrentCharacterRequest(2, 2, 4, 4), true);
assert.equal(characterState.activeCharacterReducer(state, {
  type: 'profile-loaded',
  userId: 1,
  characters: [charA],
  preferredCharacterId: 11,
  primaryCharacterId: 11,
}), state, 'a stale profile cannot replace the current account state');

assert.equal(characterState.isCharacterScopeCurrent(1, 11, 1, 22, false), false, 'A response cannot contaminate character B');
assert.equal(characterState.isCharacterScopeCurrent(1, 22, 1, 22, false), true, 'B response applies to B');
assert.equal(characterState.isCharacterScopeCurrent(1, 22, 1, null, true), false, 'remote results are rejected in visitor mode');
assert.equal(characterState.isCharacterScopeCurrent(1, 11, 1, 11, false), true, 'returning from visitor restores only the active verified scope');

assert.equal(activityScope.resolveActivityCharacterId(undefined, 22), 22, 'omitted scope follows the effective character');
assert.equal(activityScope.resolveActivityCharacterId(null, 22), undefined, 'explicit null intentionally requests account-wide activity');
assert.equal(activityScope.resolveActivityCharacterId(11, 22), 11, 'explicit character scope is preserved');
assert.equal(activityScope.resolveActivityCharacterId(undefined, null), undefined, 'no effective character remains unscoped');

storage.setActiveCharacterIdentity(1);
storage.setActiveCharacterSessionId(22, 1);
storage.setActiveCharacterVisitorMode(1, true);
storage.setActiveCharacterSessionId(null, 1);
storage.setActiveCharacterIdentity(null);
storage.setActiveCharacterIdentity(1);
assert.equal(storage.getActiveCharacterVisitorMode(1), true, 'session-scoped visitor mode survives an identity bridge reload');
assert.equal(storage.getActiveCharacterId(), null, 'session-restored visitor mode keeps the effective character null');
assert.equal(storage.getPreferredCharacterId(1), 22, 'session visitor mode leaves the preferred character intact');
storage.setActiveCharacterVisitorMode(1, false);
storage.setActiveCharacterSessionId(22, 1);

Object.defineProperty(globalThis, 'sessionStorage', {
  configurable: true,
  value: {
    getItem() { throw new Error('Storage unavailable'); },
    setItem() { throw new Error('Storage unavailable'); },
    removeItem() { throw new Error('Storage unavailable'); },
  },
});
storage.setActiveCharacterIdentity(1);
storage.setActiveCharacterSessionId(22, 1);
storage.setActiveCharacterVisitorMode(1, true);
assert.equal(storage.isActiveCharacterVisitorMode(), true, 'visitor mode fails closed when browser storage is unavailable');
assert.equal(storage.getActiveCharacterId(), null, 'storage failure cannot expose a stale active character');
storage.setActiveCharacterVisitorMode(1, false);
assert.equal(storage.getActiveCharacterId(), 22, 'the in-memory character bridge remains usable without session storage');

console.log('Character-scope behavior passed: verified selection, visitor isolation, profile races, progress scopes, and explicit activity scope.');
