import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { fortuneSize, healTotal, rerollLimit, rerollable, spiritualFocus } from '../scripts/rules/truthwatcher.js';
import { clearFeatures } from '../scripts/core/feature-store.js';
import { registry } from '../scripts/core/registry.js';
import { healTargets, spiritualHandler, spiritualHealing } from '../scripts/features/radiant/truthwatcher/spiritual-healing.js';
import { setupDustbringer, teardownDustbringer } from './helpers/dustbringer.js';
import { uninstallGame } from './helpers/talents.js';

test('Spiritual Healing gives half the health as focus, rounded up', () => {
  assert.equal(spiritualFocus(7), 4);
  assert.equal(spiritualFocus(8), 4);
  assert.equal(spiritualFocus(1), 1);
  assert.equal(spiritualFocus(0), 0);
  assert.equal(healTotal([{ damageType: 'heal', total: 5 }, { damageType: 'keen', total: 9 }, { damageType: 'heal', total: 2.9 }]), 7);
  assert.equal(healTotal(null), 0);
});

test('Alter Fortune rolls one d20 plus the tier', () => {
  assert.equal(fortuneSize(1), 2);
  assert.equal(fortuneSize(3), 4);
  assert.equal(fortuneSize(undefined), 1);
});

test('Glimpse the Future rerolls as many dice as the Investiture and the card allow', () => {
  assert.deepEqual(rerollable({ d20: true, plot: true }), ['d20', 'plot']);
  assert.deepEqual(rerollable({ d20: true, plot: false }), ['d20']);
  assert.equal(rerollLimit(5, 2), 2);
  assert.equal(rerollLimit(1, 2), 1);
  assert.equal(rerollLimit(0, 2), 0);
});

let dust;
let ally;
let enemy;
let prompts;

beforeEach(() => {
  clearFeatures();
  ({ dust, ally, enemy, prompts } = setupDustbringer([spiritualHealing]));
  dust.items.push({ type: 'talent', name: 'spiritual-healing', system: { id: 'spiritual-healing' }, effects: [], actor: dust });
  ally.system.resources.foc = { value: 1, max: { value: 6 } };
});
afterEach(() => {
  clearFeatures();
  teardownDustbringer();
  uninstallGame();
});

function healCard(extra = {}) {
  const notes = {};
  const message = {
    id: 'h1',
    uuid: 'ChatMessage.h1',
    documentName: 'ChatMessage',
    isAuthor: true,
    speakerActor: dust,
    itemSource: { actor: dust, uuid: 'Item.heal', system: { id: 'mending-touch' } },
    damageRolls: [{ damageType: 'heal', total: 7 }],
    canUserModify: () => true,
    notes,
    getFlag: (scope, key) => (key === 'message.targets' ? [{ uuid: 'Actor.ally' }] : undefined),
    async setFlag(scope, key, value) {
      notes[key] = value;
    },
    ...extra,
  };
  const before = globalThis.fromUuid;
  globalThis.fromUuid = async (uuid) => (uuid === message.uuid ? message : before(uuid));
  return message;
}

test('a heal card from the character\'s own item gets one offer, with Investiture to pay and the card\'s targets', () => {
  const card = healCard();
  registry.dispatch('renderChatMessage', [card, {}]);
  registry.dispatch('renderChatMessage', [card, {}]);
  assert.equal(prompts.length, 1);
  assert.deepEqual(prompts[0].data.targetUuids, ['Actor.ally']);
  prompts.length = 0;
  dust.system.resources.inv.value = 1;
  registry.dispatch('renderChatMessage', [healCard({ id: 'h2' }), {}]);
  assert.equal(prompts.length, 0, 'not enough Investiture');
  dust.system.resources.inv.value = 5;
  registry.dispatch('renderChatMessage', [healCard({ id: 'h3', damageRolls: [{ damageType: 'keen' }] }), {}]);
  registry.dispatch('renderChatMessage', [healCard({ id: 'h4', itemSource: { actor: ally, system: { id: 'x' } } }), {}]);
  registry.dispatch('renderChatMessage', [healCard({ id: 'h5', isAuthor: false }), {}]);
  assert.equal(prompts.length, 0);
});

