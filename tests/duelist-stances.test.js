import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { clearFeatures } from '../scripts/core/feature-store.js';
import { createRegistry } from '../scripts/core/registry.js';
import { combineModifiers } from '../scripts/rules/roll-mods.js';
import { flamestance, ironstance, vinestance } from '../scripts/features/stances/duelist.js';

const talent = (id) => ({ type: 'talent', name: id, system: { id, modality: 'stance' }, effects: [] });

function actor(stances, active) {
  const state = { active };
  return {
    state,
    name: 'Kal',
    uuid: 'Actor.kal',
    items: stances.map(talent),
    effects: [],
    statuses: new Set(),
    getFlag: (scope, key) => (scope === 'cosmere-rpg' && key === 'mode.stance' ? state.active : undefined),
  };
}

function setup() {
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
  for (const feature of [flamestance, ironstance, vinestance]) registry.register(feature);
  return { registry, prompts };
}

const mods = (registry, pc, test) => registry.collect('rollMods', pc, test).map((c) => c.modifier);
const melee = { system: { attack: { type: 'melee' } } };
const ranged = { system: { attack: { type: 'ranged' } } };
let nextMessage = 0;
const resolved = (registry, target, outcome, item = melee, attackerName = 'Orc') =>
  registry.dispatch('attackResolvedAsTarget', [{ attacker: { name: attackerName, uuid: 'Actor.orc' }, target, outcome, item, message: { id: `m${nextMessage++}` } }]);

beforeEach(() => {
  clearFeatures();
  globalThis.game = { i18n: { localize: (k) => k, format: (k) => k } };
});
afterEach(() => {
  clearFeatures();
  delete globalThis.game;
});

test('Flamestance gives advantage on Intimidation only while it is the active stance', () => {
  const { registry } = setup();
  const pc = actor(['flamestance', 'ironstance'], 'flamestance');
  assert.deepEqual(mods(registry, pc, { skillId: 'inm' }), [{ advantage: true, label: 'SARGAS_CA.Stances.Flamestance.RollLabel' }]);
  assert.equal(mods(registry, pc, { skillId: 'ins' }).length, 0);
  pc.state.active = 'ironstance';
  assert.equal(mods(registry, pc, { skillId: 'inm' }).length, 0);
  assert.equal(combineModifiers(mods(registry, pc, { skillId: 'ins' }).map((modifier) => ({ featureId: 'x', featureLabel: 'x', modifier }))).advantageMode, 'advantage');
});

test('Ironstance prompts a Reactive Strike when a melee attacker misses or grazes, not on a hit', () => {
  const { registry, prompts } = setup();
  const pc = actor(['ironstance'], 'ironstance');
  resolved(registry, pc, 'hit');
  assert.equal(prompts.length, 0);
  resolved(registry, pc, 'miss');
  assert.equal(prompts.length, 1);
  assert.equal(prompts[0].handler, 'stance.ironstance.reactiveStrike');
  assert.deepEqual(prompts[0].data, { attackerUuid: 'Actor.orc' });
  resolved(registry, pc, 'graze');
  assert.equal(prompts.length, 2);
});

test('Ironstance ignores ranged attacks, other stances and the same attack twice', () => {
  const { registry, prompts } = setup();
  const pc = actor(['ironstance', 'vinestance'], 'ironstance');
  resolved(registry, pc, 'miss', ranged);
  assert.equal(prompts.length, 0);

  // A miss that is later grazed is one attack: one prompt.
  const message = { id: 'same' };
  const payload = { attacker: { name: 'Orc', uuid: 'Actor.orc' }, target: pc, item: melee, message };
  registry.dispatch('attackResolvedAsTarget', [{ ...payload, outcome: 'miss' }]);
  registry.dispatch('attackResolvedAsTarget', [{ ...payload, outcome: 'graze' }]);
  assert.equal(prompts.length, 1);

  pc.state.active = 'vinestance';
  resolved(registry, pc, 'miss');
  assert.equal(prompts.length, 1);
});

test('Vinestance prompts the Athletics response after a melee hit or graze, not a miss', () => {
  const { registry, prompts } = setup();
  const pc = actor(['vinestance'], 'vinestance');
  resolved(registry, pc, 'miss');
  assert.equal(prompts.length, 0);
  resolved(registry, pc, 'hit');
  resolved(registry, pc, 'graze');
  assert.deepEqual(prompts.map((p) => p.handler), ['stance.vinestance.athletics', 'stance.vinestance.athletics']);
  resolved(registry, pc, 'hit', ranged);
  assert.equal(prompts.length, 2);
  pc.state.active = null;
  resolved(registry, pc, 'hit');
  assert.equal(prompts.length, 2);
});

test('Vinestance adds 1 to Physical and Cognitive defense only while active', () => {
  const { registry } = setup();
  const pc = actor(['vinestance'], 'vinestance');
  const wanted = () => registry.effectsFor(pc).find((e) => e.feature.id === 'stance.vinestance').specs;
  assert.deepEqual(wanted()[0].changes.map((c) => [c.key, c.value]), [
    ['system.defenses.phy.bonus', '1'],
    ['system.defenses.cog.bonus', '1'],
  ]);
  pc.state.active = 'flamestance';
  assert.deepEqual(wanted(), []);
});
