import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { appliedMotivationBonus, devotedTargets, zealCandidates } from '../scripts/rules/envoy.js';
import { expiryAtNextRoundEnd, hasExpired } from '../scripts/rules/duration.js';
import { clearFeatures } from '../scripts/core/feature-store.js';
import { registry } from '../scripts/core/registry.js';
import { giveFocus } from '../scripts/core/focus.js';
import { rousingHandler, rousingPresence } from '../scripts/features/talents/envoy/rousing-presence.js';
import { appliedMotivation, composed, customaryGarb, devotedHandler, devotedPresence, galvanize, galvanizeHandler, inspiredZeal, sageCounsel, stalwartHandler, stalwartPresence, zealHandler } from '../scripts/features/talents/envoy/faithful.js';
import { giveStatus, installWorld, worldActor } from './helpers/envoy.js';
import { uninstallGame } from './helpers/talents.js';

test('Applied Motivation adds half the Lore ranks, rounded up', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(appliedMotivationBonus), [0, 1, 1, 2, 2, 3]);
  assert.equal(appliedMotivationBonus(-2), 0);
});

test('Devoted Presence looks only at the four conditions it can lift', () => {
  const plan = devotedTargets([
    { uuid: 'A.one', statuses: new Set(['prone', 'stunned', 'empowered']) },
    { uuid: 'A.two', statuses: new Set(['empowered']) },
    { uuid: 'A.three', statuses: ['surprised'] },
  ]);
  assert.deepEqual(plan, [{ uuid: 'A.one', conditions: ['prone', 'stunned'] }, { uuid: 'A.three', conditions: ['surprised'] }]);
});

test('Inspired Zeal leaves out the ally who used Determined', () => {
  assert.deepEqual(zealCandidates([{ uuid: 'A.1' }, { uuid: 'A.2' }], 'A.1'), [{ uuid: 'A.2' }]);
});

test('"until the end of the next round" is the first phase of the round after next', () => {
  const expiry = expiryAtNextRoundEnd(3);
  assert.deepEqual(expiry, { kind: 'phase', round: 5, phase: 'fastPC' });
  assert.equal(hasExpired(expiry, { type: 'phaseStart', round: 4, phase: 'slowNPC' }), false);
  assert.equal(hasExpired(expiry, { type: 'phaseStart', round: 5, phase: 'fastPC' }), true);
});

let envoy;
let ally;
let friend;
let prompts;

const TALENTS = ['rousing-presence', 'applied-motivation', 'composed', 'customary-garb', 'devoted-presence', 'stalwart-presence', 'galvanize', 'inspired-zeal', 'sage-counsel'];

beforeEach(() => {
  clearFeatures();
  envoy = worldActor({ uuid: 'Actor.envoy', name: 'Envoy', talents: TALENTS, system: { tier: 2, skills: { lor: { rank: 3 }, dis: { rank: 3 } }, resources: { foc: { value: 5, max: { value: 8 } } } } });
  ally = worldActor({ uuid: 'Actor.ally', name: 'Ally', system: { recovery: { die: { value: 'd6' } }, resources: { foc: { value: 1, max: { value: 6 } } } } });
  friend = worldActor({ uuid: 'Actor.friend', name: 'Friend', system: { resources: { foc: { value: 0, max: { value: 6 } } } } });
  installWorld([envoy, ally, friend]);
  globalThis.game.combat = [...globalThis.game.combats][0];
  globalThis.game.combat.combatants.forEach((c, i) => (c.id = `c${i}`));
  globalThis.game.combats = [globalThis.game.combat];
  globalThis.canvas = { scene: { tokens: [{ actor: envoy }, { actor: ally }, { actor: friend }] } };
  prompts = [];
  registry.setContextBinder((ctx) => {
    ctx.prompt = (options) => prompts.push({ ...options, featureId: ctx.feature.id });
  });
  for (const feature of [rousingPresence, appliedMotivation, composed, customaryGarb, devotedPresence, stalwartPresence, galvanize, inspiredZeal, sageCounsel]) registry.register(feature);
});
afterEach(() => {
  clearFeatures();
  registry.setContextBinder(() => {});
  delete globalThis.canvas;
  delete globalThis.Roll;
  delete globalThis.ChatMessage;
  uninstallGame();
});

const specsOf = (id, actor = envoy) => registry.effectsFor(actor).find((e) => e.feature.id === id).specs;

test('Applied Motivation adds to focus the Envoy restores for others, never to their own', async () => {
  assert.deepEqual(await giveFocus(ally, 1, { source: envoy }), { gained: 3, bonus: 2 });
  assert.equal(ally.system.resources.foc.value, 4);
  assert.deepEqual(await giveFocus(envoy, 1, { source: envoy }), { gained: 1, bonus: 0 });
  assert.deepEqual(await giveFocus(friend, 1, { source: ally }), { gained: 1, bonus: 0 });
});

