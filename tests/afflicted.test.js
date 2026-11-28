import { test } from 'node:test';
import assert from 'node:assert/strict';
import { afflictedInstances, restoredHealth } from '../scripts/rules/afflicted.js';

const effect = (id, data) => ({ id, name: `Afflicted ${id}`, flags: { 'sargas-cosmere-automations': { effect: { feature: 'conditions', origin: 'applied', key: id, data } } } });

test('two Afflicted instances are two entries, each with its own formula and type', () => {
  const list = afflictedInstances([effect('a', { formula: '1d4', damageType: 'vital' }), effect('b', { formula: '2', damageType: 'keen' })]);
  assert.deepEqual(list.map((i) => [i.id, i.formula, i.damageType]), [['a', '1d4', 'vital'], ['b', '2', 'keen']]);
});

test('the plain status effect has no formula', () => {
  const [plain] = afflictedInstances([{ id: 'condafflicted0000000', name: 'Afflicted', flags: {} }]);
  assert.equal(plain.formula, null);
});

test('undo restores what was actually lost', () => {
  assert.equal(restoredHealth(10, 7), 3);
  assert.equal(restoredHealth(2, 5), 0);
});
