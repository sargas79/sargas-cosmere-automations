import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { ORDERS, idealTalentKeys } from '../scripts/rules/radiant.js';
import { HANDBOOK_IDS, matchFor } from '../scripts/data/handbook-ids.js';
import { applyCostMods } from '../scripts/rules/consumption.js';
import { clearFeatures } from '../scripts/core/feature-store.js';
import { HOOK_ADAPTERS, registry } from '../scripts/core/registry.js';
import { empoweredHandler, firstIdeal, fourthIdeal, freeEnhance, secondIdeal, thirdIdeal } from '../scripts/features/radiant/core/ideals.js';
import { installWorld, worldActor } from './helpers/envoy.js';
import { uninstallGame } from './helpers/talents.js';

test('every order has a talent id for each of the four Ideals in the Handbook table', () => {
  assert.equal(ORDERS.length, 9);
  for (const level of [1, 2, 3, 4]) {
    const keys = idealTalentKeys(level);
    assert.equal(keys.length, 9);
    for (const key of keys) assert.ok(HANDBOOK_IDS[key], key);
  }
  assert.deepEqual(idealTalentKeys(5), []);
  assert.equal(matchFor('goal.speak-the-second-ideal').type, 'goal');
});

test('the goal hook runs on the active GM client for the actor that owns the goal', () => {
  const adapter = HOOK_ADAPTERS.goalCompleted;
  assert.equal(adapter.event, 'cosmere-rpg.completeGoal');
  assert.equal(adapter.gmOnly, true);
  const actor = { documentName: 'Actor' };
  const goal = { parent: actor };
  assert.deepEqual(adapter.subjects([goal]), [{ actor, item: goal }]);
  assert.deepEqual(adapter.subjects([{ parent: { documentName: 'Item' } }]), []);
  assert.deepEqual(adapter.subjects([null]), []);
});

let kal;
let prompts;

const goalOf = (id, actor) => ({ type: 'goal', parent: actor, system: { id, level: 3 } });

beforeEach(() => {
  clearFeatures();
  kal = worldActor({ uuid: 'Actor.kal', name: 'Kal', talents: ['first-ideal-windrunner', 'second-ideal-windrunner'], system: { resources: { inv: { value: 3, max: { value: 5 } } } } });
  installWorld([kal]);
  globalThis.game.users.activeGM = globalThis.game.user;
  globalThis.CONFIG.statusEffects.push({ id: 'empowered', name: 'empowered', img: '' });
  prompts = [];
  registry.setContextBinder((ctx) => {
    ctx.prompt = (options) => prompts.push({ ...options, featureId: ctx.feature.id });
  });
  for (const feature of [firstIdeal, secondIdeal, thirdIdeal, fourthIdeal, freeEnhance]) registry.register(feature);
});
afterEach(() => {
  clearFeatures();
  registry.setContextBinder(() => {});
  uninstallGame();
});

test('completing an Ideal goal offers Empowered once, from the feature of that Ideal only', () => {
  registry.dispatch('goalCompleted', [goalOf('speak-the-first-ideal-windrunner', kal)]);
  assert.deepEqual(prompts.map((p) => p.featureId), ['talent.first-ideal']);
  assert.equal(prompts[0].handler, 'talent.ideal.empowered');
  registry.dispatch('goalCompleted', [goalOf('speak-the-second-ideal-windrunner', kal)]);
  assert.deepEqual(prompts.map((p) => p.featureId), ['talent.first-ideal', 'talent.second-ideal']);
});

test('a goal that is no Ideal, an Ideal of a talent the character lacks, or another client does nothing', () => {
  registry.dispatch('goalCompleted', [goalOf('rescue-the-prisoner', kal)]);
  registry.dispatch('goalCompleted', [goalOf('speak-the-third-ideal', kal)]);
  assert.equal(prompts.length, 0, 'no Third Ideal talent');
  globalThis.game.users.activeGM = null;
  registry.dispatch('goalCompleted', [goalOf('speak-the-first-ideal-windrunner', kal)]);
  assert.equal(prompts.length, 0, 'not the active GM');
});

test('Off stops the offer', () => {
  globalThis.game.settings.get = () => ({ 'talent.first-ideal': 'off' });
  registry.dispatch('goalCompleted', [goalOf('speak-the-first-ideal-windrunner', kal)]);
  assert.equal(prompts.length, 0);
});

test('the handler gives Empowered until the scene ends, and undo takes it away', async () => {
  await empoweredHandler.apply({ actor: kal });
  assert.equal(kal.statuses.has('empowered'), true);
  const [effect] = kal.effects;
  assert.equal(effect.flags['sargas-cosmere-automations'].effect.data.untilSceneEnd, true);
  await empoweredHandler.undo({ actor: kal });
  assert.equal(kal.statuses.has('empowered'), false);
});

const enhance = { system: { id: 'enhance' } };
const entries = () => [{ type: 'resource', resource: 'inv', value: { min: 1, max: 1, actual: 1 } }];
const addGoal = (level) => kal.items.push({ type: 'goal', system: { id: `speak-the-${level}-ideal-windrunner`, level: 3 } });

test('Enhance costs no Investiture once the Second Ideal is spoken and some Investiture is left', () => {
  const costs = (actor = kal) => registry.collect('consumptionMods', actor, { item: enhance }).map((c) => c.modifier);
  assert.deepEqual(costs(), [], 'the Second Ideal is not spoken yet');
  addGoal('first');
  assert.deepEqual(costs(), []);
  addGoal('second');
  const list = entries();
  assert.equal(applyCostMods(list, costs()), true);
  assert.equal(list[0].value.min, 0);
  kal.system.resources.inv.value = 0;
  assert.deepEqual(costs(), [], 'no Investiture left: the usual cost');
});

test('only Enhance is made free, and an action that already costs nothing is left alone', () => {
  addGoal('second');
  assert.deepEqual(registry.collect('consumptionMods', kal, { item: { system: { id: 'regenerate' } } }), []);
  const free = [{ type: 'resource', resource: 'inv', value: { min: 0, max: 0, actual: 0 } }];
  const mods = registry.collect('consumptionMods', kal, { item: enhance }).map((c) => c.modifier);
  assert.equal(applyCostMods(free, mods), false);
  assert.equal(free[0].value.min, 0);
});

test('a character without a Second Ideal talent pays as usual', () => {
  const other = worldActor({ uuid: 'Actor.other', talents: ['first-ideal-windrunner'], system: { resources: { inv: { value: 3 } } } });
  other.items.push({ type: 'goal', system: { id: 'speak-the-second-ideal', level: 3 } });
  assert.deepEqual(registry.collect('consumptionMods', other, { item: enhance }), []);
});