test('Applied Motivation does nothing when switched off', async () => {
  globalThis.game.settings.get = () => ({ 'talent.applied-motivation': 'off' });
  assert.deepEqual(await giveFocus(friend, 1, { source: envoy }), { gained: 1, bonus: 0 });
});

test('Composed raises maximum focus by the tier unless the item already does', () => {
  assert.deepEqual(specsOf('talent.composed')[0].changes, [{ key: 'system.resources.foc.max.bonus', mode: 2, value: '2' }]);
  envoy.system.tier = 3;
  assert.equal(specsOf('talent.composed')[0].changes[0].value, '3');
  envoy.system.tier = 0;
  assert.deepEqual(specsOf('talent.composed'), []);
  envoy.system.tier = 2;
  envoy.items.find((i) => i.system.id === 'composed').effects = [{ transfer: true, changes: [{ key: 'system.resources.foc.max.bonus', mode: 2, value: '2' }] }];
  assert.deepEqual(specsOf('talent.composed'), []);
});

test('Customary Garb adds 2 to Physical and Spiritual defense only while dressed for it', () => {
  assert.deepEqual(specsOf('talent.customary-garb'), []);
  envoy.flags.outfit = { appropriate: true };
  assert.deepEqual(specsOf('talent.customary-garb')[0].changes.map((c) => [c.key, c.value]), [['system.defenses.phy.bonus', '2'], ['system.defenses.spi.bonus', '2']]);
  envoy.flags.outfit = { fashionable: true };
  assert.deepEqual(specsOf('talent.customary-garb'), [], 'fashionable clothing is Well Dressed, not Customary Garb');
  envoy.items.push({ type: 'armor', system: { equipped: true, traits: { presentable: { active: true } } }, effects: [] });
  assert.equal(specsOf('talent.customary-garb').length, 1);
});

const rousing = (targets, extra = {}) => ({ actor: envoy, targets, condition: 'determined', source: 'use', ...extra });

test('Devoted Presence offers to lift the listed conditions, one focus per target that has any', async () => {
  registry.dispatch('rousingPresence', [rousing([ally, friend])]);
  assert.equal(prompts.filter((p) => p.handler === 'talent.devoted-presence.lift').length, 0);
  giveStatus(ally, 'prone');
  giveStatus(ally, 'slowed');
  giveStatus(ally, 'empowered');
  registry.dispatch('rousingPresence', [rousing([ally, friend])]);
  const card = prompts.find((p) => p.handler === 'talent.devoted-presence.lift');
  assert.deepEqual(card.data, { targetUuids: ['Actor.ally'] });
  const out = await devotedHandler.apply({ actor: envoy, data: card.data });
  assert.equal(out.cost, 1);
  assert.equal(envoy.system.resources.foc.value, 4);
  assert.equal(ally.statuses.has('prone'), false);
  assert.equal(ally.statuses.has('slowed'), false);
  assert.equal(ally.statuses.has('empowered'), true, 'other conditions stay');
});

test('Devoted Presence fails without the focus and lifts nothing', async () => {
  giveStatus(ally, 'stunned');
  envoy.system.resources.foc.value = 0;
  await assert.rejects(() => devotedHandler.apply({ actor: envoy, data: { targetUuids: ['Actor.ally'] } }));
  assert.equal(ally.statuses.has('stunned'), true);
});

test('Stalwart Presence gives +2 to the chosen defense through the next round, and undo takes it back', async () => {
  registry.dispatch('rousingPresence', [rousing([ally, friend])]);
  const card = prompts.find((p) => p.handler === 'talent.stalwart-presence.bolster');
  assert.deepEqual(card.data, { targetUuids: ['Actor.ally', 'Actor.friend'] });
  globalThis.foundry.applications = { api: { DialogV2: { prompt: async () => 'cog' } } };
  const out = await stalwartHandler.apply({ actor: envoy, data: card.data });
  assert.equal(out.cost, 2);
  assert.equal(envoy.system.resources.foc.value, 3);
  const effect = ally.effects[0];
  assert.deepEqual(effect.changes, [{ key: 'system.defenses.cog.bonus', mode: 2, value: '2' }]);
  assert.deepEqual(effect.flags['sargas-cosmere-automations'].effect.expires, { kind: 'phase', round: 3, phase: 'fastPC' });
  await stalwartHandler.undo({ actor: envoy, undoData: out });
  assert.equal(ally.effects.length, 0);
  assert.equal(friend.effects.length, 0);
  assert.equal(envoy.system.resources.foc.value, 5);
});

