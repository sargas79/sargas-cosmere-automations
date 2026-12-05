import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { BLOODCASTING_DAYS, EXPANSIVE_FLOOR, isSoulcastAction, livingSoulcastKills, shortenable } from '../scripts/rules/transformation.js';
import { defenseTypeFor } from '../scripts/rules/attack-outcome.js';
import { applyCostMods } from '../scripts/rules/consumption.js';
import { clearFeatures } from '../scripts/core/feature-store.js';
import { registry } from '../scripts/core/registry.js';
import { hasMarker } from '../scripts/core/markers.js';
import { currentInvestiture } from '../scripts/core/investiture.js';
import { LIVING_HIT, bloodcasting, bloodcastingHandler, expansiveTransmuter, killHandler, livingSoulcastKill, livingSoulcasting, offerKill, soulcastDefense, soulcastParry } from '../scripts/features/surges/transformation/transformation.js';
import { installWorld, worldActor } from './helpers/envoy.js';
import { uninstallGame } from './helpers/talents.js';

test('only temporary injuries with time left can be shortened', () => {
  const list = [{ kind: 'temporary', remaining: 8 }, { kind: 'temporary', remaining: 0 }, { kind: 'temporary', remaining: null }, { kind: 'permanent', remaining: null }];
  assert.deepEqual(shortenable(list), [list[0]]);
  assert.equal(BLOODCASTING_DAYS, 5);
});

test('the Soulcasting action is told by id or by the power and item type, not its talents', () => {
  assert.equal(isSoulcastAction({ id: 'transformation' }), true);
  assert.equal(isSoulcastAction({ id: 'x', power: 'trs', type: 'action' }), true);
  assert.equal(isSoulcastAction({ id: 'living-soulcasting', power: 'trs', type: 'talent' }), false);
  assert.equal(isSoulcastAction(null), false);
});

test('Living Soulcasting kills only on a marked hit that is not healing and ends at 0 health', () => {
  assert.equal(livingSoulcastKills({ health: 0, healing: false, marked: true }), true);
  assert.equal(livingSoulcastKills({ health: 2, healing: false, marked: true }), false);
  assert.equal(livingSoulcastKills({ health: 0, healing: true, marked: true }), false);
  assert.equal(livingSoulcastKills({ health: 0, healing: false, marked: false }), false);
});

test('Living Soulcasting attacks the Spiritual defense', () => {
  assert.equal(defenseTypeFor(undefined, 'living-soulcasting'), 'spi');
});

let caster;
let patient;
let foe;
let prompts;
let answers;
let docs;

const injury = (uuid, type, owner, remaining = null) => {
  const item = {
    type: 'injury',
    uuid,
    name: uuid,
    documentName: 'Item',
    system: { type, duration: { remaining } },
    canUserModify: () => true,
    async delete() {
      item.deleted = true;
      owner.items.splice(owner.items.indexOf(item), 1);
    },
    async update(changes) {
      item.system.duration.remaining = changes['system.duration.remaining'];
    },
  };
  docs.set(uuid, item);
  owner.items.push(item);
  return item;
};

beforeEach(() => {
  clearFeatures();
  docs = new Map();
  caster = worldActor({
    uuid: 'Actor.caster',
    name: 'Caster',
    talents: ['bloodcasting', 'expansive-transmuter', 'living-soulcasting', 'soulcast-defense', 'soulcast-parry'],
    system: { resources: { inv: { value: 4, max: { value: 6 } }, hea: { value: 10 } } },
  });
  for (const item of caster.items) item.system.power = 'trs';
  patient = worldActor({ uuid: 'Actor.patient', name: 'Patient' });
  foe = worldActor({ uuid: 'Actor.foe', name: 'Foe', type: 'adversary', system: { resources: { hea: { value: 0 } } } });
  installWorld([caster, patient, foe]);
  const byUuid = globalThis.fromUuid;
  globalThis.fromUuid = async (uuid) => docs.get(uuid) ?? byUuid(uuid);
  globalThis.canvas = { scene: { tokens: [{ actor: caster }, { actor: foe }] } };
  globalThis.game.user.targets = new Set();
  prompts = [];
  answers = [];
  globalThis.foundry = { ...globalThis.foundry, applications: { api: { DialogV2: { prompt: async () => answers.shift() } } } };
  registry.setContextBinder((ctx) => {
    ctx.prompt = (options) => prompts.push({ ...options, featureId: ctx.feature.id });
  });
  for (const feature of [bloodcasting, expansiveTransmuter, livingSoulcasting, livingSoulcastKill, soulcastDefense, soulcastParry]) registry.register(feature);
});
afterEach(() => {
  clearFeatures();
  registry.setContextBinder(() => {});
  delete globalThis.canvas;
  uninstallGame();
});

