import { test } from 'node:test';
import assert from 'node:assert/strict';
import { perSceneRefill } from '../scripts/rules/scene-uses.js';
import { resetPerSceneUses } from '../scripts/core/scene-uses.js';
import { resetUses } from '../scripts/features/recover/reset-uses.js';

const spent = { resources: { uses: { value: 0, max: 1, recharge: 'per_scene' }, charges: null, ammo: null } };

test('a spent per-scene resource is refilled to its maximum', () => {
  assert.deepEqual(perSceneRefill(spent), { 'system.resources.uses.value': 1 });
  assert.deepEqual(perSceneRefill({ resources: { uses: { value: 1, max: 3, recharge: 'per_scene' } } }), { 'system.resources.uses.value': 3 });
});

test('full resources, other recharge types and items without resources are left alone', () => {
  assert.deepEqual(perSceneRefill({ resources: { uses: { value: 1, max: 1, recharge: 'per_scene' } } }), {});
  assert.deepEqual(perSceneRefill({ resources: { uses: { value: 0, max: 1, recharge: null } } }), {});
  assert.deepEqual(perSceneRefill({ resources: { uses: { value: 0, max: 1, recharge: 'none' } } }), {});
  assert.deepEqual(perSceneRefill({}), {});
  assert.deepEqual(perSceneRefill(undefined), {});
});

test('older item data that kept the uses under activation is refilled too', () => {
  assert.deepEqual(perSceneRefill({ activation: { uses: { value: 0, max: 2, recharge: 'per_scene' } } }), { 'system.activation.uses.value': 2 });
});

const item = (name, system) => ({ name, system, updates: [], update(changes) { this.updates.push(changes); return Promise.resolve(); } });

test('resetPerSceneUses refills Recover and any other per-scene item, and counts them', async () => {
  const recover = item('Recover', spent);
  const other = item('Second Wind', { resources: { uses: { value: 0, max: 2, recharge: 'per_scene' } } });
  const sword = item('Sword', {});
  const actor = { items: [recover, other, sword] };
  assert.equal(await resetPerSceneUses(actor), 2);
  assert.deepEqual(recover.updates, [{ 'system.resources.uses.value': 1 }]);
  assert.deepEqual(other.updates, [{ 'system.resources.uses.value': 2 }]);
  assert.deepEqual(sword.updates, []);
});

test('at scene end every actor of the scene is reset, and the feature does nothing off the active GM', async () => {
  const gm = { id: 'gm' };
  const notices = [];
  globalThis.game = { user: gm, users: { activeGM: gm }, i18n: { format: (k) => k } };
  globalThis.ui = { notifications: { info: (m) => notices.push(m) } };
  try {
    const recover = item('Recover', spent);
    resetUses.hooks.sceneEnd({ actor: { name: 'Kal', items: [recover] } });
    await new Promise((resolve) => setTimeout(resolve, 5));
    assert.equal(recover.updates.length, 1);
    assert.equal(notices.length, 1);

    const again = item('Recover', spent);
    globalThis.game.users.activeGM = { id: 'other' };
    resetUses.hooks.sceneEnd({ actor: { name: 'Kal', items: [again] } });
    await new Promise((resolve) => setTimeout(resolve, 5));
    assert.equal(again.updates.length, 0);
  } finally {
    delete globalThis.game;
    delete globalThis.ui;
  }
});