test('Stalwart Presence needs a started combat and a choice', async () => {
  globalThis.foundry.applications = { api: { DialogV2: { prompt: async () => 'spi' } } };
  globalThis.game.combats = [];
  assert.deepEqual(await stalwartHandler.apply({ actor: envoy, data: { targetUuids: ['Actor.ally'] } }), {});
  assert.equal(envoy.system.resources.foc.value, 5);
  globalThis.game.combats = [globalThis.game.combat];
  globalThis.foundry.applications.api.DialogV2.prompt = async () => null;
  await assert.rejects(() => stalwartHandler.apply({ actor: envoy, data: { targetUuids: ['Actor.ally'] } }));
  assert.equal(envoy.system.resources.foc.value, 5);
});

test('Galvanize rolls the ally recovery die and restores that much focus with Applied Motivation on top', async () => {
  globalThis.game.user.targets = new Set([{ actor: ally }]);
  registry.dispatch('useItem', [{ actor: envoy, system: { id: 'galvanize' } }, {}]);
  assert.deepEqual(prompts[0].data, { targetUuid: 'Actor.ally' });
  let rolled;
  globalThis.Roll = { create: (formula) => ({ formula, total: 3, evaluate: async () => {}, toMessage: async () => { rolled = formula; } }) };
  globalThis.ChatMessage = { getSpeaker: () => ({}) };
  const out = await galvanizeHandler.apply({ actor: envoy, data: prompts[0].data });
  assert.equal(rolled, 'd6');
  assert.equal(out.gained, 5, '3 + 2 from Applied Motivation, within the maximum of 6 from 1');
  assert.equal(ally.system.resources.foc.value, 6);
});

test('Galvanize fails for a target without a recovery die', async () => {
  globalThis.Roll = { create: () => ({}) };
  await assert.rejects(() => galvanizeHandler.apply({ actor: envoy, data: { targetUuid: 'Actor.friend' } }));
});

test('Galvanize ignores other actions', () => {
  registry.dispatch('useItem', [{ actor: envoy, system: { id: 'strike' } }, {}]);
  assert.equal(prompts.length, 0);
});

test('Inspired Zeal is offered to other allies when an ally uses Determined, once per card', () => {
  const payload = { user: ally, message: { id: 'm1' }, candidates: [envoy, friend] };
  registry.dispatch('determinedUsed', [payload]);
  registry.dispatch('determinedUsed', [payload]);
  assert.equal(prompts.length, 1);
  assert.equal(prompts[0].handler, 'talent.inspired-zeal.share');
  assert.deepEqual(prompts[0].data, { userUuid: 'Actor.ally' });
});

test('Inspired Zeal gives 1 focus to each chosen ally other than the one who used Determined', async () => {
  let offered;
  globalThis.foundry.applications = {
    api: {
      DialogV2: {
        prompt: async ({ content }) => {
          offered = content;
          return ['Actor.friend'];
        },
      },
    },
  };
  const out = await zealHandler.apply({ actor: envoy, data: { userUuid: 'Actor.ally' } });
  assert.equal(out.count, 1);
  assert.equal(friend.system.resources.foc.value, 1 + 2, 'one focus plus Applied Motivation');
  assert.ok(offered.includes('Actor.friend') && !offered.includes('Actor.ally'));
});

test('Sage Counsel offers Rousing Presence on the aided ally for 1 focus, and only after Aid', async () => {
  globalThis.game.user.targets = new Set([{ actor: ally }]);
  registry.dispatch('useItem', [{ actor: envoy, system: { id: 'strike' } }, {}]);
  assert.equal(prompts.length, 0);
  registry.dispatch('useItem', [{ actor: envoy, system: { id: 'aid' } }, {}]);
  assert.equal(prompts.length, 1);
  assert.equal(prompts[0].handler, 'talent.rousing-presence.apply');
  assert.deepEqual(prompts[0].data, { targetUuids: ['Actor.ally'], cost: 1, source: 'sage-counsel' });
  await rousingHandler.apply({ actor: envoy, data: prompts[0].data });
  assert.equal(ally.statuses.has('determined'), true);
  assert.equal(envoy.system.resources.foc.value, 4);
});

test('Sage Counsel ignores an Aid with no other ally targeted', () => {
  globalThis.game.user.targets = new Set([{ actor: envoy }]);
  registry.dispatch('useItem', [{ actor: envoy, system: { id: 'aid' } }, {}]);
  assert.equal(prompts.length, 0);
});

test('the riders each see the Rousing Presence hook', () => {
  registry.dispatch('rousingPresence', [rousing([ally])]);
  assert.deepEqual(prompts.map((p) => p.featureId).sort(), ['talent.stalwart-presence']);
  giveStatus(ally, 'surprised');
  prompts.length = 0;
  registry.dispatch('rousingPresence', [rousing([ally])]);
  assert.deepEqual(prompts.map((p) => p.featureId).sort(), ['talent.devoted-presence', 'talent.stalwart-presence']);
});
