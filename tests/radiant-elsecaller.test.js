import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { PEERING_TOGGLE, perspicacityMod } from '../scripts/rules/elsecaller.js';
import { combineModifiers } from '../scripts/rules/roll-mods.js';
import { clearFeatures } from '../scripts/core/feature-store.js';
import { registry } from '../scripts/core/registry.js';
import { _testing } from '../scripts/core/reaction-defense.js';
import { elsecallersPerspicacity } from '../scripts/features/radiant/elsecaller/elsecallers-perspicacity.js';
import { installWorld, worldActor } from './helpers/envoy.js';
import { uninstallGame } from './helpers/talents.js';

const labels = { label: 'Perspicacity', peeringLabel: 'Peering' };

test('advantage on Deduction and on reaction tests needs 1 Investiture', () => {
  assert.deepEqual(perspicacityMod({ investiture: 1, skillId: 'ded' }, labels), { advantage: true, label: 'Perspicacity' });
  assert.deepEqual(perspicacityMod({ investiture: 3, skillId: 'ath', reaction: true }, labels), { advantage: true, label: 'Perspicacity' });
  assert.equal(perspicacityMod({ investiture: 0, skillId: 'ded' }, labels), null);
  assert.equal(perspicacityMod({ investiture: 2, skillId: 'ath' }, labels), null);
});

test('Transformation and Transportation tests get it only through the dialog switch', () => {
  const mod = perspicacityMod({ investiture: 2, skillId: 'trp' }, labels);
  assert.equal(mod.optional.id, PEERING_TOGGLE);
  assert.equal(mod.optional.defaultOff, true);
  const entry = { featureId: 'f', featureLabel: 'F', modifier: mod };
  assert.equal(combineModifiers([entry]).advantageMode, 'none');
  assert.equal(combineModifiers([entry], {}, { enabled: [PEERING_TOGGLE] }).advantageMode, 'advantage');
  assert.equal(perspicacityMod({ investiture: 2, skillId: 'trs', reaction: true }, labels).optional, undefined, 'a reaction test already has it');
});

let elsecaller;
beforeEach(() => {
  clearFeatures();
  elsecaller = worldActor({ uuid: 'Actor.els', name: 'Els', talents: ['elsecallers-perspicacity'], system: { resources: { inv: { value: 2, max: { value: 5 } } } } });
  installWorld([elsecaller, worldActor({ uuid: 'Actor.other', name: 'Other', system: { resources: { inv: { value: 2 } } } })]);
  registry.register(elsecallersPerspicacity);
});
afterEach(() => {
  clearFeatures();
  _testing.reacting.clear();
  uninstallGame();
});

const mods = (actor, ctx) => registry.collect('rollMods', actor, { context: 'Skill', ...ctx }).map((c) => c.modifier);

test('Deduction tests have advantage while there is Investiture, others do not', () => {
  assert.equal(mods(elsecaller, { skillId: 'ded' }).length, 1);
  assert.equal(mods(elsecaller, { skillId: 'ath' }).length, 0);
  elsecaller.system.resources.inv.value = 0;
  assert.equal(mods(elsecaller, { skillId: 'ded' }).length, 0);
});

test('a reaction item and the test a reaction button rolls both get it', () => {
  const reaction = { system: { activation: { cost: { type: 'rea' } } } };
  assert.equal(mods(elsecaller, { skillId: 'ath', item: reaction, context: 'Item' }).length, 1);
  _testing.reacting.add(elsecaller.uuid);
  assert.equal(mods(elsecaller, { skillId: 'trs' }).length, 1);
  assert.equal(mods(elsecaller, { skillId: 'trs' })[0].optional, undefined);
});

test('a character without the talent gets nothing', () => {
  const other = worldActor({ uuid: 'Actor.other2', system: { resources: { inv: { value: 2 } } } });
  assert.equal(mods(other, { skillId: 'ded' }).length, 0);
});

test('the feature is Auto and in the Elsecaller group', () => {
  assert.equal(elsecallersPerspicacity.defaultMode, 'auto');
  assert.equal(elsecallersPerspicacity.group, 'radiant.elsecaller');
});
