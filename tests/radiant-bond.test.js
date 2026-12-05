import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { WOUND_COST, woundCost } from '../scripts/rules/radiant.js';
import { clearFeatures } from '../scripts/core/feature-store.js';
import { registry } from '../scripts/core/registry.js';
import { currentInvestiture, refundInvestiture, spendInvestiture } from '../scripts/core/investiture.js';
import { sprenBondRange } from '../scripts/core/surges.js';
import { getSquireLink, squiresOf } from '../scripts/core/squire.js';
import { deepenedBond, healableInjuries, invested, takeSquire, takeSquireHandler, woundHandler, woundRegeneration } from '../scripts/features/radiant/core/bond.js';
import { installWorld, worldActor } from './helpers/envoy.js';
import { uninstallGame } from './helpers/talents.js';

test('Wound Regeneration costs 2 Investiture for a temporary injury and 3 for a permanent one, and never heals death', () => {
  assert.deepEqual(WOUND_COST, { temporary: 2, permanent: 3 });
  assert.equal(woundCost('temporary'), 2);
  assert.equal(woundCost('permanent'), 3);
  assert.equal(woundCost('other'), null);
});

let radiant;
let sprout;
let sapling;
let squires;
let docs;
let prompts;
let answers;
let notes;

const injury = (uuid, type, remaining = null) => {
  const item = {
    type: 'injury',
    uuid,
    name: uuid,
    documentName: 'Item',
    deleted: false,
    system: { type, duration: { remaining } },
    canUserModify: () => true,
    async delete() {
      item.deleted = true;
    },
  };
  docs.set(uuid, item);
  return item;
};
const goal = (id) => ({ type: 'goal', system: { id, level: 3 } });

beforeEach(() => {
  clearFeatures();
  docs = new Map();
  radiant = worldActor({ uuid: 'Actor.radiant', name: 'Radiant', talents: ['invested', 'deepened-bond', 'take-squire', 'wound-regeneration'], system: { tier: 2, resources: { inv: { value: 4, max: { value: 6 } } } } });
  sprout = worldActor({ uuid: 'Actor.sprout', name: 'Sprout' });
  sapling = worldActor({ uuid: 'Actor.sapling', name: 'Sapling' });
  radiant.items.push({ type: 'power', system: { id: 'grv' } }, { type: 'power', system: { id: 'adh' } }, goal('speak-the-first-ideal'), goal('speak-the-second-ideal'), goal('speak-the-third-ideal'));
  squires = ['a', 'b', 'c'].map((name) => worldActor({ uuid: `Actor.${name}`, name }));
  installWorld([radiant, sprout, sapling, ...squires]);
  const byUuid = globalThis.fromUuid;
  globalThis.fromUuid = async (uuid) => docs.get(uuid) ?? byUuid(uuid);
  globalThis.game.actors = [radiant, sprout, sapling, ...squires];
  globalThis.game.scenes = [];
  prompts = [];
  notes = globalThis.ui.notifications;
  answers = [];
  globalThis.foundry = { ...globalThis.foundry, applications: { api: { DialogV2: { prompt: async () => answers.shift() } } } };
  registry.setContextBinder((ctx) => {
    ctx.prompt = (options) => prompts.push({ ...options, featureId: ctx.feature.id });
  });
  for (const feature of [invested, deepenedBond, takeSquire, woundRegeneration]) registry.register(feature);
});
afterEach(() => {
  clearFeatures();
  registry.setContextBinder(() => {});
  uninstallGame();
});

const specsOf = (id, actor = radiant) => registry.effectsFor(actor).find((e) => e.feature.id === id).specs;
const target = (...actors) => (globalThis.game.user.targets = new Set(actors.map((actor) => ({ actor }))));

test('Invested raises maximum Investiture by the tier unless the item already does', () => {
  assert.deepEqual(specsOf('talent.invested')[0].changes, [{ key: 'system.resources.inv.max.bonus', mode: 2, value: '2' }]);
  radiant.system.tier = 4;
  assert.equal(specsOf('talent.invested')[0].changes[0].value, '4');
  radiant.system.tier = 0;
  assert.deepEqual(specsOf('talent.invested'), []);
  radiant.system.tier = 2;
  radiant.items.find((i) => i.system.id === 'invested').effects = [{ transfer: true, changes: [{ key: 'system.resources.inv.max.bonus', mode: 2, value: '2' }] }];
  assert.deepEqual(specsOf('talent.invested'), []);
});

test('Deepened Bond widens the spren bond range to 100 feet, and only while the feature is on', () => {
  assert.equal(sprenBondRange(radiant), 100);
  assert.equal(sprenBondRange(sprout), 30);
  globalThis.game.settings.get = () => ({ 'talent.deepened-bond': 'off' });
  assert.equal(sprenBondRange(radiant), 30);
});

test('Investiture is paid through the relay and refunded up to the maximum', async () => {
  assert.equal(currentInvestiture(radiant), 4);
  assert.equal(await spendInvestiture(radiant, 5), false);
  assert.equal(await spendInvestiture(radiant, 3), true);
  assert.equal(currentInvestiture(radiant), 1);
  await refundInvestiture(radiant, 9);
  assert.equal(currentInvestiture(radiant), 6);
});

test('Take Squire links the targeted character and the surges picked from the Radiant\'s own', async () => {
  target(sprout);
  answers.push(['grv', 'ill']);
  const out = await takeSquireHandler.apply({ actor: radiant });
  assert.deepEqual(getSquireLink(sprout), { radiant: 'Actor.radiant', surges: ['grv'] });
  assert.equal(out.squireUuid, 'Actor.sprout');
  assert.equal(out.previous, null);
  await takeSquireHandler.undo({ undoData: out });
  assert.equal(getSquireLink(sprout), null);
});