test('without card targets the heal goes to the healer', () => {
  assert.deepEqual(healTargets(healCard({ getFlag: () => undefined }), dust), ['Actor.dust']);
});

test('the handler pays 2 Investiture and gives half the heal as focus; undo gives both back', async () => {
  const card = healCard();
  const data = { messageUuid: card.uuid, targetUuids: ['Actor.ally'], use: { consumedInvestiture: 0 } };
  const out = await spiritualHandler.apply({ actor: dust, data });
  assert.equal(dust.system.resources.inv.value, 3);
  assert.equal(ally.system.resources.foc.value, 5);
  assert.equal(out.gains[0].gained, 4);
  assert.ok(card.notes['notes.spiritual-healing']);
  await spiritualHandler.undo({ actor: dust, data, undoData: out });
  assert.equal(dust.system.resources.inv.value, 5);
  assert.equal(ally.system.resources.foc.value, 1);
  assert.equal(card.notes['notes.spiritual-healing'], null);
});

test('Investiture the action already took counts toward the price', async () => {
  const card = healCard();
  await spiritualHandler.apply({ actor: dust, data: { messageUuid: card.uuid, targetUuids: ['Actor.ally'], use: { consumedInvestiture: 2 } } });
  assert.equal(dust.system.resources.inv.value, 5);
});

test('the handler refuses without Investiture or healing', async () => {
  dust.system.resources.inv.value = 1;
  const card = healCard();
  await assert.rejects(() => spiritualHandler.apply({ actor: dust, data: { messageUuid: card.uuid, targetUuids: ['Actor.ally'], use: { consumedInvestiture: 0 } } }), /NoInvestiture/);
  dust.system.resources.inv.value = 5;
  const none = healCard({ id: 'h9', uuid: 'ChatMessage.h9', damageRolls: [{ damageType: 'keen', total: 3 }] });
  await assert.rejects(() => spiritualHandler.apply({ actor: dust, data: { messageUuid: none.uuid, targetUuids: [], use: { consumedInvestiture: 0 } } }), /NoHealing/);
});

/* --- Alter Fortune, Glimpse the Future, Vision Void --- */

import { _testing as poolInternals, editD20, poolHooks, poolValues, registerD20Pool, isImmuneToRerolls } from '../scripts/core/d20-pool.js';
import { alterFortune } from '../scripts/features/radiant/truthwatcher/alter-fortune.js';
import { cardDice, glimpseHandler, glimpseTheFuture } from '../scripts/features/radiant/truthwatcher/glimpse-the-future.js';
import { coveredByVisionVoid, visionVoid } from '../scripts/features/radiant/truthwatcher/vision-void.js';

/** A test card with a d20 (and a plot die) the edit code can change. */
function testCard({ id = 't1', d20 = 5, plot = 3, mod = 4, withPlot = true, speaker } = {}) {
  const die = { faces: 20, results: [{ result: d20, active: true }] };
  const plotDie = { faces: 6, isPlotDie: true, results: [{ result: plot, active: true }] };
  const roll = {
    terms: withPlot ? [die, plotDie] : [die],
    _total: d20 + mod,
    _evaluateTotal() {
      return die.results[0].result + mod;
    },
    get total() {
      return this._total;
    },
  };
  const flags = {};
  const message = {
    id,
    uuid: `ChatMessage.${id}`,
    documentName: 'ChatMessage',
    isAuthor: true,
    speakerActor: speaker,
    rolls: [roll],
    d20Rolls: [roll],
    flags,
    canUserModify: () => true,
    getFlag: (scope, key) => key.split('.').reduce((o, k) => o?.[k], flags),
    async setFlag(scope, key, value) {
      const parts = key.split('.');
      const last = parts.pop();
      parts.reduce((o, k) => (o[k] ??= {}), flags)[last] = value;
    },
    async update(data) {
      for (const [key, value] of Object.entries(data)) {
        if (!key.startsWith('flags.sargas-cosmere-automations.')) continue;
        await message.setFlag('sargas-cosmere-automations', key.slice('flags.sargas-cosmere-automations.'.length), value);
      }
    },
  };
  const before = globalThis.fromUuid;
  globalThis.fromUuid = async (uuid) => (uuid === message.uuid ? message : before(uuid));
  return { message, roll, die, plotDie };
}

