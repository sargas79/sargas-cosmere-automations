import { test } from 'node:test';
import assert from 'node:assert/strict';
import { afterHealing, fallsUnconscious, healthOnWaking, isHealing } from '../scripts/rules/unconscious.js';
import { createRegistry } from '../scripts/core/registry.js';
import { clearFeatures } from '../scripts/core/feature-store.js';

test('a character at 0 health falls Unconscious once', () => {
  assert.ok(fallsUnconscious({ health: 0, alreadyUnconscious: false }));
  assert.ok(!fallsUnconscious({ health: 0, alreadyUnconscious: true }));
  assert.ok(!fallsUnconscious({ health: 3, alreadyUnconscious: false }));
});

test('healing is a negative net damage', () => {
  assert.ok(isHealing({ calculated: -4 }));
  assert.ok(!isHealing({ calculated: 4 }));
  assert.ok(!isHealing(null));
});

test('waking at 0 health restores 1; with health left nothing changes', () => {
  assert.equal(healthOnWaking(0), 1);
  assert.equal(healthOnWaking(5), null);
});

test('a healed adversary wakes, a healed player character is offered the choice', () => {
  assert.equal(afterHealing({ type: 'adversary', health: 1, unconscious: true }), 'wake');
  assert.equal(afterHealing({ type: 'character', health: 2, unconscious: true }), 'offer');
  assert.equal(afterHealing({ type: 'character', health: 0, unconscious: true }), 'none');
  assert.equal(afterHealing({ type: 'character', health: 5, unconscious: false }), 'none');
});

test('a status hook that only the active GM handles is ignored on other clients and runs once per status on the GM', () => {
  clearFeatures();
  const listeners = {};
  const hooks = { on: (event, fn) => { (listeners[event] ??= []).push(fn); } };
  const seen = [];
  let gm = false;
  const registry = createRegistry({ hooks, getMode: () => 'auto', isModuleActive: () => false, isActiveGM: () => gm, onError() {} });
  registry.register({ id: 'cond.u', group: 'conditions', hooks: { statusApplied: (c) => seen.push(c.status) } });
  const actor = { documentName: 'Actor', items: [], statuses: new Set(), effects: [] };
  const effect = { parent: actor, statuses: new Set(['unconscious', 'prone']) };
  listeners['createActiveEffect'][0](effect);
  assert.deepEqual(seen, []);
  gm = true;
  listeners['createActiveEffect'][0](effect);
  assert.deepEqual(seen, ['unconscious', 'prone']);
  clearFeatures();
});

test('a preUpdateCombatant handler can cancel a turn speed change', () => {
  clearFeatures();
  const listeners = {};
  const hooks = { on: (event, fn) => { (listeners[event] ??= []).push(fn); } };
  const registry = createRegistry({ hooks, getMode: () => 'auto', isModuleActive: () => false, onError() {} });
  registry.register({ id: 'cond.block', group: 'conditions', hooks: { preUpdateCombatant: () => false } });
  const combatant = { actor: { items: [], statuses: new Set(), effects: [] } };
  assert.equal(listeners['preUpdateCombatant'][0](combatant, { flags: {} }, {}, 'u'), false);
  clearFeatures();
});
