import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { GRAVITATION_RATE, GRAVITATION_RATE_ACE, dieFaces, gravitationRate, shotCost, slamDamage, slamFormula } from '../scripts/rules/gravitation.js';
import { applyCostMods } from '../scripts/rules/consumption.js';
import { clearFeatures } from '../scripts/core/feature-store.js';
import { registry } from '../scripts/core/registry.js';
import { currentInvestiture } from '../scripts/core/investiture.js';
import { _testing, askShot, gravitationalSlam, lashingShot, rateOf, slamHandler } from '../scripts/features/surges/gravitation/gravitation.js';
import { installWorld, worldActor } from './helpers/envoy.js';
import { uninstallGame } from './helpers/talents.js';

test('the rate starts at 25 feet and Flying Ace makes it 40', () => {
  assert.deepEqual([gravitationRate(false), gravitationRate(true), GRAVITATION_RATE, GRAVITATION_RATE_ACE], [25, 40, 25, 40]);
});

test('the slam die grows with the ranks and a die is rolled for every 10 feet', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 9].map(dieFaces), [0, 4, 6, 8, 10, 12, 12]);
  assert.equal(slamFormula(25, 1), '2d4');
  assert.equal(slamFormula(30, 3), '3d8');
  assert.equal(slamFormula(9, 3), null);
  assert.equal(slamFormula(30, 0), null);
});

test('avoiding the collision halves the damage, rounded down', () => {
  assert.deepEqual([slamDamage(9, false), slamDamage(9, true), slamDamage(-2, false)], [9, 4, 0]);
});

test('a shot costs one Investiture per rate of distance, rounded up, at least 1', () => {
  assert.deepEqual([shotCost(25, 25), shotCost(26, 25), shotCost(80, 40), shotCost(0, 25), shotCost(10, 0)], [1, 2, 2, 1, 1]);
});

test('a set cost replaces the entry and leaves other resources alone', () => {
  const entries = [
    { type: 'resource', resource: 'inv', value: { min: 1, max: 5, actual: 1 } },
    { type: 'resource', resource: 'foc', value: { min: 1, max: 1, actual: 1 } },
  ];
  assert.equal(applyCostMods(entries, [{ resource: 'inv', delta: 0, set: 3 }]), true);
  assert.deepEqual(entries[0].value, { min: 3, max: 3, actual: 3 });
  assert.deepEqual(entries[1].value, { min: 1, max: 1, actual: 1 });
  assert.equal(applyCostMods(entries, [{ resource: 'inv', delta: 0, set: 3 }]), false);
});

let actor;
let foe;
let prompts;
let answers;
let confirms;
let notes;

beforeEach(() => {
  clearFeatures();
  actor = worldActor({ uuid: 'Actor.skybreaker', name: 'Sky', talents: ['gravitational-slam', 'lashing-shot'], system: { resources: { inv: { value: 5, max: { value: 6 } }, hea: { value: 10 } }, skills: { grv: { rank: 2 } } } });
  for (const item of actor.items) {
    item.system.power = 'grv';
    item.actor = actor;
  }
  foe = worldActor({ uuid: 'Actor.foe', name: 'Foe', system: { resources: { hea: { value: 20 } } } });
  foe.applyDamage = async (instances) => {
    for (const i of instances) foe.system.resources.hea.value += i.type === 'healing' ? i.amount : -i.amount;
    foe.healed.push(...instances);
  };
  const env = installWorld([actor, foe]);
  notes = env.notes;
  globalThis.game.user.targets = new Set([{ actor: foe }]);
  prompts = [];
  answers = [];
  confirms = [];
  globalThis.foundry = { ...globalThis.foundry, applications: { api: { DialogV2: { prompt: async () => answers.shift(), confirm: async () => confirms.shift() } } } };
  globalThis.Roll = class {
    constructor(formula) {
      this.formula = formula;
      this.total = 7;
    }
    async evaluate() {
      return this;
    }
    async toMessage() {}
  };
  globalThis.ChatMessage = { getSpeaker: () => ({}) };
  registry.setContextBinder((ctx) => {
    ctx.prompt = (options) => prompts.push({ ...options, featureId: ctx.feature.id });
  });
  for (const feature of [gravitationalSlam, lashingShot]) registry.register(feature);
});
afterEach(() => {
  clearFeatures();
  registry.setContextBinder(() => {});
  delete globalThis.Roll;
  delete globalThis.ChatMessage;
  _testing.shots.clear();
  uninstallGame();
});

