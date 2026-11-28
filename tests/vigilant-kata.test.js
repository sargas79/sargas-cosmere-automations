import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { clearFeatures } from '../scripts/core/feature-store.js';
import { createRegistry, HOOK_ADAPTERS } from '../scripts/core/registry.js';
import { applyCostMods } from '../scripts/rules/consumption.js';
import { setPendingCost, takePendingCost } from '../scripts/core/stances.js';
import { vigilantStance } from '../scripts/features/stances/vigilant.js';
import { practicedKata, sceneStartOffered } from '../scripts/features/stances/practiced-kata.js';

const stanceTalent = (id) => ({ type: 'talent', name: id, system: { id, modality: 'stance' }, effects: [] });
const kata = { type: 'talent', name: 'Practiced Kata', system: { id: 'practiced-kata' }, effects: [] };

function actor(items, stance, extra = {}) {
  return {
    name: 'Kal',
    uuid: 'Actor.kal',
    items,
    effects: [],
    statuses: new Set(extra.statuses ?? []),
    system: { resources: { foc: { value: extra.focus ?? 3 } } },
    getFlag: (scope, key) => (scope === 'cosmere-rpg' && key === 'mode.stance' ? stance.value : undefined),
  };
}

const action = (id) => ({ type: 'action', system: { id } });
const dialogEntries = () => [{ type: 'resource', resource: 'foc', value: { min: 1, max: 1, actual: 1 } }];

/** Registry with a prompt recorder in every handler context. */
function makeRegistry() {
  const prompts = [];
  const registry = createRegistry({
    hooks: { on() {} },
    getMode: () => 'auto',
    isModuleActive: () => false,
    onError: (m, e) => assert.fail(`${m}: ${e}`),
    bindContext: (ctx) => {
      ctx.prompt = (options) => prompts.push(options);
    },
  });
  return { registry, prompts };
}

beforeEach(() => clearFeatures());
afterEach(() => {
  clearFeatures();
  delete globalThis.game;
  delete globalThis.ui;
});

test('in Vigilant Stance Dodge costs 1 less focus, and the full cost outside it', () => {
  const { registry } = makeRegistry();
  registry.register(vigilantStance);
  globalThis.game = { i18n: { localize: (k) => k } };
  const stance = { value: 'vigilant-stance' };
  const pc = actor([stanceTalent('vigilant-stance')], stance);

  const costOf = (item) => {
    const entries = dialogEntries();
    const mods = registry.collect('consumptionMods', pc, { item }).map((c) => c.modifier);
    applyCostMods(entries, mods);
    return entries[0].value.actual;
  };
  assert.equal(costOf(action('dodge')), 0);
  assert.equal(costOf(action('reactive_strike')), 0);
  // Other actions are unaffected.
  assert.equal(costOf(action('brace')), 1);

  stance.value = 'flamestance';
  assert.equal(costOf(action('dodge')), 1);
  stance.value = undefined;
  assert.equal(costOf(action('dodge')), 1);
});

test('Vigilant Stance reminds the player that other stances can be entered for less, only while in it', () => {
  const notes = [];
  globalThis.ui = { notifications: { info: (m) => notes.push(m) } };
  globalThis.game = { i18n: { localize: (k) => k, format: (k) => k } };
  const stance = { value: 'vigilant-stance' };
  const pc = actor([stanceTalent('vigilant-stance'), stanceTalent('flamestance')], stance);
  const pre = vigilantStance.hooks.preModeActivateItem;
  pre({ actor: pc, item: stanceTalent('flamestance') });
  assert.equal(notes.length, 1);
  pre({ actor: pc, item: stanceTalent('vigilant-stance') });
  assert.equal(notes.length, 1);
  stance.value = 'flamestance';
  pre({ actor: pc, item: stanceTalent('flamestance') });
  assert.equal(notes.length, 1);
});

test('Practiced Kata: out of combat entering costs 1 focus, and it is refused with no focus', () => {
  const warnings = [];
  globalThis.ui = { notifications: { warn: (m) => warnings.push(m) } };
  globalThis.game = { combats: [], i18n: { localize: (k) => k, format: (k) => k } };
  const pre = practicedKata.hooks.preModeActivateItem;
  const flame = stanceTalent('flamestance');

  const rich = actor([kata, flame], { value: null }, { focus: 2 });
  assert.equal(pre({ actor: rich, item: flame }), undefined);
  assert.equal(takePendingCost(rich), 1);

  const broke = actor([kata, flame], { value: null }, { focus: 0 });
  assert.equal(pre({ actor: broke, item: flame }), false);
  assert.equal(warnings.length, 1);
  assert.equal(takePendingCost(broke), 0);

  // In combat nothing is charged.
  globalThis.game.combats = [{ started: true, combatants: [{ actor: rich }] }];
  assert.equal(pre({ actor: rich, item: flame }), undefined);
  assert.equal(takePendingCost(rich), 0);
});

test('a pending cost is paid once', () => {
  const pc = { uuid: 'Actor.x' };
  setPendingCost(pc, 1);
  assert.equal(takePendingCost(pc), 1);
  assert.equal(takePendingCost(pc), 0);
  setPendingCost(pc, 1);
  setPendingCost(pc, 0);
  assert.equal(takePendingCost(pc), 0);
});

test('at combat start Practiced Kata offers Vigilant Stance unless Surprised or already in it', () => {
  const prompts = [];
  const registry = createRegistry({
    hooks: { on() {} },
    getMode: () => 'auto',
    isModuleActive: () => false,
    isActiveGM: () => true,
    onError: (m, e) => assert.fail(`${m}: ${e}`),
    bindContext: (ctx) => {
      ctx.prompt = (options) => prompts.push(options);
    },
  });
  registry.register(practicedKata);
  globalThis.game = { i18n: { localize: (k) => k, format: (k) => k } };
  const vigilant = stanceTalent('vigilant-stance');
  const calm = actor([kata, vigilant], { value: null });
  const surprised = actor([kata, vigilant], { value: null }, { statuses: ['surprised'] });
  const inIt = actor([kata, vigilant], { value: 'vigilant-stance' });

  assert.equal(sceneStartOffered(calm), true);
  assert.equal(sceneStartOffered(surprised), false);
  assert.equal(sceneStartOffered(inIt), false);

  const fire = (a) => registry.dispatch('combatStart', [{ combatants: [{ actor: a }] }]);
  fire(calm);
  assert.equal(prompts.length, 1);
  assert.equal(prompts[0].handler, 'stance.kata.vigilant');
  fire(surprised);
  fire(inIt);
  assert.equal(prompts.length, 1);
});

test('the combat start adapter lists each combatant actor once and only runs on the active GM', () => {
  const a = { name: 'A' };
  const subjects = HOOK_ADAPTERS.combatStart.subjects([{ combatants: [{ actor: a }, { actor: a }, { actor: { name: 'B' } }] }]);
  assert.equal(subjects.length, 2);
  assert.equal(HOOK_ADAPTERS.combatStart.gmOnly, true);
});
