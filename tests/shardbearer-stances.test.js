import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { clearFeatures } from '../scripts/core/feature-store.js';
import { createRegistry } from '../scripts/core/registry.js';
import { bloodstanceMod } from '../scripts/rules/stances.js';
import { combineModifiers } from '../scripts/rules/roll-mods.js';
import { bloodstance, stonestance, windstance } from '../scripts/features/stances/shardbearer.js';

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
  const registry = createRegistry({ hooks: { on() {} }, getMode: () => 'auto', isModuleActive: () => false, onError: (m, e) => assert.fail(`${m}: ${e}`) });
  for (const feature of [stonestance, windstance, bloodstance]) registry.register(feature);
  return registry;
}

const mods = (registry, pc, test) => registry.collect('rollMods', pc, test).map((c) => c.modifier);
const changes = (registry, pc, id) => registry.effectsFor(pc).find((e) => e.feature.id === id).specs.flatMap((s) => s.changes.map((c) => [c.key, c.value]));

beforeEach(() => {
  clearFeatures();
  globalThis.game = { i18n: { localize: (k) => k, format: (k) => k } };
});
afterEach(() => {
  clearFeatures();
  delete globalThis.game;
});

test('Stonestance adds 1 to deflect only while active', () => {
  const registry = setup();
  const pc = actor(['stonestance', 'windstance'], 'stonestance');
  assert.deepEqual(changes(registry, pc, 'stance.stonestance'), [['system.deflect.bonus', '1']]);
  pc.state.active = 'windstance';
  assert.deepEqual(changes(registry, pc, 'stance.stonestance'), []);
});

test('Windstance gives advantage on Agility tests only', () => {
  const registry = setup();
  const pc = actor(['windstance'], 'windstance');
  assert.equal(mods(registry, pc, { skillId: 'agi' }).length, 1);
  assert.equal(mods(registry, pc, { skillId: 'ath' }).length, 0);
  pc.state.active = null;
  assert.equal(mods(registry, pc, { skillId: 'agi' }).length, 0);
});

test('Bloodstance lowers all three defenses by 2 while active', () => {
  const registry = setup();
  const pc = actor(['bloodstance'], 'bloodstance');
  assert.deepEqual(changes(registry, pc, 'stance.bloodstance'), [
    ['system.defenses.phy.bonus', '-2'],
    ['system.defenses.cog.bonus', '-2'],
    ['system.defenses.spi.bonus', '-2'],
  ]);
  pc.state.active = 'end-stance';
  assert.deepEqual(changes(registry, pc, 'stance.bloodstance'), []);
});

test('Bloodstance widens the Opportunity range by 2 on attacks and physical tests only', () => {
  const registry = setup();
  const pc = actor(['bloodstance'], 'bloodstance');
  const opportunity = (test) => combineModifiers(mods(registry, pc, test).map((modifier) => ({ featureId: 'x', featureLabel: 'x', modifier }))).opportunity;
  assert.equal(opportunity({ isAttack: true, attributeId: 'int' }), 18);
  assert.equal(opportunity({ isAttack: false, attributeId: 'str' }), 18);
  assert.equal(opportunity({ isAttack: false, attributeId: 'spd' }), 18);
  assert.equal(opportunity({ isAttack: false, attributeId: 'wil' }), undefined);
  assert.equal(opportunity({ isAttack: false, attributeId: null }), undefined);
  // An attack with a physical attribute widens once, not twice.
  assert.equal(opportunity({ isAttack: true, attributeId: 'str' }), 18);
  pc.state.active = 'windstance';
  assert.equal(opportunity({ isAttack: true, attributeId: 'str' }), undefined);
});

test('bloodstanceMod is a plain modifier', () => {
  assert.deepEqual(bloodstanceMod({ isAttack: true }, 'B'), { opportunity: 2, label: 'B' });
  assert.equal(bloodstanceMod({ isAttack: false, attributeId: 'awa' }, 'B'), null);
});
