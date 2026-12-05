import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { isOverwhelmTest, overwhelmBonus } from '../scripts/rules/scholar.js';
import { clearFeatures } from '../scripts/core/feature-store.js';
import { registry } from '../scripts/core/registry.js';
import { overwhelmHandler, overwhelmWithDetail } from '../scripts/features/talents/scholar/artifabrian.js';
import { uninstallGame } from './helpers/talents.js';
import { installWorld, worldActor } from './helpers/envoy.js';

test('Overwhelm With Detail applies to cognitive and spiritual tests that are neither Lore nor attacks', () => {
  assert.equal(isOverwhelmTest({ attributeId: 'pre', skillId: 'prs', isAttack: false }), true);
  assert.equal(isOverwhelmTest({ attributeId: 'int', skillId: 'ded', isAttack: false }), true);
  assert.equal(isOverwhelmTest({ attributeId: 'int', skillId: 'lor', isAttack: false }), false);
  assert.equal(isOverwhelmTest({ attributeId: 'str', skillId: 'ath', isAttack: false }), false);
  assert.equal(isOverwhelmTest({ attributeId: 'wil', skillId: 'dis', isAttack: true }), false);
  assert.equal(isOverwhelmTest({ attributeId: null, skillId: null, isAttack: false }), false);
});

test('the swap adds how much better Lore is, never a penalty', () => {
  assert.equal(overwhelmBonus({ loreMod: 5, skillMod: 2 }), 3);
  assert.equal(overwhelmBonus({ loreMod: 2, skillMod: 5 }), 0);
  assert.equal(overwhelmBonus({ loreMod: 3, skillMod: 3 }), 0);
});

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
let scholar;
let prompts;
let flagWrites;

function d20Card(extra = {}) {
  const d20 = { total: 11, terms: [{ faces: 20, total: 9 }], _total: 11, resetFormula() {}, _evaluateTotal() { return 14; }, data: { skill: { id: 'prs', attribute: 'pre' } } };
  const flags = {};
  const message = {
    id: 'm1',
    uuid: 'ChatMessage.m1',
    documentName: 'ChatMessage',
    isAuthor: true,
    rolls: [d20],
    d20Rolls: [d20],
    damageRolls: [],
    updates: [],
    canUserModify: () => true,
    getFlag: (scope, key) => (scope === 'cosmere-rpg' && key === 'message.type' ? 'skill' : flags[key]),
    async update(data) {
      this.updates.push(data);
      for (const [k, v] of Object.entries(data)) if (k.startsWith('flags.sargas-cosmere-automations.')) flags[k.replace('flags.sargas-cosmere-automations.', '')] = v;
    },
    async setFlag(scope, key, value) {
      flagWrites.push([key, value]);
      flags[key] = value;
    },
    ...extra,
  };
  return message;
}

beforeEach(() => {
  clearFeatures();
  scholar = worldActor({ uuid: 'Actor.scholar', name: 'Scholar', talents: ['overwhelm-with-detail'], system: { resources: { foc: { value: 4, max: { value: 6 } } }, skills: { lor: { mod: { value: 6 } }, prs: { mod: { value: 2 } }, ded: { mod: { value: 7 } } } } });
  installWorld([scholar]);
  prompts = [];
  flagWrites = [];
  registry.setContextBinder((ctx) => {
    ctx.prompt = (options) => prompts.push({ ...options, featureId: ctx.feature.id });
  });
  registry.register(overwhelmWithDetail);
  globalThis.foundry.dice = { terms: { OperatorTerm: class {}, NumericTerm: class {} } };
});
afterEach(() => {
  clearFeatures();
  registry.setContextBinder(() => {});
  uninstallGame();
});

test('a card of the character\'s own test where Lore is better offers the swap, once', async () => {
  const message = d20Card();
  globalThis.fromUuid = async () => message;
  registry.dispatch('renderChatMessage', [message, {}]);
  // the speaker is read from the message
  assert.equal(prompts.length, 0, 'the adapter reads the speaker, which this fake card does not have');
  message.speakerActor = scholar;
  registry.dispatch('renderChatMessage', [message, {}]);
  assert.equal(prompts.length, 1);
  assert.deepEqual(prompts[0].data, { messageUuid: 'ChatMessage.m1', bonus: 4 });
  await tick();
  assert.deepEqual(flagWrites.length, 1);
  registry.dispatch('renderChatMessage', [message, {}]);
  assert.equal(prompts.length, 1, 'offered once per card');
  await tick();
});

test('no offer when Lore is not better, focus is short, the card is someone else\'s, or the test is excluded', async () => {
  const offer = (extra, mutate) => {
    const message = d20Card({ speakerActor: scholar, id: `m${Math.random()}`, ...extra });
    mutate?.(message);
    registry.dispatch('renderChatMessage', [message, {}]);
  };
  offer({}, (m) => (m.rolls[0].data.skill = { id: 'ded', attribute: 'int' }));
  offer({}, (m) => (m.rolls[0].data.skill = { id: 'lor', attribute: 'int' }));
  offer({ isAuthor: false });
  offer({ damageRolls: [{}] });
  scholar.system.resources.foc.value = 1;
  offer({});
  assert.equal(prompts.length, 0);
  await tick();
});

test('the handler pays 2 focus and adds the difference to the d20; it gives the focus back when the roll cannot change', async () => {
  const message = d20Card();
  globalThis.fromUuid = async (uuid) => (uuid === message.uuid ? message : scholar);
  const out = await overwhelmHandler.apply({ actor: scholar, data: { messageUuid: message.uuid, bonus: 4 } });
  assert.deepEqual(out, { bonus: 4 });
  assert.equal(scholar.system.resources.foc.value, 2);
  assert.deepEqual(message.updates[0]['flags.sargas-cosmere-automations.riders.overwhelm-with-detail'], { label: 'SARGAS_CA.Talents.OverwhelmWithDetail.Label', amount: 4 });
  assert.equal(await overwhelmHandler.apply({ actor: scholar, data: { messageUuid: message.uuid, bonus: 4 } }).then(() => scholar.system.resources.foc.value), 2, 'a second press pays nothing');

  const broken = d20Card({ d20Rolls: [], rolls: [] });
  globalThis.fromUuid = async (uuid) => (uuid === broken.uuid ? broken : scholar);
  await assert.rejects(() => overwhelmHandler.apply({ actor: scholar, data: { messageUuid: broken.uuid, bonus: 4 } }), /attack roll/);
  assert.equal(scholar.system.resources.foc.value, 2, 'refunded');
});
