import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { keysToClear, normalizeState, scopesClearedBy, spendEntry, usesLeft as leftIn } from '../scripts/rules/uses.js';
import { clearUses, refundUse, spendUse, usesLeft } from '../scripts/core/uses.js';

const MOD = 'sargas-cosmere-automations';

test('a use is available until it is spent, up to the limit', () => {
  assert.equal(leftIn({}, 'opportunist'), 1);
  assert.equal(leftIn({ opportunist: { scope: 'round', count: 1 } }, 'opportunist'), 0);
  assert.equal(leftIn({ opportunist: { scope: 'round', count: 1 } }, 'opportunist', 2), 1);
  assert.equal(leftIn(undefined, 'x'), 1);
});

test('malformed stored state is ignored', () => {
  assert.deepEqual(normalizeState({ a: { scope: 'round', count: 1 }, b: { scope: 'year', count: 1 }, c: { scope: 'turn', count: 0 }, d: 5, e: null }), { a: { scope: 'round', count: 1 } });
  assert.deepEqual(normalizeState('nope'), {});
});

test('spendEntry counts up and refuses when none is left', () => {
  assert.deepEqual(spendEntry({}, 'k', 'round'), { scope: 'round', count: 1 });
  assert.equal(spendEntry({ k: { scope: 'round', count: 1 } }, 'k', 'round'), null);
  assert.deepEqual(spendEntry({ k: { scope: 'turn', count: 1 } }, 'k', 'turn', 2), { scope: 'turn', count: 2 });
  assert.equal(spendEntry({}, 'k', 'century'), null);
});

test('timing events clear the scopes they end', () => {
  assert.deepEqual(scopesClearedBy('turnStart'), ['turn']);
  assert.deepEqual(scopesClearedBy('roundStart'), ['round', 'turn']);
  assert.deepEqual(scopesClearedBy('sceneEnd'), ['round', 'turn', 'scene']);
  const state = { a: { scope: 'round', count: 1 }, b: { scope: 'scene', count: 1 }, c: { scope: 'turn', count: 1 } };
  assert.deepEqual(keysToClear(state, scopesClearedBy('roundStart')).sort(), ['a', 'c']);
  assert.deepEqual(keysToClear(state, ['scene']), ['b']);
});

/* --- On an actor --- */

let flags;
let inCombat;

beforeEach(() => {
  flags = {};
  inCombat = true;
  const actor = {
    uuid: 'Actor.spy',
    documentName: 'Actor',
    canUserModify: () => true,
    getFlag: (scope, key) => (scope === MOD ? key.split('.').reduce((o, k) => o?.[k], flags) : undefined),
    async setFlag(scope, key, value) {
      const parts = key.split('.');
      const last = parts.pop();
      parts.reduce((o, k) => (o[k] ??= {}), flags)[last] = value;
    },
  };
  globalThis.__actor = actor;
  globalThis.fromUuid = async () => actor;
  globalThis.game = {
    user: { isGM: true, id: 'gm' },
    users: { activeGM: null },
    combats: {
      *[Symbol.iterator]() {
        if (inCombat) yield { started: true, combatants: [{ actor }] };
      },
    },
  };
});
afterEach(() => {
  for (const key of ['__actor', 'fromUuid', 'game']) delete globalThis[key];
});

test('spending a use records it and refuses a second one in the same round', async () => {
  const actor = globalThis.__actor;
  assert.equal(usesLeft(actor, 'opportunist'), 1);
  assert.equal(await spendUse(actor, 'opportunist'), true);
  assert.deepEqual(flags.uses.opportunist, { scope: 'round', count: 1 });
  assert.equal(usesLeft(actor, 'opportunist'), 0);
  assert.equal(await spendUse(actor, 'opportunist'), false);
});

test('the round start gives round uses back, and a scene end gives everything back', async () => {
  const actor = globalThis.__actor;
  await spendUse(actor, 'opportunist');
  await spendUse(actor, 'scene-thing', { scope: 'scene' });
  await clearUses([actor], 'roundStart');
  assert.equal(usesLeft(actor, 'opportunist'), 1);
  assert.equal(usesLeft(actor, 'scene-thing', { scope: 'scene' }), 0);
  await clearUses([actor], 'sceneEnd');
  assert.equal(usesLeft(actor, 'scene-thing', { scope: 'scene' }), 1);
});

test('a refund gives one use back', async () => {
  const actor = globalThis.__actor;
  await spendUse(actor, 'opportunist');
  await refundUse(actor, 'opportunist');
  assert.equal(usesLeft(actor, 'opportunist'), 1);
});

test('outside a started combat round and turn uses are not limited', async () => {
  const actor = globalThis.__actor;
  inCombat = false;
  assert.equal(await spendUse(actor, 'opportunist'), true);
  assert.equal(await spendUse(actor, 'opportunist'), true);
  assert.equal(flags.uses, undefined);
  assert.equal(usesLeft(actor, 'opportunist'), 1);
  assert.equal(await spendUse(actor, 'scene-thing', { scope: 'scene' }), true);
  assert.equal(await spendUse(actor, 'scene-thing', { scope: 'scene' }), false);
});
