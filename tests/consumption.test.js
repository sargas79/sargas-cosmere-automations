import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { adjustCost, applyCostMods } from '../scripts/rules/consumption.js';
import { _testing } from '../scripts/core/consumption.js';
import { registry } from '../scripts/core/registry.js';
import { clearFeatures } from '../scripts/core/feature-store.js';

const entry = (min, max, resource = 'foc', type = 'resource') => ({ type, resource, value: { min, max, actual: min } });

test('a 2 focus action costs 1 with a reduction of 1', () => {
  const entries = [entry(2, 2)];
  assert.ok(applyCostMods(entries, [{ resource: 'foc', delta: -1 }]));
  assert.deepEqual(entries[0].value, { min: 1, max: 1, actual: 1 });
});

test('costs never go below 0 and free costs are left alone', () => {
  assert.deepEqual(adjustCost({ min: 1, max: 1, actual: 1 }, -3), { min: 0, max: 0, actual: 0 });
  const free = [entry(0, 0)];
  assert.equal(applyCostMods(free, [{ resource: 'foc', delta: -1 }]), false);
});

test('a variable cost keeps its cap, and only the named resource is changed', () => {
  const entries = [entry(1, -1), entry(2, 2, 'inv'), entry(1, 1, 'uses', 'item_resource')];
  applyCostMods(entries, [{ resource: 'foc', delta: -1 }]);
  assert.deepEqual(entries[0].value, { min: 0, max: -1, actual: 0 });
  assert.equal(entries[1].value.min, 2);
  assert.equal(entries[2].value.min, 1);
});

beforeEach(() => {
  clearFeatures();
  globalThis.game = { i18n: { has: () => false, localize: (k) => k }, settings: { get: () => ({}) }, modules: { get: () => undefined } };
});
afterEach(() => {
  clearFeatures();
  delete globalThis.game;
});

test('the dialog render hook lowers the clones once and re-renders; a second render only adds the note', () => {
  registry.register({ id: 'cond.focused', group: 'conditions', match: { status: 'focused' }, consumptionMods: () => ({ resource: 'foc', delta: -1, label: 'Focused' }) });
  const actor = { items: [], effects: [], statuses: new Set(['focused']) };
  let renders = 0;
  const app = { consumeData: [entry(2, 2)], item: { actor }, render: () => { renders++; return Promise.resolve(); } };
  const element = { querySelectorAll: () => [], append() {} };
  globalThis.document = { createElement: () => ({}) };
  _testing.onRender(app, element);
  assert.equal(app.consumeData[0].value.min, 1);
  assert.equal(renders, 1);
  _testing.onRender(app, element);
  assert.equal(app.consumeData[0].value.min, 1);
  assert.equal(renders, 1);
  delete globalThis.document;
});

test('an actor that is not Focused pays the full cost', () => {
  registry.register({ id: 'cond.focused', group: 'conditions', match: { status: 'focused' }, consumptionMods: () => ({ resource: 'foc', delta: -1 }) });
  const app = { consumeData: [entry(2, 2)], item: { actor: { items: [], effects: [], statuses: new Set() } }, render: () => Promise.resolve() };
  _testing.onRender(app, { querySelectorAll: () => [], append() {} });
  assert.equal(app.consumeData[0].value.min, 2);
});

test('a cost reduction stops at its floor and leaves a cost under the floor alone', () => {
  assert.deepEqual(adjustCost({ min: 2, max: 2, actual: 2 }, -2, 1), { min: 1, max: 1, actual: 1 });
  assert.deepEqual(adjustCost({ min: 5, max: 5, actual: 5 }, -2, 1), { min: 3, max: 3, actual: 3 });
  assert.deepEqual(adjustCost({ min: 1, max: 1, actual: 1 }, -2, 1), { min: 1, max: 1, actual: 1 });
  assert.deepEqual(adjustCost({ min: 0, max: 0, actual: 0 }, -2, 1), { min: 0, max: 0, actual: 0 });
  assert.deepEqual(adjustCost({ min: 1, max: 4, actual: 1 }, -2, 1), { min: 1, max: 4, actual: 1 });
  const entries = [entry(3, 3, 'inv')];
  assert.ok(applyCostMods(entries, [{ resource: 'inv', delta: -2, floor: 1 }]));
  assert.equal(entries[0].value.min, 1);
});
