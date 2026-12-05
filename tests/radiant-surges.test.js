import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { SPREN_RANGE, SPREN_RANGE_FLAG, SURGE_KEYS, isSurgeKey, modifierFrom, rankFrom, sprenRangeFrom, surgesOf, widestRange } from '../scripts/rules/surges.js';
import { radiantSurges, registerSprenRange, sprenBondRange, surgeModifier, surgeRank, withinSprenBond } from '../scripts/core/surges.js';
import { installWorld, worldActor } from './helpers/envoy.js';
import { uninstallGame } from './helpers/talents.js';

test('there are ten surge keys and only those are surge keys', () => {
  assert.equal(SURGE_KEYS.length, 10);
  assert.equal(isSurgeKey('grv'), true);
  assert.equal(isSurgeKey('ath'), false);
  assert.equal(isSurgeKey(undefined), false);
});

test('the spren bond range is 30 feet unless a usable value is stored', () => {
  assert.equal(SPREN_RANGE.base, 30);
  assert.equal(SPREN_RANGE.deepened, 100);
  assert.equal(sprenRangeFrom(undefined), 30);
  assert.equal(sprenRangeFrom(null), 30);
  assert.equal(sprenRangeFrom('x'), 30);
  assert.equal(sprenRangeFrom(0), 30);
  assert.equal(sprenRangeFrom(100), 100);
  assert.equal(sprenRangeFrom('100'), 100);
});

test('the widest usable range wins and never drops below the base', () => {
  assert.equal(widestRange([]), 30);
  assert.equal(widestRange([30, 100, 60]), 100);
  assert.equal(widestRange([10, 'x', null]), 30);
});

test('ranks are whole numbers of at least 0, and a hand-made modifier adds the attribute', () => {
  assert.equal(rankFrom({ grv: { rank: 3 } }, 'grv'), 3);
  assert.equal(rankFrom({ grv: { rank: -2 } }, 'grv'), 0);
  assert.equal(rankFrom({ grv: { rank: 2.8 } }, 'grv'), 2);
  assert.equal(rankFrom({}, 'grv'), 0);
  assert.equal(rankFrom(null, 'grv'), 0);
  assert.equal(modifierFrom({ skills: { grv: { rank: 2, attribute: 'wil' } }, attributes: { wil: { value: 3 } } }, 'grv'), 5);
  assert.equal(modifierFrom({ skills: { grv: { rank: 2 } } }, 'grv'), 2);
});

test('an actor\'s surges are its surge power items, once each', () => {
  const items = [
    { type: 'power', system: { id: 'grv' } },
    { type: 'power', system: { id: 'adh' } },
    { type: 'power', system: { id: 'grv' } },
    { type: 'power', system: { id: 'allomancy' } },
    { type: 'talent', system: { id: 'dvs' } },
  ];
  assert.deepEqual(surgesOf(items), ['grv', 'adh']);
  assert.deepEqual(surgesOf(undefined), []);
});

let radiant;
let ally;

beforeEach(() => {
  radiant = worldActor({ uuid: 'Actor.radiant', system: { skills: { grv: { rank: 3 }, adh: { rank: 1 } } }, tokens: [{ center: { x: 0, y: 0 }, document: { disposition: 1 } }] });
  radiant.items = [{ type: 'power', system: { id: 'grv' } }, { type: 'power', system: { id: 'adh' } }];
  ally = worldActor({ uuid: 'Actor.ally', tokens: [{ center: { x: 60, y: 0 }, document: { disposition: 1 } }] });
  installWorld([radiant, ally]);
  globalThis.canvas = { grid: { measurePath: ([a, b]) => ({ distance: Math.hypot(a.x - b.x, a.y - b.y) }) } };
});
afterEach(() => {
  delete globalThis.canvas;
  uninstallGame();
});

test('surge rank and the surges of an actor come from its skills and items', () => {
  assert.equal(surgeRank(radiant, 'grv'), 3);
  assert.equal(surgeRank(radiant, 'prg'), 0);
  assert.equal(surgeRank(radiant, 'ath'), 0, 'only surge skills');
  assert.deepEqual(radiantSurges(radiant), ['grv', 'adh']);
});

test('the surge modifier is the system\'s own, with a fallback when the actor has none', () => {
  assert.equal(surgeModifier(radiant, 'grv'), 3, 'rank only: no attribute data');
  radiant.getSkillMod = (key) => (key === 'grv' ? 7 : 0);
  assert.equal(surgeModifier(radiant, 'grv'), 7);
  assert.equal(surgeModifier(radiant, 'ath'), 0);
  assert.equal(surgeModifier(null, 'grv'), 0);
});

test('the bond range is read from the actor flag and decides who is within it', async () => {
  assert.equal(sprenBondRange(radiant), 30);
  assert.equal(withinSprenBond(radiant, ally), false, '60 feet is outside 30');
  radiant.flags[SPREN_RANGE_FLAG] = 100;
  assert.equal(sprenBondRange(radiant), 100);
  assert.equal(withinSprenBond(radiant, ally), true);
  assert.equal(withinSprenBond(radiant, { uuid: 'Actor.nowhere', getActiveTokens: () => [] }), false, 'no token, no range');
});

test('a registered provider can widen the range, and a failing one is ignored', () => {
  registerSprenRange((actor) => (actor.uuid === 'Actor.radiant' ? 100 : 0));
  registerSprenRange(() => {
    throw new Error('boom');
  });
  assert.equal(sprenBondRange(radiant), 100);
  assert.equal(sprenBondRange(ally), 30);
  radiant.flags[SPREN_RANGE_FLAG] = 150;
  assert.equal(sprenBondRange(radiant), 150, 'a value set by hand still counts');
});
