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
let prompts;

beforeEach(() => {
  clearFeatures();
  ({ dust, ally, prompts } = setupDustbringer([spiritualHealing]));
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
