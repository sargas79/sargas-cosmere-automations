import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { defaultActions } from '../scripts/rules/spy.js';
import { isWeaponOrUnarmedAttack, attackFacts } from '../scripts/rules/attacks.js';
import { afterLosing, afterSpending, canAfford } from '../scripts/rules/focus.js';
import { clearFeatures } from '../scripts/core/feature-store.js';
import { registry } from '../scripts/core/registry.js';
import { opportunist } from '../scripts/features/talents/agent/opportunist.js';
import { addMighty, collected, mighty, sureOutcome } from '../scripts/features/talents/agent/spy.js';
import { fakeActor, installGame, uninstallGame } from './helpers/talents.js';

test('weapons, weapon Strike actions, unarmed attacks and listed talent attacks count; surge attacks do not', () => {
  assert.equal(isWeaponOrUnarmedAttack({ type: 'weapon', id: 'longsword' }), true);
  assert.equal(isWeaponOrUnarmedAttack({ type: 'action', isStrikeAction: true, id: 'strike' }), true);
  assert.equal(isWeaponOrUnarmedAttack({ type: 'action', parentType: 'weapon', id: 'strike' }), true);
  assert.equal(isWeaponOrUnarmedAttack({ type: 'action', id: 'unarmed-attack' }), true);
  assert.equal(isWeaponOrUnarmedAttack({ type: 'action', id: 'feinting-strike' }), true);
  assert.equal(isWeaponOrUnarmedAttack({ type: 'action', id: 'lashing' }), false);
  assert.equal(isWeaponOrUnarmedAttack(null), false);
  assert.deepEqual(attackFacts({ type: 'action', isStrikeAction: true, parent: { type: 'weapon' }, system: { id: 'strike' } }), { type: 'action', isStrikeAction: true, parentType: 'weapon', parentId: undefined, id: 'strike' });
});

test('the default number of actions comes from the action cost', () => {
  const item = (type, value) => ({ system: { activation: { cost: { type, value } } } });
  assert.equal(defaultActions(item('act', 2)), 2);
  assert.equal(defaultActions(item('act', 3)), 3);
  assert.equal(defaultActions(item('act', 1)), 1);
  assert.equal(defaultActions(item('rea', null)), 1);
  assert.equal(defaultActions(item('act', 7)), 1);
  assert.equal(defaultActions({}), 1);
  assert.equal(defaultActions(null), 1);
});

test('focus can be paid when there is enough, and lost down to zero', () => {
  assert.equal(canAfford(2, 2), true);
  assert.equal(canAfford(1, 2), false);
  assert.equal(afterSpending(5, 2), 3);
  assert.equal(afterSpending(1, 2), null);
  assert.equal(afterLosing(5, 2), 3);
  assert.equal(afterLosing(1, 2), 0);
  assert.equal(afterLosing(3, -4), 3);
});

/* --- The features --- */

let spy;
let prompts;
let messages;

beforeEach(() => {
  clearFeatures();
  spy = fakeActor({ talents: ['opportunist', 'sure-outcome', 'collected', 'mighty'], system: { tier: 2, resources: { foc: { value: 5, max: { value: 8 } } } } });
  messages = installGame({ actors: [spy] });
  globalThis.Hooks = { on() {} };
  prompts = [];
  registry.setContextBinder((ctx) => {
    ctx.prompt = (options) => prompts.push(options);
  });
  for (const feature of [opportunist, collected, mighty, sureOutcome]) registry.register(feature);
});
afterEach(() => {
  clearFeatures();
  registry.setContextBinder(() => {});
  uninstallGame();
});

test('Collected adds 2 to Cognitive and Spiritual defense unless the item already does', () => {
  const find = () => registry.effectsFor(spy).find((e) => e.feature.id === 'talent.collected').specs;
  assert.deepEqual(find()[0].changes.map((c) => [c.key, c.value]), [['system.defenses.cog.bonus', '2'], ['system.defenses.spi.bonus', '2']]);
  spy.items.find((i) => i.system.id === 'collected').effects = [{ transfer: true, changes: [{ key: 'system.defenses.cog.bonus', mode: 2, value: '2' }] }];
  assert.deepEqual(find()[0].changes.map((c) => c.key), ['system.defenses.spi.bonus']);
});

const hit = (extra = {}) => ({ attacker: spy, target: { uuid: 'Actor.guard', name: 'Guard' }, outcome: 'hit', item: { type: 'weapon', system: { id: 'sword', activation: { cost: { type: 'act', value: 2 } } } }, message: { id: 'm1', uuid: 'ChatMessage.m1', damageRolls: [{}], getFlag: () => undefined }, ...extra });

test('Mighty is offered once after a hit with a weapon, with the action cost as the default', () => {
  registry.dispatch('attackResolved', [hit()]);
  registry.dispatch('attackResolved', [hit()]);
  assert.equal(prompts.length, 1);
  assert.equal(prompts[0].handler, 'talent.mighty.add');
  assert.deepEqual(prompts[0].data, { messageUuid: 'ChatMessage.m1', defaultActions: 2 });
});

