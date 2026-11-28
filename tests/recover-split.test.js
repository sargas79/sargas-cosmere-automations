import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { checkSplit, defaultSplit, maxima, missing, rebalance, recoverTotal } from '../scripts/rules/recover-split.js';
import { clearFeatures } from '../scripts/core/feature-store.js';
import { createRegistry } from '../scripts/core/registry.js';
import { recoverSplit, resourceLimits, runRecover } from '../scripts/features/recover/recover.js';

const limits = { total: 6, healthMissing: 3, focusMissing: 5 };

test('the default split fills health first, then focus, each up to what is missing', () => {
  assert.deepEqual(defaultSplit(limits), { health: 3, focus: 3 });
  assert.deepEqual(defaultSplit({ total: 2, healthMissing: 3, focusMissing: 5 }), { health: 2, focus: 0 });
  assert.deepEqual(defaultSplit({ total: 6, healthMissing: 0, focusMissing: 5 }), { health: 0, focus: 5 });
  assert.deepEqual(defaultSplit({ total: 6, healthMissing: 1, focusMissing: 1 }), { health: 1, focus: 1 });
  assert.deepEqual(defaultSplit({ total: 6, healthMissing: 0, focusMissing: 0 }), { health: 0, focus: 0 });
});

test('rolling 6 with 3 health and 5 focus missing can be split 3/3 or any valid mix', () => {
  for (const [health, focus] of [[3, 3], [2, 4], [1, 5], [0, 5], [3, 0], [0, 0], [1, 1]]) {
    assert.equal(checkSplit(limits, { health, focus }).ok, true, `${health}/${focus}`);
  }
  assert.equal(checkSplit(limits, { health: 4, focus: 2 }).reason, 'too-much-health');
  assert.equal(checkSplit(limits, { health: 1, focus: 6 }).reason, 'too-much-focus');
  assert.equal(checkSplit(limits, { health: 3, focus: 4 }).reason, 'over-total');
  assert.equal(checkSplit(limits, { health: -1, focus: 2 }).reason, 'negative');
  assert.equal(checkSplit(limits, { health: 1.5, focus: 2 }).reason, 'not-whole');
});

test('a valid split reports what is left unused', () => {
  assert.deepEqual(checkSplit(limits, { health: 3, focus: 3 }), { ok: true, health: 3, focus: 3, wasted: 0 });
  assert.deepEqual(checkSplit(limits, { health: 0, focus: 5 }), { ok: true, health: 0, focus: 5, wasted: 1 });
});

test('changing one side makes the other take the rest of the roll, within its limit', () => {
  assert.deepEqual(rebalance(limits, 'health', 1), { health: 1, focus: 5 });
  assert.deepEqual(rebalance(limits, 'health', 3), { health: 3, focus: 3 });
  assert.deepEqual(rebalance(limits, 'health', 9), { health: 3, focus: 3 });
  assert.deepEqual(rebalance(limits, 'focus', 5), { health: 1, focus: 5 });
  assert.deepEqual(rebalance(limits, 'focus', 1), { health: 3, focus: 1 });
  assert.deepEqual(rebalance(limits, 'health', -4), { health: 0, focus: 5 });
  assert.deepEqual(maxima(limits), { health: 3, focus: 5 });
});

test('missing and the card total', () => {
  assert.equal(missing(33, 36), 3);
  assert.equal(missing(40, 36), 0);
  assert.equal(recoverTotal([6]), 6);
  assert.equal(recoverTotal([3, 4], 0.5), 3);
  assert.equal(recoverTotal([6], -1), 6);
  assert.equal(recoverTotal([6], 2), 12);
});

/* --- The feature --- */

const recoverItem = { type: 'action', system: { id: 'recover' } };
const pc = (hea, foc) => ({ name: 'Kal', uuid: 'Actor.kal', items: [recoverItem], system: { resources: { hea: { value: hea[0], max: { value: hea[1] } }, foc: { value: foc[0], max: { value: foc[1] } } } } });

beforeEach(() => {
  clearFeatures();
  globalThis.game = { i18n: { localize: (k) => k, format: (k) => k } };
  globalThis.ui = { notifications: { warn() {}, error() {} } };
});
afterEach(() => {
  clearFeatures();
  delete globalThis.game;
  delete globalThis.ui;
});

test('the limits come from the missing health and focus', () => {
  assert.deepEqual(resourceLimits(pc([33, 36], [0, 5])), { healthValue: 33, focusValue: 0, healthMissing: 3, focusMissing: 5 });
});

test('Prompt mode applies what the dialog returns, Auto applies the default split', async () => {
  const applied = [];
  const marks = [];
  const lines = [];
  const deps = (answer) => ({
    ask: async () => answer,
    apply: async (_actor, split) => applied.push(split),
    announce: (_actor, text) => lines.push(text),
    mark: (_message, value) => marks.push(value),
  });
  const actor = pc([33, 36], [0, 5]);

  assert.deepEqual(await runRecover({ actor, message: {}, total: 6, mode: 'prompt' }, deps({ health: 1, focus: 5 })), { health: 1, focus: 5 });
  assert.deepEqual(applied.at(-1), { ok: true, health: 1, focus: 5, wasted: 0 });
  assert.equal(marks.at(-1).applied, true);
  assert.equal(lines.length, 1);

  assert.deepEqual(await runRecover({ actor, message: {}, total: 6, mode: 'auto' }, deps(null)), { health: 3, focus: 3 });
  assert.equal(applied.length, 2);
});

test('closing the dialog, or an impossible split, applies nothing', async () => {
  const applied = [];
  const deps = (answer) => ({ ask: async () => answer, apply: async () => applied.push(1), announce() {}, mark() {} });
  const actor = pc([33, 36], [0, 5]);
  assert.equal(await runRecover({ actor, message: {}, total: 6, mode: 'prompt' }, deps(null)), null);
  assert.equal(await runRecover({ actor, message: {}, total: 6, mode: 'prompt' }, deps({ health: 4, focus: 2 })), null);
  assert.equal(applied.length, 0);
});

test('the apply buttons of a Recover card are cancelled and others are left alone', () => {
  const registry = createRegistry({ hooks: { on() {} }, getMode: () => 'prompt', isModuleActive: () => false, onError: (m, e) => assert.fail(`${m}: ${e}`) });
  registry.register(recoverSplit);
  const actor = pc([33, 36], [0, 5]);
  const message = (flag) => ({ id: 'm1', uuid: 'ChatMessage.m1', actorSource: actor, itemSource: recoverItem, damageRolls: [{ total: 6 }], getFlag: () => flag });
  const press = (msg, dataset) => registry.dispatch('messageInteract', [msg, { currentTarget: { dataset } }]);

  // A card whose split was already applied is refused (and the warning shown) without starting anything.
  assert.equal(press(message({ applied: true }), { action: 'apply-damage', multiplier: '1' }), false);
  // Reducing focus on a Recover card is the system's business.
  assert.equal(press(message(undefined), { action: 'reduce-focus' }), undefined);
  // A card from another action is untouched.
  const other = { ...message(undefined), itemSource: { type: 'action', system: { id: 'strike' } } };
  assert.equal(press(other, { action: 'apply-damage', multiplier: '1' }), undefined);
});