test('the pool hooks refill only at the pool\'s own timing', async () => {
  let rolls = 0;
  globalThis.game.users = [];
  globalThis.ChatMessage = { getSpeaker: () => ({}) };
  globalThis.Roll = class {
    constructor(formula) {
      rolls += 1;
      this.formula = formula;
    }
    async evaluate() {
      this.dice = [{ results: [{ result: 9 }, { result: 14 }] }];
      return this;
    }
    async toMessage() {}
  };
  registerD20Pool({ id: 'test-pool', featureId: 'x', label: 'x', size: (actor) => actor.system.tier, refill: 'long-rest', who: ['ally'] });
  const hooks = poolHooks('test-pool');
  hooks.rest({ actor: dust, restType: 'short' });
  hooks.roundStart({ actor: dust });
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(rolls, 0);
  hooks.rest({ actor: dust, restType: 'long' });
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(rolls, 1);
  assert.deepEqual(poolValues(dust, 'test-pool'), [9, 14]);
  poolInternals.pools.delete('test-pool');
});

test('Alter Fortune is a long-rest pool of 1 + tier d20s for allies and enemies', () => {
  assert.ok(alterFortune.hooks.rest && alterFortune.hooks.roundStart);
  const spec = poolInternals.pools.get('alter-fortune');
  assert.deepEqual([spec.refill, spec.who, spec.size(dust)], ['long-rest', ['ally', 'enemy'], 3]);
});

test('a replacement puts the pool number on the d20, spends it, and refuses a second one on the same card', async () => {
  dust.flags.d20Pools = { 'alter-fortune': [17, 3, 17] };
  const { message, roll, die } = testCard({ speaker: ally });
  const result = await editD20(message, [{ die: 'd20', value: 17 }], { noteId: 'n1', noteKey: 'k', key: 'alter-fortune-Actor_dust', spend: { ownerUuid: 'Actor.dust', poolId: 'alter-fortune', value: 17 } });
  assert.equal(result.ok, true);
  assert.equal(die.results[0].result, 17);
  assert.equal(roll.total, 21);
  assert.deepEqual(poolValues(dust, 'alter-fortune'), [3, 17]);
  assert.equal(message.flags.d20Edits['alter-fortune-Actor_dust'].edits[0].from, 5);
  const again = await editD20(message, [{ die: 'd20', value: 3 }], { noteId: 'n2', noteKey: 'k', key: 'alter-fortune-Actor_dust', spend: { ownerUuid: 'Actor.dust', poolId: 'alter-fortune', value: 3 } });
  assert.equal(again.ok, false);
  assert.deepEqual(poolValues(dust, 'alter-fortune'), [3, 17]);
});

test('a number that is not in the pool is refused', async () => {
  dust.flags.d20Pools = { 'alter-fortune': [3] };
  const { message, die } = testCard({ speaker: ally });
  const result = await editD20(message, [{ die: 'd20', value: 20 }], { noteId: 'n1', noteKey: 'k', key: 'k1', spend: { ownerUuid: 'Actor.dust', poolId: 'alter-fortune', value: 20 } });
  assert.equal(result.ok, false);
  assert.equal(die.results[0].result, 5);
});

