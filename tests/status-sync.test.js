import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clearFeatures } from '../scripts/core/feature-store.js';
import { createRegistry } from '../scripts/core/registry.js';

test('effectsFor asks only features that apply and returns empty specs for the others, so leftovers are cleaned', () => {
  clearFeatures();
  const modes = {};
  const registry = createRegistry({ hooks: { on() {} }, getMode: (id) => modes[id] ?? 'auto', isModuleActive: () => false, onError() {} });
  registry.register({ id: 'cond.x', group: 'conditions', match: { status: 'x' }, effects: (ctx) => [{ key: 'k', name: ctx.actor.name }] });
  const on = { name: 'A', items: [], effects: [], statuses: new Set(['x']) };
  const off = { name: 'B', items: [], effects: [], statuses: new Set() };
  assert.deepEqual(registry.effectsFor(on).map((e) => e.specs), [[{ key: 'k', name: 'A' }]]);
  assert.deepEqual(registry.effectsFor(off).map((e) => e.specs), [[]]);
  modes['cond.x'] = 'off';
  assert.deepEqual(registry.effectsFor(on).map((e) => e.specs), [[]]);
  clearFeatures();
});
