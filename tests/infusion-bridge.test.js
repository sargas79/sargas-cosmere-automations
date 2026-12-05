import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { infusedSurges as surgesFrom, infusionMatches as matchesFrom, isInfusedWith, normalizeManual, withManual } from '../scripts/rules/infusion.js';
import { infusedSurges, infusionActive, infusionMatches, isInfused, manualInfusions, setManualInfusion, setManualInfusions } from '../scripts/core/infusion-bridge.js';
import { installWorld, worldActor } from './helpers/envoy.js';
import { uninstallGame } from './helpers/talents.js';

const casters = [
  {
    casterUuid: 'Actor.kal',
    infusions: [
      { id: 'i1', surge: 'grv', kind: 'object', targets: [{ uuid: 'Actor.crate' }] },
      { id: 'i2', surge: 'adh', kind: 'self', targets: [] },
      { id: 'i3', surge: 'prg', kind: 'character', targets: [{ uuid: 'Scene.s.Token.shallan' }] },
    ],
  },
];

test('a character is infused as the caster of a self infusion, as a target, or through an effect that points to one', () => {
  assert.deepEqual(matchesFrom(casters, { uuids: ['Actor.kal'] }, 'adh').map((m) => m.via), ['self']);
  assert.deepEqual(matchesFrom(casters, { uuids: ['Actor.crate'] }, 'grv').map((m) => m.via), ['target']);
  assert.deepEqual(matchesFrom(casters, { uuids: ['Actor.shallan', 'Scene.s.Token.shallan'] }, 'prg').map((m) => m.via), ['target'], 'a token uuid counts');
  const viaEffect = matchesFrom(casters, { uuids: ['Actor.x'], effects: [{ infusionId: 'i1', casterUuid: 'Actor.kal' }] }, 'grv');
  assert.deepEqual(viaEffect.map((m) => m.via), ['effect']);
  assert.equal(viaEffect[0].infusionId, 'i1');
});

test('only the surge asked for counts, a self infusion is not a target, and one infusion is reported once', () => {
  assert.equal(isInfusedWith(casters, { uuids: ['Actor.crate'] }, 'adh'), false);
  assert.equal(isInfusedWith(casters, { uuids: ['Actor.kal'] }, 'grv'), false, 'the caster of an object infusion is not infused');
  const both = matchesFrom(casters, { uuids: ['Actor.crate'], effects: [{ infusionId: 'i1', casterUuid: 'Actor.kal' }] }, 'grv');
  assert.equal(both.length, 1);
  assert.deepEqual(surgesFrom(casters, { uuids: ['Actor.kal', 'Actor.crate'] }), ['grv', 'adh'], 'in the order the infusions are held');
  assert.deepEqual(matchesFrom([], { uuids: ['Actor.kal'] }), []);
});

test('the manual list keeps known surge keys, once, in surge order', () => {
  assert.deepEqual(normalizeManual(['prg', 'grv', 'grv', 'nope']), ['grv', 'prg']);
  assert.deepEqual(normalizeManual('grv'), []);
  assert.deepEqual(withManual(['grv'], 'adh', true), ['adh', 'grv']);
  assert.deepEqual(withManual(['grv', 'adh'], 'grv', false), ['adh']);
  assert.deepEqual(withManual(undefined, 'xx', true), []);
});

let kal;
let crate;
let apiCalls;

beforeEach(() => {
  kal = worldActor({ uuid: 'Actor.kal', name: 'Kal' });
  crate = worldActor({ uuid: 'Actor.crate', name: 'Crate' });
  installWorld([kal, crate]);
  globalThis.game.actors = [kal, crate];
  globalThis.game.scenes = [];
  apiCalls = 0;
});
afterEach(() => uninstallGame());

/** Switches the other module on with an API that serves these infusions. */
function withInfusionModule(byActor) {
  globalThis.game.modules = {
    get: (id) => (id === 'sargas-cosmere-infusion' ? { active: true, api: { getInfusions: (actor) => (apiCalls++, byActor[actor.uuid] ?? []) } } : null),
  };
}

test('without the other module a manual list answers, and the button state is stored on the actor', async () => {
  assert.equal(infusionActive(), false);
  assert.equal(isInfused(kal, 'grv'), false);
  assert.equal(await setManualInfusion(kal, 'grv', true), true);
  assert.equal(await setManualInfusion(kal, 'adh', true), true);
  assert.deepEqual(manualInfusions(kal), ['adh', 'grv']);
  assert.equal(isInfused(kal, 'grv'), true);
  assert.deepEqual(infusedSurges(kal), ['adh', 'grv']);
  assert.deepEqual(infusionMatches(kal, 'grv'), [], 'matches need the other module');
  assert.equal(await setManualInfusion(kal, 'grv', false), true);
  assert.equal(isInfused(kal, 'grv'), false);
  assert.equal(await setManualInfusion(kal, 'nope', true), false);
  assert.equal(await setManualInfusions(kal, ['prg', 'junk']), true);
  assert.deepEqual(manualInfusions(kal), ['prg']);
});

test('with the other module active its infusions answer and the manual list is ignored', () => {
  kal.flags.infused = ['prg'];
  withInfusionModule({ 'Actor.kal': [{ id: 'i1', surge: 'grv', kind: 'object', targets: [{ uuid: 'Actor.crate' }] }, { id: 'i2', surge: 'adh', kind: 'self', targets: [] }] });
  assert.equal(infusionActive(), true);
  assert.equal(isInfused(crate, 'grv'), true);
  assert.equal(isInfused(crate, 'adh'), false);
  assert.equal(isInfused(kal, 'adh'), true, 'self infusion');
  assert.equal(isInfused(kal, 'prg'), false, 'the manual list does not count');
  assert.deepEqual(infusedSurges(kal), ['adh']);
  assert.ok(apiCalls > 0);
});

test('a marker or sub-effect on the target points back to the infusion', () => {
  withInfusionModule({ 'Actor.kal': [{ id: 'i9', surge: 'ill', kind: 'character', targets: [] }] });
  crate.effects.push({ flags: { 'sargas-cosmere-infusion': { sub: { infusionId: 'i9', casterUuid: 'Actor.kal', key: 'x' } } } });
  assert.equal(isInfused(crate, 'ill'), true);
  assert.equal(infusionMatches(crate, 'ill')[0].via, 'effect');
});

test('a failing or missing API means nobody is infused', () => {
  globalThis.game.modules = { get: () => ({ active: true, api: { getInfusions: () => { throw new Error('boom'); } } }) };
  assert.equal(isInfused(kal, 'grv'), false);
  globalThis.game.modules = { get: () => ({ active: true }) };
  assert.equal(infusionActive(), false, 'active without an API falls back to the manual list');
  assert.equal(isInfused(null, 'grv'), false);
});
