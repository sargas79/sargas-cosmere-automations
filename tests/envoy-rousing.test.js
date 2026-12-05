import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { planTargets } from '../scripts/rules/envoy.js';
import { clearFeatures } from '../scripts/core/feature-store.js';
import { registry } from '../scripts/core/registry.js';
import { offerRousing, rousingHandler, rousingPresence } from '../scripts/features/talents/envoy/rousing-presence.js';
import { installWorld, worldActor } from './helpers/envoy.js';
import { uninstallGame } from './helpers/talents.js';

test('extra targets cost 1 focus each, up to what Practiced Oratory allows', () => {
  assert.deepEqual(planTargets({ requested: 0, extraAllowed: 3 }), { count: 0, extra: 0, ignored: 0 });
  assert.deepEqual(planTargets({ requested: 1, extraAllowed: 3 }), { count: 1, extra: 0, ignored: 0 });
  assert.deepEqual(planTargets({ requested: 4, extraAllowed: 2 }), { count: 3, extra: 2, ignored: 1 });
  assert.deepEqual(planTargets({ requested: 3, extraAllowed: 0 }), { count: 1, extra: 0, ignored: 2 });
});

let envoy;
let enemy;
let ally;
let prompts;
let env;

beforeEach(() => {
  clearFeatures();
  envoy = worldActor({ uuid: 'Actor.envoy', name: 'Envoy', talents: ['rousing-presence', 'practiced-oratory'], system: { skills: { prs: { rank: 2 } }, resources: { foc: { value: 5, max: { value: 8 } } } } });
  enemy = worldActor({ uuid: 'Actor.enemy', name: 'Enemy', type: 'adversary' });
  ally = worldActor({ uuid: 'Actor.ally', name: 'Ally', system: { resources: { foc: { value: 2, max: { value: 6 } } } } });
  env = installWorld([envoy, enemy, ally]);
  globalThis.canvas = { scene: { tokens: [{ actor: envoy }, { actor: ally }, { actor: enemy }] } };
  prompts = [];
  registry.setContextBinder((ctx) => {
    ctx.prompt = (options) => prompts.push({ ...options, featureId: ctx.feature.id });
  });
  registry.register(rousingPresence);
});
afterEach(() => {
  clearFeatures();
  registry.setContextBinder(() => {});
  delete globalThis.canvas;
  uninstallGame();
});

test('using Rousing Presence offers it for the targeted allies', () => {
  globalThis.game.user.targets = new Set([{ actor: ally }]);
  registry.dispatch('useItem', [{ actor: envoy, system: { id: 'rousing-presence' } }, {}]);
  registry.dispatch('useItem', [{ actor: envoy, system: { id: 'strike' } }, {}]);
  assert.equal(prompts.length, 1);
  assert.equal(prompts[0].handler, 'talent.rousing-presence.apply');
  assert.deepEqual(prompts[0].data, { targetUuids: ['Actor.ally'], cost: 0, source: 'use' });
});

test('Rousing Presence makes the targets Determined, announces it for riders, and undo takes it back', async () => {
  const out = await rousingHandler.apply({ actor: envoy, data: { targetUuids: ['Actor.ally'], cost: 0, source: 'use' } });
  assert.equal(ally.statuses.has('determined'), true);
  const fired = env.hooks.find(([name]) => name.endsWith('rousingPresence'));
  assert.equal(fired[1].condition, 'determined');
  assert.deepEqual(fired[1].targets.map((a) => a.name), ['Ally']);
  assert.equal(fired[1].source, 'use');
  await rousingHandler.undo({ actor: envoy, undoData: out });
  assert.equal(ally.statuses.has('determined'), false);
});

test('the condition ends with the scene', async () => {
  await rousingHandler.apply({ actor: envoy, data: { targetUuids: ['Actor.ally'], cost: 0, source: 'use' } });
  assert.deepEqual(ally.effects[0].flags['sargas-cosmere-automations'].effect.expires, { kind: 'scene' });
});

test('a Rousing Presence trigger charges its focus, and fails without it', async () => {
  const out = await rousingHandler.apply({ actor: envoy, data: { targetUuids: ['Actor.ally'], cost: 1, source: 'sound-advice' } });
  assert.equal(envoy.system.resources.foc.value, 4);
  await rousingHandler.undo({ actor: envoy, undoData: out });
  assert.equal(envoy.system.resources.foc.value, 5);
  envoy.system.resources.foc.value = 0;
  await assert.rejects(() => rousingHandler.apply({ actor: envoy, data: { targetUuids: ['Actor.ally'], cost: 1, source: 'sound-advice' } }));
  assert.equal(ally.statuses.has('determined'), false);
});

test('with no target chosen the player picks the allies on Apply', async () => {
  globalThis.foundry.applications = { api: { DialogV2: { prompt: async () => ['Actor.ally'] } } };
  await rousingHandler.apply({ actor: envoy, data: { targetUuids: [], cost: 0, source: 'practical-demonstration' } });
  assert.equal(ally.statuses.has('determined'), true);
});

test('with Instill Confidence the player may choose Focused instead', async () => {
  envoy.items.push({ type: 'talent', system: { id: 'instill-confidence' }, effects: [] });
  registry.register({ id: 'talent.instill-confidence', group: 'talents.envoy', match: { type: 'talent', id: 'instill-confidence' } });
  globalThis.foundry.applications = { api: { DialogV2: { prompt: async () => 'focused' } } };
  await rousingHandler.apply({ actor: envoy, data: { targetUuids: ['Actor.ally'], cost: 0, source: 'use' } });
  assert.equal(ally.statuses.has('focused'), true);
  assert.equal(ally.statuses.has('determined'), false);
  assert.equal(env.hooks.find(([name]) => name.endsWith('rousingPresence'))[1].condition, 'focused');
});

test('extra targets are charged through Practiced Oratory, and dropped without it', () => {
  const third = worldActor({ uuid: 'Actor.third', name: 'Third' });
  registry.register({ id: 'talent.practiced-oratory', group: 'talents.envoy', match: { type: 'talent', id: 'practiced-oratory' } });
  globalThis.game.user.targets = new Set([{ actor: ally }, { actor: third }, { actor: enemy }]);
  offerRousing({ actor: envoy, prompt: (options) => prompts.push(options) }, { source: 'use' });
  assert.deepEqual(prompts[0].data, { targetUuids: ['Actor.ally', 'Actor.third', 'Actor.enemy'], cost: 2, source: 'use' });
  prompts.length = 0;
  envoy.items = envoy.items.filter((item) => item.system.id !== 'practiced-oratory');
  offerRousing({ actor: envoy, prompt: (options) => prompts.push(options) }, { source: 'sound-advice', focusCost: 1 });
  assert.deepEqual(prompts[0].data, { targetUuids: ['Actor.ally'], cost: 1, source: 'sound-advice' });
});
