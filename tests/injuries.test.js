import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { PERMANENT_TYPES, TEMPORARY_TYPES, injuryKind, listInjuries as listFrom, shortenedDuration } from '../scripts/rules/injuries.js';
import { listInjuries, removeInjury, shortenInjury } from '../scripts/core/injuries.js';
import { installWorld, worldActor } from './helpers/envoy.js';
import { uninstallGame } from './helpers/talents.js';

test('injury types are temporary, permanent, or neither', () => {
  for (const type of TEMPORARY_TYPES) assert.equal(injuryKind(type), 'temporary');
  for (const type of PERMANENT_TYPES) assert.equal(injuryKind(type), 'permanent');
  assert.equal(injuryKind('death'), 'other');
  assert.equal(injuryKind(undefined), 'other');
});

const injury = (uuid, type, remaining) => ({ type: 'injury', uuid, name: uuid, system: { type, duration: { remaining } } });

test('listing keeps injury items, can narrow to a kind, and never offers death', () => {
  const items = [injury('a', 'flesh_wound', 1), injury('b', 'permanent_injury', null), injury('c', 'death', null), { type: 'talent', system: { id: 'x' } }, injury('d', 'vicious_injury', 12)];
  assert.deepEqual(listFrom(items).map((i) => i.uuid), ['a', 'b', 'd']);
  assert.deepEqual(listFrom(items, { kind: 'temporary' }).map((i) => i.uuid), ['a', 'd']);
  assert.deepEqual(listFrom(items, { kind: 'permanent' }).map((i) => i.uuid), ['b']);
  assert.equal(listFrom(items, { kind: 'permanent' })[0].remaining, null);
  assert.equal(listFrom(items)[2].remaining, 12);
  assert.deepEqual(listFrom(undefined), []);
});

test('shortening takes units off a counted duration, never below 0, and leaves an uncounted one alone', () => {
  assert.deepEqual(shortenedDuration(5, 2), { remaining: 3, ended: false });
  assert.deepEqual(shortenedDuration(2, 2), { remaining: 0, ended: true });
  assert.deepEqual(shortenedDuration(2, 9), { remaining: 0, ended: true });
  assert.deepEqual(shortenedDuration(4, -3), { remaining: 4, ended: false });
  assert.deepEqual(shortenedDuration(null, 2), { remaining: null, ended: false });
});

let patient;
let docs;

/** A fake injury item that records what is written to it. */
function injuryItem(uuid, type, remaining) {
  const item = {
    ...injury(uuid, type, remaining),
    documentName: 'Item',
    deleted: false,
    updates: [],
    canUserModify: () => true,
    async update(changes) {
      item.updates.push(changes);
    },
    async delete() {
      item.deleted = true;
    },
  };
  docs.set(uuid, item);
  return item;
}

beforeEach(() => {
  docs = new Map();
  patient = worldActor({ uuid: 'Actor.patient' });
  installWorld([patient]);
  const byUuid = globalThis.fromUuid;
  globalThis.fromUuid = async (uuid) => docs.get(uuid) ?? byUuid(uuid);
  patient.items = [injuryItem('Item.a', 'shallow_injury', 3), injuryItem('Item.b', 'permanent_injury', null), injuryItem('Item.c', 'death', null)];
});
afterEach(() => uninstallGame());

test('an actor\'s injuries are listed by kind', () => {
  assert.deepEqual(listInjuries(patient).map((i) => i.uuid), ['Item.a', 'Item.b']);
  assert.deepEqual(listInjuries(patient, { kind: 'temporary' }).map((i) => i.name), ['Item.a']);
});

test('removing an injury deletes the item; anything that is not an injury is refused', async () => {
  const [a] = patient.items;
  assert.equal(await removeInjury(a), true);
  assert.equal(a.deleted, true);
  assert.equal(await removeInjury({ type: 'talent', uuid: 'Item.t' }), false);
  assert.equal(await removeInjury(null), false);
});

test('shortening writes the new duration, and removes the injury when it runs out', async () => {
  const [a, b] = patient.items;
  assert.deepEqual(await shortenInjury(a, 1), { ok: true, removed: false, remaining: 2 });
  assert.deepEqual(a.updates, [{ 'system.duration.remaining': 2 }]);
  assert.equal(a.deleted, false);
  a.system.duration.remaining = 2;
  assert.deepEqual(await shortenInjury(a, 5), { ok: true, removed: true, remaining: 0 });
  assert.equal(a.deleted, true);
  assert.deepEqual(await shortenInjury(b, 1), { ok: false, removed: false, remaining: null }, 'a permanent injury has no duration to shorten');
  assert.equal(b.updates.length, 0);
});

test('the relay refuses to delete or update an item that is not an injury', async () => {
  const gear = { documentName: 'Item', type: 'armor', uuid: 'Item.gear', canUserModify: () => true, deleted: false, async delete() { this.deleted = true; } };
  docs.set('Item.gear', gear);
  assert.equal(await removeInjury({ type: 'injury', uuid: 'Item.gear' }), false);
  assert.equal(gear.deleted, false);
});