const target = (...actors) => (globalThis.game.user.targets = new Set(actors.map((actor) => ({ actor }))));
const talent = (id) => ({ actor: caster, type: 'talent', system: { id } });

test('using Bloodcasting raises its prompt, for that talent only', () => {
  registry.dispatch('useItem', [talent('bloodcasting'), {}]);
  registry.dispatch('useItem', [talent('soulcast-defense'), {}]);
  assert.deepEqual(prompts.map((p) => p.handler), ['talent.trs.bloodcasting.shorten']);
});

test('Bloodcasting takes 5 days off the chosen temporary injury and ends one with less left', async () => {
  const long = injury('Item.long', 'vicious_injury', patient, 12);
  const short = injury('Item.short', 'flesh_wound', patient, 4);
  injury('Item.perm', 'permanent_injury', patient);
  target(patient);
  answers.push('Item.long');
  const out = await bloodcastingHandler.apply({ actor: caster });
  assert.equal(long.system.duration.remaining, 7);
  assert.equal(out.removed, false);
  answers.push('Item.short');
  const second = await bloodcastingHandler.apply({ actor: caster });
  assert.equal(second.removed, true);
  assert.equal(short.deleted, true);
});

test('Bloodcasting acts on the user without a target and reports when there is nothing to shorten', async () => {
  const own = injury('Item.own', 'flesh_wound', caster, 9);
  answers.push('Item.own');
  await bloodcastingHandler.apply({ actor: caster });
  assert.equal(own.system.duration.remaining, 4);
  injury('Item.perm', 'permanent_injury', patient);
  target(patient);
  await assert.rejects(() => bloodcastingHandler.apply({ actor: caster }), /Nothing/);
});

const costs = (item) => registry.collect('consumptionMods', caster, { item }).map((c) => c.modifier);
const dialog = (min) => [{ type: 'resource', resource: 'inv', value: { min, max: min, actual: min } }];

test('Expansive Transmuter cuts Soulcasting by 2 Investiture and never below 1', () => {
  const action = { type: 'action', system: { id: 'transformation', power: 'trs' } };
  const big = dialog(4);
  assert.ok(applyCostMods(big, costs(action)));
  assert.equal(big[0].value.min, 2);
  const small = dialog(2);
  applyCostMods(small, costs(action));
  assert.equal(small[0].value.min, EXPANSIVE_FLOOR);
  const one = dialog(1);
  assert.equal(applyCostMods(one, costs(action)), false);
});

test('Expansive Transmuter leaves the talents and other actions alone', () => {
  assert.deepEqual(costs({ type: 'talent', system: { id: 'living-soulcasting', power: 'trs' } }), []);
  assert.deepEqual(costs({ type: 'action', system: { id: 'dodge' } }), []);
});

test('a Living Soulcasting hit or graze is remembered, a miss is not', async () => {
  const attack = { type: 'talent', system: { id: 'living-soulcasting', power: 'trs' } };
  registry.dispatch('attackResolved', [{ attacker: caster, target: foe, outcome: 'miss', item: attack }]);
  await Promise.resolve();
  assert.equal(hasMarker(caster, LIVING_HIT, foe), false);
  registry.dispatch('attackResolved', [{ attacker: caster, target: foe, outcome: 'hit', item: attack }]);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(hasMarker(caster, LIVING_HIT, foe), true);
});

