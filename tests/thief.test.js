import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { DOUBLE_DOWN_PENALTY, SUREFOOTED_BONUS, canDoubleDown } from '../scripts/rules/thief.js';
import { clearFeatures } from '../scripts/core/feature-store.js';
import { registry } from '../scripts/core/registry.js';
import { opportunist } from '../scripts/features/talents/agent/opportunist.js';
import { cheapShot, doubleDown, surefooted } from '../scripts/features/talents/agent/thief.js';
import { fakeActor, installGame, uninstallGame } from './helpers/talents.js';

test('Double Down needs the character to have rerolled the die once themselves', () => {
  const state = { by: 'Actor.kal', kind: 'reroll', rerolls: 1 };
  assert.equal(canDoubleDown(state, 'Actor.kal'), true);
  assert.equal(canDoubleDown(state, 'Actor.other'), false);
  assert.equal(canDoubleDown({ ...state, rerolls: 2 }, 'Actor.kal'), false);
  assert.equal(canDoubleDown({ ...state, kind: 'set', rerolls: 0 }, 'Actor.kal'), false);
  assert.equal(canDoubleDown(null, 'Actor.kal'), false);
  assert.equal(DOUBLE_DOWN_PENALTY, 2);
  assert.equal(SUREFOOTED_BONUS, 10);
});

let thief;
let prompts;
let env;

beforeEach(() => {
  clearFeatures();
  thief = fakeActor({ talents: ['opportunist', 'double-down', 'cheap-shot', 'surefooted'], system: { resources: { foc: { value: 5, max: { value: 8 } } } } });
  env = installGame({ actors: [thief] });
  globalThis.Hooks = { on() {} };
  prompts = [];
  registry.setContextBinder((ctx) => {
    ctx.prompt = (options) => prompts.push(options);
  });
  for (const feature of [opportunist, cheapShot, doubleDown, surefooted]) registry.register(feature);
});
afterEach(() => {
  clearFeatures();
  registry.setContextBinder(() => {});
  uninstallGame();
});

const hit = (extra = {}) => ({ attacker: thief, target: { uuid: 'Actor.guard', name: 'Guard' }, outcome: 'hit', item: { type: 'action', system: { id: 'cheap-shot' } }, message: { id: 'm1' }, ...extra });

test('Cheap Shot offers Stunned after a hit with its own action, once per target', () => {
  registry.dispatch('attackResolved', [hit()]);
  registry.dispatch('attackResolved', [hit()]);
  assert.equal(prompts.length, 1);
  assert.equal(prompts[0].handler, 'talent.cheap-shot.stun');
  assert.deepEqual(prompts[0].data, { targetUuid: 'Actor.guard' });
});

test('Cheap Shot ignores misses, grazes and other attacks', () => {
  registry.dispatch('attackResolved', [hit({ outcome: 'miss', message: { id: 'a' } })]);
  registry.dispatch('attackResolved', [hit({ outcome: 'graze', message: { id: 'b' } })]);
  registry.dispatch('attackResolved', [hit({ item: { system: { id: 'strike' } }, message: { id: 'c' } })]);
  assert.equal(prompts.length, 0);
});

test('Surefooted adds 10 to the walking rate unless the item already does', () => {
  const find = () => registry.effectsFor(thief).find((e) => e.feature.id === 'talent.surefooted').specs;
  assert.deepEqual(find()[0].changes, [{ key: 'system.movement.walk.rate.bonus', mode: 2, value: '10' }]);
  thief.items.find((i) => i.system.id === 'surefooted').effects = [{ transfer: true, changes: [{ key: 'system.movement.walk.rate.bonus', mode: 2, value: '10' }] }];
  assert.deepEqual(find(), []);
});

const ctxFor = (state, extra = {}) => ({ message: {}, rollIndex: 0, face: 3, state, roller: thief, handle: {}, ...extra });
const afterReroll = { by: 'Actor.kal', kind: 'reroll', rerolls: 1 };

test('Double Down appears only after the character own reroll, and only once', () => {
  assert.deepEqual(registry.collect('plotDieActions', thief, ctxFor(afterReroll)).map((c) => c.modifier.id), ['double-down.reroll']);
  assert.deepEqual(registry.collect('plotDieActions', thief, ctxFor(null)).map((c) => c.modifier.id), ['opportunist.reroll']);
  assert.deepEqual(registry.collect('plotDieActions', thief, ctxFor({ ...afterReroll, rerolls: 2 })), []);
});

test('Double Down costs 2 focus when the new result is a complication, nothing otherwise', async () => {
  const [{ modifier }] = registry.collect('plotDieActions', thief, ctxFor(afterReroll));
  assert.ok(modifier.confirm);
  await modifier.run({ reroll: async () => ({ from: 3, to: 6, total: 10 }) });
  assert.equal(thief.system.resources.foc.value, 5);
  await modifier.run({ reroll: async () => ({ from: 6, to: 2, total: 14 }) });
  assert.equal(thief.system.resources.foc.value, 3);
  assert.equal(env.notes.at(-1)[0], 'info');
});

test('Double Down never takes focus below 0', async () => {
  thief.system.resources.foc.value = 1;
  const [{ modifier }] = registry.collect('plotDieActions', thief, ctxFor(afterReroll));
  await modifier.run({ reroll: async () => ({ from: 3, to: 1, total: 12 }) });
  assert.equal(thief.system.resources.foc.value, 0);
});
