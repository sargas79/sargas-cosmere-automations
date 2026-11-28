import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { clearFeatures } from '../scripts/core/feature-store.js';
import { createRegistry } from '../scripts/core/registry.js';
import { add } from '../scripts/rules/effect-changes.js';
import { END_STANCE_ID, activeStanceId, checkStanceEntry, coveredKeys, dropCovered, firstTime, offerSceneStart } from '../scripts/rules/stances.js';
import { defineStance, stanceFramework } from '../scripts/features/stances/framework.js';

const talent = (id) => ({ type: 'talent', name: id, system: { id, modality: 'stance' }, effects: [] });
const kata = { type: 'talent', name: 'Practiced Kata', system: { id: 'practiced-kata' }, effects: [] };

/** An actor stand-in: items, and the stance flag. */
function actor(items, stance) {
  return {
    name: 'Kal',
    uuid: 'Actor.kal',
    items,
    effects: [],
    statuses: new Set(),
    getFlag: (scope, key) => (scope === 'cosmere-rpg' && key === 'mode.stance' ? stance.value : undefined),
  };
}

function makeRegistry() {
  return createRegistry({ hooks: { on() {} }, getMode: () => 'auto', isModuleActive: () => false, onError: (m, e) => assert.fail(`${m}: ${e}`) });
}

const vine = () =>
  defineStance({
    stance: 'vinestance',
    effects: () => [{ key: 'defense', name: 'Vinestance', changes: [add('system.defenses.phy.bonus', 1), add('system.defenses.cog.bonus', 1)] }],
  });
const stone = () => defineStance({ stance: 'stonestance', effects: () => [{ key: 'deflect', name: 'Stonestance', changes: [add('system.deflect.bonus', 1)] }] });

beforeEach(() => clearFeatures());
afterEach(() => clearFeatures());

test('the active stance is the flag value, and the End Stance marker means none', () => {
  assert.equal(activeStanceId('vinestance'), 'vinestance');
  assert.equal(activeStanceId(END_STANCE_ID), null);
  assert.equal(activeStanceId(undefined), null);
  assert.equal(activeStanceId(''), null);
});

test('switching stances removes the old stance effects and applies the new one in the same pass', () => {
  const registry = makeRegistry();
  registry.register(vine());
  registry.register(stone());
  const stance = { value: 'vinestance' };
  const pc = actor([talent('vinestance'), talent('stonestance')], stance);
  const wanted = () => Object.fromEntries(registry.effectsFor(pc).map(({ feature, specs }) => [feature.id, specs.map((s) => s.changes.map((c) => c.key))]));

  assert.deepEqual(wanted(), {
    'stance.vinestance': [['system.defenses.phy.bonus', 'system.defenses.cog.bonus']],
    'stance.stonestance': [],
  });
  stance.value = 'stonestance';
  assert.deepEqual(wanted(), { 'stance.vinestance': [], 'stance.stonestance': [['system.deflect.bonus']] });
  stance.value = END_STANCE_ID;
  assert.deepEqual(wanted(), { 'stance.vinestance': [], 'stance.stonestance': [] });
});

test('a stance the character does not know contributes nothing even if the flag names it', () => {
  const registry = makeRegistry();
  registry.register(vine());
  const pc = actor([talent('stonestance')], { value: 'vinestance' });
  assert.deepEqual(registry.effectsFor(pc).map((e) => e.specs), [[]]);
});

test('changes the stance item already provides are not applied a second time', () => {
  const registry = makeRegistry();
  registry.register(vine());
  const granted = { ...talent('vinestance'), type: 'action', effects: [{ transfer: true, disabled: true, changes: [{ key: 'system.defenses.cog.bonus' }] }] };
  const pc = actor([talent('vinestance'), granted], { value: 'vinestance' });
  const [{ specs }] = registry.effectsFor(pc);
  assert.deepEqual(specs.map((s) => s.changes.map((c) => c.key)), [['system.defenses.phy.bonus']]);

  // An effect on another stance covers nothing.
  const other = { ...talent('stonestance'), effects: [{ transfer: true, changes: [{ key: 'system.defenses.phy.bonus' }] }] };
  const pc2 = actor([talent('vinestance'), other], { value: 'vinestance' });
  assert.equal(registry.effectsFor(pc2)[0].specs[0].changes.length, 2);
});