const talent = (id) => actor.items.find((item) => item.system.id === id);

test('using Gravitational Slam raises its prompt, other talents do not', () => {
  registry.dispatch('useItem', [talent('gravitational-slam'), {}]);
  registry.dispatch('useItem', [{ ...talent('lashing-shot'), actor }, {}]);
  assert.deepEqual(prompts.map((p) => p.handler), ['talent.grv.gravitational-slam.slam']);
});

test('the slam rolls a die per 10 feet and applies full damage, and undo gives it back', async () => {
  answers.push(25);
  confirms.push(false);
  const out = await slamHandler.apply({ actor });
  assert.deepEqual(foe.healed, [{ amount: 7, type: 'impact' }]);
  assert.equal(foe.system.resources.hea.value, 13);
  await slamHandler.undo({ undoData: out });
  assert.equal(foe.system.resources.hea.value, 20);
});

test('a target that avoided the collision takes half', async () => {
  answers.push(30);
  confirms.push(true);
  await slamHandler.apply({ actor });
  assert.deepEqual(foe.healed, [{ amount: 3, type: 'impact' }]);
});

test('the slam stops without a target, an answer or a full die of distance', async () => {
  answers.push(5);
  await assert.rejects(() => slamHandler.apply({ actor }), /NoDice/);
  answers.push(null);
  await assert.rejects(() => slamHandler.apply({ actor }), /Cancelled/);
  globalThis.game.user.targets = new Set();
  await assert.rejects(() => slamHandler.apply({ actor }), /NoTarget/);
  assert.equal(foe.healed.length, 0);
});

test('Lashing Shot sets the Investiture cost in the dialog from the distance', async () => {
  answers.push(60);
  assert.equal(await askShot(actor, talent('lashing-shot')), 3);
  const mods = registry.collect('consumptionMods', actor, { item: talent('lashing-shot') });
  assert.deepEqual(mods.map((m) => [m.modifier.resource, m.modifier.set]), [['inv', 3]]);
  assert.deepEqual(registry.collect('consumptionMods', actor, { item: talent('gravitational-slam') }), []);
});

test('Flying Ace changes the rate the shot uses', async () => {
  assert.equal(rateOf(actor), 25);
  actor.items.push({ type: 'talent', name: 'flying-ace', system: { id: 'flying-ace', power: 'grv' }, effects: [] });
  assert.equal(rateOf(actor), 40);
});

test('a closed distance question sets no cost', async () => {
  answers.push(null);
  assert.equal(await askShot(actor, talent('lashing-shot')), null);
  assert.deepEqual(registry.collect('consumptionMods', actor, { item: talent('lashing-shot') }), []);
});

test('with no Investiture entry on the item the shot is charged after the use, once', async () => {
  _testing.shots.set(actor.uuid, { feet: 60, cost: 3, at: Date.now() });
  const item = talent('lashing-shot');
  item.system.activation = { consumption: [] };
  registry.dispatch('useItem', [item, {}]);
  await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(currentInvestiture(actor), 2);
  registry.dispatch('useItem', [item, {}]);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(currentInvestiture(actor), 2);
  assert.deepEqual(notes, []);
});

test('with an Investiture entry on the item the dialog pays and the module charges nothing', async () => {
  _testing.shots.set(actor.uuid, { feet: 60, cost: 3, at: Date.now() });
  const item = talent('lashing-shot');
  item.system.activation = { consumption: [{ type: 'resource', resource: 'inv', value: { min: 1, max: 5 } }] };
  registry.dispatch('useItem', [item, {}]);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(currentInvestiture(actor), 5);
});

test('the Gravitation features sit in their group with the specified modes', () => {
  assert.deepEqual([gravitationalSlam, lashingShot].map((f) => [f.group, f.defaultMode]), [
    ['surges.gravitation', 'prompt'],
    ['surges.gravitation', 'prompt'],
  ]);
});
