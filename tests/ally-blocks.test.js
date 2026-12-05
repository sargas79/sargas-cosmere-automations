import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { areAllies, inReach } from '../scripts/rules/allies.js';
import { buttonKey, cardOutcome, isTestCard, isUsed, mayHaveFailed } from '../scripts/rules/ally-tests.js';
import { afterGaining } from '../scripts/rules/focus.js';
import { dressedUp, wearsPresentableArmor } from '../scripts/rules/outfit.js';
import { focusBonusFor, giveFocus, registerFocusBonus } from '../scripts/core/focus.js';
import { createRegistry } from '../scripts/core/registry.js';
import { clearFeatures } from '../scripts/core/feature-store.js';
import { MODULE_HOOKS } from '../scripts/constants.js';
import { fakeActor, installGame, uninstallGame } from './helpers/talents.js';

test('player characters are allies of each other, others by shared non-neutral disposition', () => {
  assert.equal(areAllies({ aType: 'character', bType: 'character' }), true);
  assert.equal(areAllies({ aDisposition: 1, bDisposition: 1, aType: 'character', bType: 'adversary' }), true);
  assert.equal(areAllies({ aDisposition: 1, bDisposition: -1 }), false);
  assert.equal(areAllies({ aDisposition: 0, bDisposition: 0 }), false);
  assert.equal(areAllies({}), false);
});

test('a reach filter needs a known distance only when a reach is given', () => {
  assert.equal(inReach(null, null), true);
  assert.equal(inReach(undefined, undefined), true);
  assert.equal(inReach(10, 10), true);
  assert.equal(inReach(15, 10), false);
  assert.equal(inReach(null, 10), false);
});

test('only action and skill cards with a total are tests', () => {
  assert.equal(isTestCard({ type: 'skill', d20Total: 12 }), true);
  assert.equal(isTestCard({ type: 'action', d20Total: 0 }), true);
  assert.equal(isTestCard({ type: 'action', d20Total: null }), false);
  assert.equal(isTestCard({ type: 'chat', d20Total: 12 }), false);
});

test('a card is judged only against targets, and only a certain success hides the help', () => {
  const targets = [{ def: { phy: 12, cog: 14, spi: 16 } }];
  assert.equal(cardOutcome({ total: 9, targets }), 'failure');
  assert.equal(cardOutcome({ total: 17, targets }), 'success');
  assert.equal(cardOutcome({ total: 13, targets }), 'unknown');
  assert.equal(cardOutcome({ total: 13, targets: [] }), 'unknown');
  assert.deepEqual(['failure', 'unknown', 'success'].map(mayHaveFailed), [true, true, false]);
});

test('button keys are flag-safe and remember use per helper', () => {
  const key = buttonKey('Actor.abc123', 'sound-advice');
  assert.match(key, /^[A-Za-z0-9_-]+$/);
  assert.equal(isUsed({ [key]: true }, key), true);
  assert.equal(isUsed({ [key]: true }, buttonKey('Actor.other', 'sound-advice')), false);
  assert.equal(isUsed(undefined, key), false);
});

test('gaining focus stops at the maximum', () => {
  assert.deepEqual(afterGaining(3, 8, 4), { next: 7, gained: 4 });
  assert.deepEqual(afterGaining(6, 8, 4), { next: 8, gained: 2 });
  assert.deepEqual(afterGaining(8, 8, 4), { next: 8, gained: 0 });
  assert.deepEqual(afterGaining(3, undefined, 4), { next: 7, gained: 4 });
  assert.deepEqual(afterGaining(3, 8, -2), { next: 3, gained: 0 });
});

test('only worn Presentable armor counts for the outfit', () => {
  const armor = (system) => ({ type: 'armor', system });
  const presentable = { presentable: { active: true } };
  assert.equal(wearsPresentableArmor([armor({ equipped: true, traits: presentable })]), true);
  assert.equal(wearsPresentableArmor([armor({ alwaysEquipped: true, traits: presentable })]), true);
  assert.equal(wearsPresentableArmor([armor({ equipped: false, traits: presentable })]), false);
  assert.equal(wearsPresentableArmor([armor({ equipped: true, traits: { presentable: { active: false } } })]), false);
  assert.equal(wearsPresentableArmor([{ type: 'weapon', system: { equipped: true, traits: presentable } }]), false);
  assert.equal(dressedUp({ armor: false, toggle: true }), true);
  assert.equal(dressedUp({ armor: true, toggle: undefined }), true);
  assert.equal(dressedUp({ armor: false, toggle: 'yes' }), false);
});