test('Mighty ignores misses, grazes, attacks without damage and non-weapon attacks', () => {
  registry.dispatch('attackResolved', [hit({ outcome: 'miss', message: { id: 'a', damageRolls: [{}], getFlag: () => undefined } })]);
  registry.dispatch('attackResolved', [hit({ outcome: 'graze', message: { id: 'b', damageRolls: [{}], getFlag: () => undefined } })]);
  registry.dispatch('attackResolved', [hit({ message: { id: 'c', damageRolls: [], getFlag: () => undefined } })]);
  registry.dispatch('attackResolved', [hit({ item: { type: 'action', system: { id: 'lashing' } }, message: { id: 'd', damageRolls: [{}], getFlag: () => undefined } })]);
  registry.dispatch('attackResolved', [hit({ message: { id: 'e', damageRolls: [{}], getFlag: (scope, key) => (key === 'riders.mighty' ? { amount: 1 } : undefined) } })]);
  assert.equal(prompts.length, 0);
});

test('Mighty adds (1 + tier) per action the player confirms', async () => {
  const added = [];
  const message = {
    uuid: 'ChatMessage.m1',
    damageRolls: [{}],
    getFlag: () => undefined,
    canUserModify: () => true,
    rolls: [],
    async update() {},
  };
  globalThis.fromUuid = async () => message;
  globalThis.foundry = { dice: { terms: { OperatorTerm: class {}, NumericTerm: class {} } }, applications: { api: { DialogV2: { prompt: async () => 2 } } } };
  message.damageRolls = [{ terms: [], resetFormula() {}, _evaluateTotal: () => 9, total: 9 }];
  message.update = async (data) => added.push(data);
  const result = await addMighty({ actor: spy, data: { messageUuid: 'ChatMessage.m1', defaultActions: 1 } });
  assert.deepEqual(result, { amount: 6 });
  assert.deepEqual(added[0]['flags.sargas-cosmere-automations.riders.mighty'], { label: 'SARGAS_CA.Talents.Mighty.Label', amount: 6 });
});

test('Mighty adds nothing when the player says zero actions', async () => {
  globalThis.fromUuid = async () => ({ damageRolls: [{}], getFlag: () => undefined });
  globalThis.foundry = { applications: { api: { DialogV2: { prompt: async () => 0 } } } };
  assert.deepEqual(await addMighty({ actor: spy, data: { messageUuid: 'x', defaultActions: 1 } }), {});
  assert.equal(messages.notes.at(-1)[0], 'info');
});

const plotCtx = (extra = {}) => ({ message: {}, rollIndex: 0, face: 1, state: null, roller: spy, handle: {}, ...extra });
const actionIds = (ctx) => registry.collect('plotDieActions', spy, ctx).map((c) => c.modifier.id);

test('Sure Outcome sits next to the reroll while a complication or blank shows and focus allows', () => {
  assert.deepEqual(actionIds(plotCtx({ face: 1 })).sort(), ['opportunist.reroll', 'sure-outcome.set']);
  assert.deepEqual(actionIds(plotCtx({ face: 3 })).sort(), ['opportunist.reroll', 'sure-outcome.set']);
  assert.deepEqual(actionIds(plotCtx({ face: 6 })), ['opportunist.reroll']);
  spy.system.resources.foc.value = 1;
  assert.deepEqual(actionIds(plotCtx({ face: 1 })), ['opportunist.reroll']);
  spy.system.resources.foc.value = 5;
  assert.deepEqual(actionIds(plotCtx({ state: { by: spy.uuid, kind: 'reroll', rerolls: 1 } })), []);
});

test('Sure Outcome pays 2 focus and the round use, then sets the better face; Prompt mode asks first', async () => {
  const [{ modifier }] = registry.collect('plotDieActions', spy, plotCtx({ face: 1 })).filter((c) => c.modifier.id === 'sure-outcome.set');
  assert.ok(modifier.confirm);
  const set = [];
  await modifier.run({ set: async (face, options) => set.push([face, options]) });
  assert.deepEqual(set, [[4, { by: spy.uuid }]]);
  assert.equal(spy.system.resources.foc.value, 3);
  assert.deepEqual(spy.flags.uses.opportunist, { scope: 'round', count: 1 });
});

test('Sure Outcome gives focus and the use back when the card could not be changed', async () => {
  const [{ modifier }] = registry.collect('plotDieActions', spy, plotCtx({ face: 3 })).filter((c) => c.modifier.id === 'sure-outcome.set');
  await assert.rejects(modifier.run({ set: async () => { throw new Error('no'); } }), /no/);
  assert.equal(spy.system.resources.foc.value, 5);
  assert.equal(spy.flags.uses.opportunist, null);
});
