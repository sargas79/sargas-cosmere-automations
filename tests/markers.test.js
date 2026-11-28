import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { afterEvent, afterSceneEnd, hasMarker as listHas, normalizeMarkers, withMarker, withoutMarker } from '../scripts/rules/markers.js';
import { clearMarker, hasMarker, markedTargets, setMarker } from '../scripts/core/markers.js';

const MOD = 'sargas-cosmere-automations';

test('only well-formed markers survive', () => {
  assert.deepEqual(normalizeMarkers([{ target: 'A', scope: 'scene' }, { target: 'B', scope: 'forever' }, { scope: 'scene' }, null, { target: 'C', scope: 'duration', expires: { kind: 'turnEnd', round: 2 } }]), [
    { target: 'A', scope: 'scene' },
    { target: 'C', scope: 'duration', expires: { kind: 'turnEnd', round: 2 } },
  ]);
  assert.deepEqual(normalizeMarkers('x'), []);
});

test('adding a marker replaces the one for the same target', () => {
  const list = withMarker(withMarker([], { target: 'A', scope: 'scene' }), { target: 'A', scope: 'duration', expires: { kind: 'turnEnd', round: 3 } });
  assert.equal(list.length, 1);
  assert.equal(list[0].scope, 'duration');
  assert.equal(listHas(list, 'A'), true);
  assert.equal(listHas(list, 'B'), false);
  assert.deepEqual(withoutMarker(list, 'A'), []);
});

test('a scene ending drops scene markers and keeps duration ones', () => {
  const list = [{ target: 'A', scope: 'scene' }, { target: 'B', scope: 'duration', expires: { kind: 'turnEnd', round: 3 } }];
  assert.deepEqual(afterSceneEnd(list).map((m) => m.target), ['B']);
});

test('a timing event drops the duration markers it expires', () => {
  const list = [{ target: 'A', scope: 'scene' }, { target: 'B', scope: 'duration', expires: { kind: 'turnEnd', round: 3 } }];
  assert.deepEqual(afterEvent(list, { type: 'turnEnd', round: 2 }).map((m) => m.target), ['A', 'B']);
  assert.deepEqual(afterEvent(list, { type: 'turnEnd', round: 3 }).map((m) => m.target), ['A']);
});

/* --- On an actor --- */

let flags;
beforeEach(() => {
  flags = {};
  const holder = {
    uuid: 'Actor.spy',
    documentName: 'Actor',
    canUserModify: () => true,
    getFlag: (scope, key) => (scope === MOD ? key.split('.').reduce((o, k) => o?.[k], flags) : undefined),
    async setFlag(scope, key, value) {
      const parts = key.split('.');
      const last = parts.pop();
      parts.reduce((o, k) => (o[k] ??= {}), flags)[last] = value;
    },
  };
  globalThis.__holder = holder;
  globalThis.fromUuid = async () => holder;
  globalThis.game = { user: { isGM: true, id: 'gm' }, users: { activeGM: null } };
});
afterEach(() => {
  for (const key of ['__holder', 'fromUuid', 'game']) delete globalThis[key];
});

test('a marker is set, read and cleared on the holder', async () => {
  const holder = globalThis.__holder;
  const guard = { uuid: 'Actor.guard' };
  assert.equal(hasMarker(holder, 'motivation-known', guard), false);
  assert.equal(await setMarker(holder, 'motivation-known', guard), true);
  assert.deepEqual(flags.markers['motivation-known'], [{ target: 'Actor.guard', scope: 'scene' }]);
  assert.equal(hasMarker(holder, 'motivation-known', guard), true);
  assert.equal(hasMarker(holder, 'motivation-known', { uuid: 'Actor.other' }), false);
  assert.equal(hasMarker(holder, 'quarry', guard), false);
  assert.deepEqual(markedTargets(holder, 'motivation-known'), ['Actor.guard']);
  await clearMarker(holder, 'motivation-known', guard);
  assert.equal(hasMarker(holder, 'motivation-known', guard), false);
});

test('a missing target sets nothing', async () => {
  assert.equal(await setMarker(globalThis.__holder, 'quarry', null), false);
  assert.equal(flags.markers, undefined);
});
