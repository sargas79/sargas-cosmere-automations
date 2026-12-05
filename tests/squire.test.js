import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { SQUIRE_FLAG, canTakeSquire, grantableSurges, normalizeLink, squireRoom } from '../scripts/rules/squire.js';
import { GOAL_COMPLETE, IDEALS, idealLevel, idealOfGoal, parseIdealGoalId } from '../scripts/rules/radiant.js';
import { clearSquire, getSquireLink, radiantHolder, radiantOf, setSquire, squireSpace, squireSurges, squiresOf } from '../scripts/core/squire.js';
import { hasSpoken, idealOfGoalItem, spokenIdeal } from '../scripts/core/ideals.js';
import { installWorld, worldActor } from './helpers/envoy.js';
import { uninstallGame } from './helpers/talents.js';

const GOALS = { 1: 'speak-the-first-ideal-windrunner', 2: 'speak-the-second-ideal', 3: 'speak-the-third-ideal-edgedancer', 4: 'speak-the-fourth-ideal' };
const goal = (id, level) => ({ type: 'goal', system: { id, level } });

test('a stored link needs a Radiant uuid; unknown surges are dropped', () => {
  assert.deepEqual(normalizeLink({ radiant: 'Actor.kal', surges: ['grv', 'nope', 'grv'] }), { radiant: 'Actor.kal', surges: ['grv'] });
  assert.deepEqual(normalizeLink({ radiant: 'Actor.kal' }), { radiant: 'Actor.kal', surges: [] });
  assert.equal(normalizeLink({ surges: ['grv'] }), null);
  assert.equal(normalizeLink(null), null);
  assert.equal(normalizeLink('Actor.kal'), null);
  assert.equal(SQUIRE_FLAG, 'squire');
});

test('nobody is their own squire, and a character with their own spren cannot become one', () => {
  assert.equal(canTakeSquire({ uuid: 'A' }, { uuid: 'B' }), true);
  assert.equal(canTakeSquire({ uuid: 'A' }, { uuid: 'A' }), false);
  assert.equal(canTakeSquire({ uuid: 'A' }, null), false);
  assert.equal(canTakeSquire({ uuid: 'A' }, { uuid: 'B' }, { squireIsRadiant: true }), false);
});

test('only the Radiant\'s own surges can be shared, once each', () => {
  assert.deepEqual(grantableSurges(['grv', 'adh', 'grv'], ['grv']), ['grv']);
  assert.deepEqual(grantableSurges([], ['grv']), []);
});

test('the squire limit equals the Ideal spoken', () => {
  assert.deepEqual(squireRoom({ count: 2, ideal: 3 }), { max: 3, full: false, over: false });
  assert.deepEqual(squireRoom({ count: 3, ideal: 3 }), { max: 3, full: true, over: false });
  assert.deepEqual(squireRoom({ count: 4, ideal: 3 }), { max: 3, full: true, over: true });
  assert.deepEqual(squireRoom({ count: 0, ideal: 0 }), { max: 0, full: true, over: false });
  assert.equal(squireRoom({ count: 0, ideal: 9 }).max, 4);
});

test('Ideal goal ids are read with or without the order suffix', () => {
  assert.deepEqual(parseIdealGoalId('speak-the-first-ideal-windrunner'), { level: 1, order: 'windrunner' });
  assert.deepEqual(parseIdealGoalId('speak-the-second-ideal-windrunner'), { level: 2, order: 'windrunner' });
  assert.deepEqual(parseIdealGoalId('speak-the-fourth-ideal'), { level: 4, order: null });
  assert.equal(parseIdealGoalId('speak-the-fifth-ideal'), null);
  assert.equal(parseIdealGoalId('rescue-the-prisoner'), null);
  assert.equal(parseIdealGoalId('xspeak-the-first-ideal'), null);
  assert.equal(parseIdealGoalId(undefined), null);
});

test('the Ideal spoken is the highest whose goal is complete', () => {
  assert.equal(GOAL_COMPLETE, 3);
  assert.equal(IDEALS.length, 4);
  assert.equal(idealLevel([goal(GOALS[1], 3), goal(GOALS[2], 3), goal(GOALS[3], 1)]), 2);
  assert.equal(idealLevel([goal(GOALS[1], 2)]), 0);
  assert.equal(idealLevel([{ type: 'talent', system: { id: GOALS[1], level: 3 } }]), 0);
  assert.equal(idealLevel(undefined), 0);
  assert.equal(idealOfGoal(goal(GOALS[3], 3)), 3);
  assert.equal(idealOfGoal(goal('something-else', 3)), 0);
});

let radiant;
let sprout;
let sapling;

beforeEach(() => {
  radiant = worldActor({ uuid: 'Actor.radiant', name: 'Radiant' });
  radiant.items = [{ type: 'power', system: { id: 'grv' } }, { type: 'power', system: { id: 'adh' } }, goal(GOALS[1], 3), goal(GOALS[2], 3), goal(GOALS[3], 3)];
  sprout = worldActor({ uuid: 'Actor.sprout', name: 'Sprout' });
  sapling = worldActor({ uuid: 'Actor.sapling', name: 'Sapling' });
  installWorld([radiant, sprout, sapling]);
  globalThis.game.actors = [radiant, sprout, sapling];
  globalThis.game.scenes = [];
});
afterEach(() => uninstallGame());

test('the Ideal and the room for squires come from the actor\'s goal items', () => {
  assert.equal(spokenIdeal(radiant), 3);
  assert.equal(hasSpoken(radiant, 3), true);
  assert.equal(hasSpoken(radiant, 4), false);
  assert.equal(idealOfGoalItem(goal(GOALS[2], 1)), 2);
  assert.deepEqual(squireSpace(radiant), { count: 0, max: 3, full: false, over: false });
});

test('a squire is linked through its own flag, with the surges chosen from the Radiant\'s', async () => {
  assert.equal(getSquireLink(sprout), null);
  assert.equal(await setSquire(radiant, sprout, ['grv', 'ill']), true);
  assert.deepEqual(sprout.flags.squire, { radiant: 'Actor.radiant', surges: ['grv'] });
  assert.equal(radiantOf(sprout), radiant);
  assert.deepEqual(squireSurges(sprout), ['grv']);
  assert.deepEqual(squiresOf(radiant), [sprout]);
  assert.equal(squireSpace(radiant).count, 1);
  assert.equal(await setSquire(radiant, sapling, []), true);
  assert.deepEqual(squiresOf(radiant), [sprout, sapling]);
  assert.equal(await clearSquire(sprout), true);
  assert.deepEqual(squiresOf(radiant), [sapling]);
  assert.equal(radiantOf(sprout), null);
});

test('nobody can be their own squire, and a Radiant with surges cannot be taken as a squire', async () => {
  assert.equal(await setSquire(radiant, radiant, []), false);
  sprout.items = [{ type: 'power', system: { id: 'prg' } }];
  assert.equal(await setSquire(radiant, sprout, []), false);
  assert.equal(sprout.flags.squire, undefined);
});

test('a squire\'s talents come from the Radiant through the link', async () => {
  const owns = (actor) => actor === radiant;
  assert.equal(radiantHolder(radiant, owns), radiant);
  assert.equal(radiantHolder(sprout, owns), null, 'not linked yet');
  await setSquire(radiant, sprout, []);
  assert.equal(radiantHolder(sprout, owns), radiant);
  assert.equal(radiantHolder(sapling, owns), null);
  assert.equal(radiantHolder(null, owns), null);
  assert.equal(radiantHolder(sprout, () => false), null, 'the Radiant lacks the talent too');
});
