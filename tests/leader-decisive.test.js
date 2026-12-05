import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { AUTHORITY_FACTOR, authorityFactor, coordinationCost, decisiveRange, planAllies } from '../scripts/rules/leader.js';
import { COMMAND_DIE_MARKER } from '../scripts/rules/command-die.js';
import { clearFeatures } from '../scripts/core/feature-store.js';
import { registry } from '../scripts/core/registry.js';
import { markerData } from '../scripts/core/markers.js';
import { MODULE_HOOKS } from '../scripts/constants.js';
import { decisiveCommand, decisiveHandler, isDecisiveItem, offerDecisive } from '../scripts/features/talents/leader/decisive-command.js';
import { installWorld, worldActor } from './helpers/envoy.js';
import { uninstallGame } from './helpers/talents.js';

test('Authority doubles the reach and the number of allies, and only that', () => {
  assert.equal(authorityFactor(true), AUTHORITY_FACTOR);
  assert.equal(authorityFactor(false), 1);
  assert.equal(decisiveRange(1), 20);
  assert.equal(decisiveRange(2), 40);
  assert.deepEqual(planAllies({ requested: 3, factor: 1 }), { count: 1, ignored: 2 });
  assert.deepEqual(planAllies({ requested: 3, factor: 2 }), { count: 2, ignored: 1 });
  assert.deepEqual(planAllies({ requested: 0, factor: 2 }), { count: 0, ignored: 0 });
  assert.deepEqual(planAllies({ requested: 5, factor: 2, base: 3 }), { count: 5, ignored: 0 });
});

test('Combat Coordination costs focus only after a Strike that hit', () => {
  assert.equal(coordinationCost('hit'), 1);
  assert.equal(coordinationCost('miss'), 0);
  assert.equal(coordinationCost('graze'), 0);
});

const token = (x, disposition = 1) => ({ center: { x, y: 0 }, document: { disposition } });

let leader;
let near;
let far;
let prompts;
let env;

beforeEach(() => {
  clearFeatures();
  leader = worldActor({ uuid: 'Actor.leader', name: 'Leader', talents: ['decisive-command'], tokens: [token(0)], system: { resources: { foc: { value: 3, max: { value: 8 } } } } });
  near = worldActor({ uuid: 'Actor.near', name: 'Near', tokens: [token(15)] });
  far = worldActor({ uuid: 'Actor.far', name: 'Far', tokens: [token(30)] });
  env = installWorld([leader, near, far]);
  globalThis.game.combats = [];
  globalThis.canvas = {
    scene: { tokens: [{ actor: leader }, { actor: near }, { actor: far }] },
    grid: { measurePath: ([a, b]) => ({ distance: Math.abs(a.x - b.x) }) },
  };
  prompts = [];
  registry.setContextBinder((ctx) => {
    ctx.prompt = (options) => prompts.push({ ...options, featureId: ctx.feature.id });
  });
  registry.register(decisiveCommand);
});
afterEach(() => {
  clearFeatures();
  registry.setContextBinder(() => {});
  delete globalThis.canvas;
  uninstallGame();
});

test('using the talent offers a die to the targeted ally within 20 feet, and only to one', () => {
  globalThis.game.user.targets = new Set([{ actor: near }, { actor: far }]);
  registry.dispatch('useItem', [{ actor: leader, system: { id: 'decisive-command' } }, {}]);
  assert.equal(prompts.length, 1);
  assert.deepEqual(prompts[0].data, { targetUuids: ['Actor.near'], cost: 0, source: 'use' });
  assert.equal(prompts[0].handler, 'talent.decisive-command.give');
});

test('another action of the Leader offers nothing', () => {
  registry.dispatch('useItem', [{ actor: leader, system: { id: 'rousing-presence' } }, {}]);
  assert.equal(prompts.length, 0);
  assert.equal(isDecisiveItem({ system: { id: 'decisive-command' } }), true);
});

test('with Authority the reach is 40 feet and two allies are allowed', () => {
  registry.register({ id: 'talent.authority', group: 'talents.leader', match: { type: 'talent', id: 'authority' }, defaultMode: 'auto' });
  leader.items.push({ type: 'talent', name: 'authority', system: { id: 'authority' }, effects: [] });
  offerDecisive({ actor: leader, prompt: (o) => prompts.push(o) }, { source: 'use', targets: [near, far] });
  assert.deepEqual(prompts[0].data.targetUuids, ['Actor.near', 'Actor.far']);
});

test('Apply gives the targeted ally the die, announces it, and Undo takes it back', async () => {
  const data = { targetUuids: ['Actor.near'], cost: 0, source: 'use' };
  const out = await decisiveHandler.apply({ actor: leader, data });
  assert.deepEqual(out, { given: ['Actor.near'], cost: 0 });
  assert.equal(markerData(near, COMMAND_DIE_MARKER, leader).size, 4);
  const hook = env.hooks.find(([name]) => name === MODULE_HOOKS.commandGiven);
  assert.deepEqual([hook[1].actor.uuid, hook[1].size, hook[1].targets.map((a) => a.uuid)], ['Actor.leader', 4, ['Actor.near']]);
  await decisiveHandler.undo({ actor: leader, undoData: out });
  assert.equal(markerData(near, COMMAND_DIE_MARKER, leader), null);
});

test('Combat Coordination style cost is charged on Apply and given back on Undo', async () => {
  const out = await decisiveHandler.apply({ actor: leader, data: { targetUuids: ['Actor.near'], cost: 1, source: 'combat-coordination' } });
  assert.equal(leader.system.resources.foc.value, 2);
  await decisiveHandler.undo({ actor: leader, undoData: out });
  assert.equal(leader.system.resources.foc.value, 3);
});

test('without enough focus nothing is given', async () => {
  leader.system.resources.foc.value = 0;
  await assert.rejects(() => decisiveHandler.apply({ actor: leader, data: { targetUuids: ['Actor.near'], cost: 1, source: 'combat-coordination' } }), /NoFocus/);
  assert.equal(markerData(near, COMMAND_DIE_MARKER, leader), null);
});