let ally;
let envoy;
beforeEach(() => {
  envoy = fakeActor({ uuid: 'Actor.envoy', name: 'Envoy' });
  ally = fakeActor({ uuid: 'Actor.ally', name: 'Ally', system: { resources: { foc: { value: 3, max: { value: 8 } } } } });
  installGame({ actors: [envoy, ally] });
});
afterEach(() => uninstallGame());

test('focus recovered because of another character picks up what providers add, and is capped by the maximum', async () => {
  registerFocusBonus(({ source }) => (source.uuid === 'Actor.envoy' ? 2 : 0));
  assert.equal(focusBonusFor(envoy, ally, 1), 2);
  assert.equal(focusBonusFor(envoy, envoy, 1), 0, 'not for their own recovery');
  assert.equal(focusBonusFor(ally, envoy, 1), 0);
  assert.equal(focusBonusFor(envoy, ally, 0), 0);
  assert.deepEqual(await giveFocus(ally, 1, { source: envoy }), { gained: 3, bonus: 2 });
  assert.equal(ally.system.resources.foc.value, 6);
  assert.deepEqual(await giveFocus(ally, 5, { source: envoy }), { gained: 2, bonus: 2 });
  assert.equal(ally.system.resources.foc.value, 8);
  assert.deepEqual(await giveFocus(ally, 1), { gained: 0, bonus: 0 });
});

/** A registry wired to a recording stand-in for Hooks. */
function recordingRegistry() {
  clearFeatures();
  const listeners = {};
  const registry = createRegistry({
    hooks: { on: (event, fn) => (listeners[event] ??= []).push(fn) },
    getMode: () => 'auto',
    isModuleActive: () => false,
    onError: (message, err) => assert.fail(`${message}: ${err}`),
  });
  return { registry, listeners };
}

test('the ally-test and Determined hooks reach features of the right characters', () => {
  const { registry, listeners } = recordingRegistry();
  const seen = [];
  registry.register({
    id: 'test.helper',
    group: 'talents.envoy',
    match: { type: 'talent', id: 'sound-advice' },
    hooks: {
      allyTest: (ctx) => seen.push(['allyTest', ctx.actor.name, ctx.roller.name]),
      determinedUsed: (ctx) => seen.push(['determined', ctx.actor.name, ctx.user.name]),
    },
  });
  const helper = fakeActor({ name: 'Helper', talents: ['sound-advice'] });
  const bystander = fakeActor({ name: 'Bystander' });
  listeners[MODULE_HOOKS.allyTest][0]({ actor: helper, roller: ally });
  listeners[MODULE_HOOKS.allyTest][0]({ actor: bystander, roller: ally });
  listeners[MODULE_HOOKS.determinedUsed][0]({ user: ally, candidates: [helper, bystander] });
  assert.deepEqual(seen, [['allyTest', 'Helper', 'Ally'], ['determined', 'Helper', 'Ally']]);
  clearFeatures();
});

test('after-roll hooks find the roller whether the source is an actor or an item', () => {
  const { registry, listeners } = recordingRegistry();
  const seen = [];
  registry.register({
    id: 'test.roll',
    group: 'talents.envoy',
    hooks: { skillRolled: (ctx) => seen.push(['skill', ctx.actor.name]), itemRolled: (ctx) => seen.push(['item', ctx.actor.name, ctx.item.name]) },
  });
  listeners['cosmere-rpg.skillRoll'][0]({}, envoy, {});
  listeners['cosmere-rpg.itemRoll'][0]({}, { name: 'Strike', actor: ally }, {});
  assert.deepEqual(seen, [['skill', 'Envoy'], ['item', 'Ally', 'Strike']]);
  clearFeatures();
});