test('Take Squire needs a target, and with several targets asks which one', async () => {
  target();
  await assert.rejects(() => takeSquireHandler.apply({ actor: radiant }), /NeedTarget/);
  target(sprout, sapling);
  answers.push('Actor.sapling', []);
  await takeSquireHandler.apply({ actor: radiant });
  assert.deepEqual(squiresOf(radiant), [sapling]);
  assert.deepEqual(getSquireLink(sapling).surges, []);
});

test('at the squire limit Take Squire warns and dismisses the squire the player picks', async () => {
  for (const squire of squires) squire.flags.squire = { radiant: 'Actor.radiant', surges: [] };
  target(sprout);
  answers.push('Actor.b', []);
  const warned = [];
  globalThis.ui.notifications.warn = (message) => warned.push(message);
  const out = await takeSquireHandler.apply({ actor: radiant });
  assert.equal(warned.length, 1);
  assert.match(warned[0], /Full/);
  assert.equal(getSquireLink(squires[1]), null, 'b was dismissed');
  assert.deepEqual(squiresOf(radiant).map((a) => a.name).sort(), ['Sprout', 'a', 'c']);
  await takeSquireHandler.undo({ undoData: out });
  assert.deepEqual(getSquireLink(squires[1]), { radiant: 'Actor.radiant', surges: [] }, 'undo brings b back');
  assert.equal(getSquireLink(sprout), null);
});

test('cancelling the dismissal at the limit changes nothing', async () => {
  for (const squire of squires) squire.flags.squire = { radiant: 'Actor.radiant', surges: [] };
  target(sprout);
  answers.push(null);
  await assert.rejects(() => takeSquireHandler.apply({ actor: radiant }), /Cancelled/);
  assert.equal(squiresOf(radiant).length, 3);
  assert.equal(getSquireLink(sprout), null);
});

test('using the Take Squire talent raises the prompt, other items do not', () => {
  registry.dispatch('useItem', [{ actor: radiant, type: 'talent', system: { id: 'take-squire' } }, {}]);
  assert.equal(prompts.length, 1);
  assert.equal(prompts[0].handler, 'talent.take-squire.link');
  registry.dispatch('useItem', [{ actor: radiant, system: { id: 'something-else' } }, {}]);
  assert.equal(prompts.length, 1);
});

test('only injuries the Radiant can pay for are offered, by what is left', () => {
  radiant.items.push(injury('Item.flesh', 'flesh_wound', 1), injury('Item.perm', 'permanent_injury'), injury('Item.dead', 'death'));
  assert.deepEqual(healableInjuries(radiant).map(({ injury: i, cost }) => [i.uuid, cost]), [['Item.flesh', 2], ['Item.perm', 3]]);
  radiant.system.resources.inv.value = 2;
  assert.deepEqual(healableInjuries(radiant).map(({ injury: i }) => i.uuid), ['Item.flesh']);
  radiant.system.resources.inv.value = 1;
  assert.deepEqual(healableInjuries(radiant), []);
});

test('Regenerate offers Wound Regeneration only with an injury to heal and Investiture to pay', () => {
  const regenerate = { actor: radiant, system: { id: 'regenerate' } };
  registry.dispatch('useItem', [regenerate, {}]);
  assert.equal(prompts.length, 0, 'no injury');
  radiant.items.push(injury('Item.flesh', 'flesh_wound', 1));
  registry.dispatch('useItem', [{ actor: radiant, system: { id: 'enhance' } }, {}]);
  assert.equal(prompts.length, 0, 'not Regenerate');
  registry.dispatch('useItem', [regenerate, {}]);
  assert.equal(prompts.length, 1);
  assert.equal(prompts[0].handler, 'talent.wound-regeneration.heal');
  registry.dispatch('useItem', [{ actor: sprout, system: { id: 'regenerate' } }, {}]);
  assert.equal(prompts.length, 1, 'a character without the talent is not asked');
});

test('Wound Regeneration spends the Investiture and removes the chosen injury', async () => {
  const flesh = injury('Item.flesh', 'flesh_wound', 1);
  const perm = injury('Item.perm', 'permanent_injury');
  radiant.items.push(flesh, perm);
  answers.push('Item.perm');
  const out = await woundHandler.apply({ actor: radiant });
  assert.deepEqual(out, { cost: 3, charged: 3, name: 'Item.perm' });
  assert.equal(perm.deleted, true);
  assert.equal(flesh.deleted, false);
  assert.equal(currentInvestiture(radiant), 1);
});

test('Wound Regeneration refuses when nothing can be paid, and gives the Investiture back if the injury cannot be removed', async () => {
  await assert.rejects(() => woundHandler.apply({ actor: radiant }), /Nothing/);
  const stuck = injury('Item.stuck', 'shallow_injury', 2);
  stuck.canUserModify = () => false;
  stuck.delete = async () => {
    throw new Error('refused');
  };
  radiant.items.push(stuck);
  answers.push('Item.stuck');
  await assert.rejects(() => woundHandler.apply({ actor: radiant }), /Failed/);
  assert.equal(currentInvestiture(radiant), 4, 'refunded');
  answers.push(null);
  await assert.rejects(() => woundHandler.apply({ actor: radiant }), /Cancelled/);
  assert.equal(currentInvestiture(radiant), 4);
  assert.ok(notes);
});
