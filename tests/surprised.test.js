import { test } from 'node:test';
import assert from 'node:assert/strict';
import { endsAfterTurn, switchesToFast, unmarked } from '../scripts/rules/surprised.js';

const seen = { flags: { 'sargas-cosmere-automations': { turnSeen: true } } };
const fresh = { flags: {} };

test('Surprised ends only after a turn that started while it was on', () => {
  assert.equal(endsAfterTurn([fresh]), false);
  assert.equal(endsAfterTurn([seen]), true);
  assert.deepEqual(unmarked([seen, fresh]), [fresh]);
});

test('a switch to a fast turn is recognised, a switch to slow is not', () => {
  assert.ok(switchesToFast({ flags: { 'cosmere-rpg': { turnSpeed: 'fast' } } }));
  assert.ok(!switchesToFast({ flags: { 'cosmere-rpg': { turnSpeed: 'slow' } } }));
  assert.ok(!switchesToFast({ name: 'x' }));
});