test('damage that takes a marked character to 0 health offers Dead to the Soulcaster, once', async () => {
  registry.dispatch('attackResolved', [{ attacker: caster, target: foe, outcome: 'hit', item: { type: 'talent', system: { id: 'living-soulcasting', power: 'trs' } } }]);
  await new Promise((resolve) => setImmediate(resolve));
  const asked = [];
  assert.equal(offerKill({ actor: foe, damage: { calculated: 4 } }, (options) => asked.push(options)), true);
  assert.equal(asked[0].actor, caster);
  assert.equal(asked[0].handler, 'talent.trs.living-soulcasting.kill');
  assert.deepEqual(asked[0].data, { targetUuid: 'Actor.foe' });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(offerKill({ actor: foe, damage: { calculated: 4 } }, (options) => asked.push(options)), false, 'the mark is spent');
  assert.equal(asked.length, 1);
});

test('no offer for an unmarked character or when the target is left standing', async () => {
  const asked = [];
  assert.equal(offerKill({ actor: foe, damage: { calculated: 4 } }, (options) => asked.push(options)), false);
  registry.dispatch('attackResolved', [{ attacker: caster, target: foe, outcome: 'hit', item: { type: 'talent', system: { id: 'living-soulcasting', power: 'trs' } } }]);
  await new Promise((resolve) => setImmediate(resolve));
  foe.system.resources.hea.value = 3;
  assert.equal(offerKill({ actor: foe, damage: { calculated: 4 } }, (options) => asked.push(options)), false);
  assert.equal(asked.length, 0);
});

test('the kill handler marks the target Dead and undo takes it back', async () => {
  globalThis.CONFIG.statusEffects.push({ id: 'dead', name: 'dead', img: '' });
  const out = await killHandler.apply({ data: { targetUuid: 'Actor.foe' } });
  assert.equal(foe.statuses.has('dead'), true);
  await killHandler.undo({ undoData: out });
  assert.equal(foe.statuses.has('dead'), false);
});

const offers = (feature, ctxData) => {
  const found = [];
  feature.hooks.reactionDefense({ actor: caster, ...ctxData, offer: (spec) => found.push(spec) });
  return found;
};

test('Soulcast Defense offers its button on ranged attacks and Soulcast Parry on melee weapon attacks', () => {
  const ranged = offers(soulcastDefense, { kind: 'ranged', item: { type: 'weapon' } });
  assert.equal(ranged.length, 1);
  assert.deepEqual([ranged[0].id, ranged[0].skill, ranged[0].cost, ranged[0].allies], ['soulcast-defense', 'trs', 1, true]);
  assert.equal(offers(soulcastDefense, { kind: 'melee', item: { type: 'weapon' } }).length, 0);
  assert.equal(offers(soulcastParry, { kind: 'melee', item: { type: 'weapon' } }).length, 1);
  assert.equal(offers(soulcastParry, { kind: 'melee', item: { type: 'action', system: { id: 'something' } } }).length, 0, 'not a weapon attack');
  assert.equal(offers(soulcastParry, { kind: 'ranged', item: { type: 'weapon' } }).length, 0);
});

test('without Investiture no reaction is offered, and the hook reaches only the talent owners', () => {
  caster.system.resources.inv.value = 0;
  assert.equal(offers(soulcastDefense, { kind: 'ranged', item: {} }).length, 0);
  caster.system.resources.inv.value = 3;
  const found = [];
  registry.dispatch('reactionDefense', [{ actor: patient, kind: 'ranged', item: {}, offer: (spec) => found.push(spec) }]);
  assert.equal(found.length, 0);
  registry.dispatch('reactionDefense', [{ actor: caster, kind: 'ranged', item: {}, offer: (spec) => found.push(spec) }]);
  assert.equal(found.length, 1);
  assert.equal(currentInvestiture(caster), 3);
});

test('the Transformation features sit in their group with the specified modes', () => {
  assert.deepEqual([bloodcasting, expansiveTransmuter, livingSoulcasting, soulcastDefense, soulcastParry].map((f) => [f.group, f.defaultMode]), [
    ['surges.transformation', 'prompt'],
    ['surges.transformation', 'auto'],
    ['surges.transformation', 'prompt'],
    ['surges.transformation', 'prompt'],
    ['surges.transformation', 'prompt'],
  ]);
});