test('Vision Void covers the holder and allies in spren bond range, and refuses an enemy\'s replacement', async () => {
  dust.items.push({ type: 'talent', name: 'vision-void', system: { id: 'vision-void' }, effects: [], actor: dust });
  registry.register(visionVoid);
  assert.equal(coveredByVisionVoid(dust), true);
  assert.equal(coveredByVisionVoid(ally), true, 'ally 5 feet away is inside the 30-foot range');
  assert.equal(coveredByVisionVoid(enemy), false);
  assert.equal(isImmuneToRerolls(ally, enemy), true);
  assert.equal(isImmuneToRerolls(ally, dust), false, 'an ally of the roller is not an enemy');
  enemy.flags.d20Pools = { 'alter-fortune': [18] };
  const { message, die } = testCard({ speaker: ally });
  const result = await editD20(message, [{ die: 'd20', value: 18 }], { noteId: 'n1', noteKey: 'k', key: 'k2', spend: { ownerUuid: 'Actor.enemy', poolId: 'alter-fortune', value: 18 } });
  assert.equal(result.ok, false);
  assert.equal(die.results[0].result, 5);
  dust.system.skills.dis.rank = 3;
  registry.unregister('talent.vision-void');
  assert.equal(coveredByVisionVoid(ally), false, 'switched off, nobody is covered');
});

test('Vision Void stops covering an ally outside the spren bond range', () => {
  dust.items.push({ type: 'talent', name: 'vision-void', system: { id: 'vision-void' }, effects: [], actor: dust });
  registry.register(visionVoid);
  ally.getActiveTokens = () => [{ center: { x: 500, y: 0 }, document: { disposition: 1 } }];
  assert.equal(coveredByVisionVoid(ally), false);
  registry.unregister('talent.vision-void');
});

test('Glimpse the Future is offered on the character\'s own d20 test, once per card', () => {
  dust.items.push({ type: 'talent', name: 'glimpse-the-future', system: { id: 'glimpse-the-future' }, effects: [], actor: dust });
  registry.register(glimpseTheFuture);
  const { message } = testCard({ speaker: dust });
  message.getFlag = (scope, key) => (key === 'message.type' ? 'skill' : message.flags?.[scope]?.[key]);
  assert.deepEqual(cardDice(message), ['d20', 'plot']);
  registry.dispatch('renderChatMessage', [message, {}]);
  registry.dispatch('renderChatMessage', [message, {}]);
  assert.equal(prompts.filter((p) => p.handler === 'talent.glimpse-the-future.reroll').length, 1);
  prompts.length = 0;
  dust.system.resources.inv.value = 0;
  registry.dispatch('renderChatMessage', [{ ...message, id: 't2' }, {}]);
  assert.equal(prompts.length, 0);
  registry.unregister('talent.glimpse-the-future');
});

test('the Glimpse handler pays one Investiture per die, rerolls them, and undo restores the dice', async () => {
  const { message, roll, die, plotDie } = testCard({ speaker: dust, d20: 5, plot: 1 });
  plotDie.results[0] = { result: 1, active: true, failure: true, count: 2 };
  const faces = [[18], [6]];
  globalThis.Roll = class {
    async evaluate() {
      this.dice = [{ total: faces[0][0] }, { total: faces[1][0] }];
      return this;
    }
  };
  globalThis.foundry.applications.api.DialogV2.prompt = async () => 2;
  dust.system.resources.inv.value = 5;
  const data = { messageUuid: message.uuid };
  const out = await glimpseHandler.apply({ actor: dust, data });
  assert.equal(dust.system.resources.inv.value, 3);
  assert.equal(die.results[0].result, 18);
  assert.deepEqual(plotDie.results[0], { result: 6, active: true, success: true, count: 0 });
  assert.equal(roll.total, 22);
  await glimpseHandler.undo({ actor: dust, data, undoData: out });
  assert.equal(dust.system.resources.inv.value, 5);
  assert.equal(die.results[0].result, 5);
  assert.deepEqual(plotDie.results[0], { result: 1, active: true, failure: true, count: 2 });
  assert.equal(message.flags.d20Edits[out.key], null);
});