test('coveredKeys and dropCovered', () => {
  assert.deepEqual([...coveredKeys([{ changes: [{ key: 'a' }] }, { transfer: false, changes: [{ key: 'b' }] }])], ['a']);
  const specs = [{ changes: [{ key: 'a' }] }, { changes: [{ key: 'a' }, { key: 'c' }] }, { changes: [] }];
  assert.deepEqual(dropCovered(specs, new Set(['a'])), [{ changes: [{ key: 'c' }] }, { changes: [] }]);
});

test('roll modifiers and cost changes only count while the stance is active', () => {
  const registry = makeRegistry();
  registry.register(
    defineStance({
      stance: 'flamestance',
      rollMods: () => ({ advantage: true }),
      consumptionMods: () => ({ resource: 'foc', delta: -1 }),
    }),
  );
  const stance = { value: 'flamestance' };
  const pc = actor([talent('flamestance')], stance);
  assert.equal(registry.collect('rollMods', pc).length, 1);
  assert.equal(registry.collect('consumptionMods', pc).length, 1);
  stance.value = undefined;
  assert.equal(registry.collect('rollMods', pc).length, 0);
  assert.equal(registry.collect('consumptionMods', pc).length, 0);
});

test('entering a stance: free in combat, refused outside it without Practiced Kata, 1 focus with it', () => {
  assert.deepEqual(checkStanceEntry({ inCombat: true, hasPracticedKata: false, focus: 0 }), { allowed: true, cost: 0 });
  assert.deepEqual(checkStanceEntry({ inCombat: false, hasPracticedKata: false, focus: 5 }), { allowed: false, reason: 'no-kata' });
  assert.deepEqual(checkStanceEntry({ inCombat: false, hasPracticedKata: true, focus: 2 }), { allowed: true, cost: 1 });
  assert.deepEqual(checkStanceEntry({ inCombat: false, hasPracticedKata: true, focus: 0 }), { allowed: false, reason: 'no-focus' });
  assert.deepEqual(checkStanceEntry({ inCombat: false, hasPracticedKata: true, focus: 0, freeEntry: true }), { allowed: true, cost: 0 });
  assert.deepEqual(checkStanceEntry({ inCombat: false, hasPracticedKata: false, focus: 0, stanceId: END_STANCE_ID }), { allowed: true, cost: 0 });
});

test('the scene-start offer needs Vigilant Stance, not being Surprised, and not already being in it', () => {
  assert.equal(offerSceneStart({ surprised: false, hasVigilantStance: true, activeStance: null }), true);
  assert.equal(offerSceneStart({ surprised: true, hasVigilantStance: true, activeStance: null }), false);
  assert.equal(offerSceneStart({ surprised: false, hasVigilantStance: false, activeStance: null }), false);
  assert.equal(offerSceneStart({ surprised: false, hasVigilantStance: true, activeStance: 'vigilant-stance' }), false);
});

test('firstTime reports each attack and target once per stance', () => {
  const seen = new Set();
  assert.equal(firstTime(seen, { messageId: 'm1', targetUuid: 't1', stanceId: 'ironstance' }), true);
  assert.equal(firstTime(seen, { messageId: 'm1', targetUuid: 't1', stanceId: 'ironstance' }), false);
  assert.equal(firstTime(seen, { messageId: 'm1', targetUuid: 't1', stanceId: 'vinestance' }), true);
});

test('the framework refuses a stance out of combat without Practiced Kata and lets it through with it', () => {
  const warnings = [];
  globalThis.ui = { notifications: { warn: (m) => warnings.push(m) } };
  globalThis.game = { combats: [], i18n: { localize: (k) => k, format: (k) => k } };
  try {
    const pc = actor([talent('vinestance')], { value: null });
    const item = talent('vinestance');
    const pre = stanceFramework.hooks.preModeActivateItem;
    assert.equal(pre({ actor: pc, item }), false);
    assert.equal(warnings.length, 1);

    const withKata = actor([talent('vinestance'), kata], { value: null });
    assert.equal(pre({ actor: withKata, item }), undefined);

    // In a started combat it is always fine.
    globalThis.game.combats = [{ started: true, combatants: [{ actor: pc }] }];
    assert.equal(pre({ actor: pc, item }), undefined);

    // The End Stance action is never refused.
    globalThis.game.combats = [];
    assert.equal(pre({ actor: pc, item: { system: { id: END_STANCE_ID, modality: 'stance' } } }), undefined);
  } finally {
    delete globalThis.ui;
    delete globalThis.game;
  }
});
