import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { COMPANION_FLAG, canLink, isNear, linkedUuid } from '../scripts/rules/companion.js';
import { clearCompanion, companionDistance, companionNear, companionWithin, getCompanion, isCompanionOf, ownersOf, setCompanion } from '../scripts/core/companion.js';
import { installWorld, worldActor } from './helpers/envoy.js';
import { uninstallGame } from './helpers/talents.js';

test('a stored link is only a non-empty uuid', () => {
  assert.equal(linkedUuid('Actor.wolf'), 'Actor.wolf');
  assert.equal(linkedUuid(''), null);
  assert.equal(linkedUuid(null), null);
  assert.equal(linkedUuid(42), null);
  assert.equal(COMPANION_FLAG, 'companion');
});

test('nobody is their own companion, and an unknown distance is never near', () => {
  assert.equal(canLink({ uuid: 'A' }, { uuid: 'B' }), true);
  assert.equal(canLink({ uuid: 'A' }, { uuid: 'A' }), false);
  assert.equal(canLink({ uuid: 'A' }, null), false);
  assert.equal(isNear(10, 10), true);
  assert.equal(isNear(10.5, 10), false);
  assert.equal(isNear(null, 10), false);
});

let hunter;
let wolf;
let stranger;

/** A token stand-in with a center, on a grid that measures straight lines in feet. */
const token = (x, y) => ({ center: { x, y }, document: { disposition: 1 } });

beforeEach(() => {
  hunter = worldActor({ uuid: 'Actor.hunter', name: 'Hunter', tokens: [token(0, 0)] });
  wolf = worldActor({ uuid: 'Actor.wolf', name: 'Wolf', type: 'adversary', tokens: [token(5, 0)] });
  stranger = worldActor({ uuid: 'Actor.stranger', name: 'Stranger', tokens: [token(60, 0)] });
  installWorld([hunter, wolf, stranger]);
  globalThis.game.actors = [hunter, wolf, stranger];
  globalThis.game.scenes = [];
  globalThis.canvas = { grid: { measurePath: ([a, b]) => ({ distance: Math.hypot(a.x - b.x, a.y - b.y) }) } };
});
afterEach(() => {
  delete globalThis.canvas;
  uninstallGame();
});

test('a companion is linked through the owner flag and found again from both sides', async () => {
  assert.equal(getCompanion(hunter), null);
  assert.equal(await setCompanion(hunter, wolf), true);
  assert.equal(hunter.flags.companion, 'Actor.wolf');
  assert.equal(getCompanion(hunter), wolf);
  assert.deepEqual(ownersOf(wolf).map((a) => a.uuid), ['Actor.hunter']);
  assert.equal(isCompanionOf(wolf, hunter), true);
  assert.equal(isCompanionOf(stranger, hunter), false);
  assert.deepEqual(ownersOf(stranger), []);
});

test('a link to oneself or to nothing is refused, and the link can be ended', async () => {
  assert.equal(await setCompanion(hunter, hunter), false);
  assert.equal(await setCompanion(hunter, null), false);
  await setCompanion(hunter, wolf);
  assert.equal(await clearCompanion(hunter), true);
  assert.equal(getCompanion(hunter), null);
  assert.deepEqual(ownersOf(wolf), []);
});

test('distance checks use the two tokens, and a missing token is never near', async () => {
  assert.equal(companionDistance(hunter), null, 'no companion yet');
  await setCompanion(hunter, wolf);
  assert.equal(companionDistance(hunter), 5);
  assert.equal(companionWithin(hunter, 10), true);
  assert.equal(companionWithin(hunter, 4), false);
  assert.equal(companionNear(hunter, stranger, 30), false, 'the stranger is 55 feet from the wolf');
  assert.equal(companionNear(hunter, stranger, 60), true);
  wolf.getActiveTokens = () => [];
  assert.equal(companionWithin(hunter, 100), false);
});
