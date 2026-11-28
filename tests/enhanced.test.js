import { test } from 'node:test';
import assert from 'node:assert/strict';
import { enhancedBonuses, enhancedSpecs } from '../scripts/rules/enhanced.js';

const instance = (attribute, bonus) => ({ flags: { 'sargas-cosmere-automations': { effect: { feature: 'conditions', origin: 'applied', key: 'k', data: { attribute, bonus } } } } });

test('instances add up per attribute and several attributes stay separate', () => {
  assert.deepEqual(enhancedBonuses([instance('spd', 2), instance('spd', 1), instance('str', 3)]), { spd: 3, str: 3 });
});

test('an Enhanced effect from elsewhere, without data, is not counted', () => {
  assert.deepEqual(enhancedBonuses([{ flags: {} }, instance('spd', 2)]), { spd: 2 });
});

test('opposite instances cancel out', () => {
  assert.deepEqual(enhancedBonuses([instance('spd', 2), instance('spd', -2)]), {});
});

test('Enhanced Speed +2 becomes one ADD on the Speed attribute bonus and nothing that touches defenses', () => {
  const [spec] = enhancedSpecs({ spd: 2 }, (a, b) => `${a} ${b}`);
  assert.equal(spec.key, 'attr-spd');
  assert.deepEqual(spec.changes, [{ key: 'system.attributes.spd.bonus', mode: 2, value: '2' }]);
  assert.ok(!spec.changes.some((c) => /defenses|resources|max/.test(c.key)));
});
