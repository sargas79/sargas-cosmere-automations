import { test } from 'node:test';
import assert from 'node:assert/strict';
import { refillTarget } from '../scripts/rules/empowered.js';

test('refill goes to the maximum only when there is something to refill', () => {
  assert.equal(refillTarget({ value: 1, max: 5 }), 5);
  assert.equal(refillTarget({ value: 5, max: 5 }), null);
  assert.equal(refillTarget({ value: 0, max: 0 }), null);
  assert.equal(refillTarget({}), null);
});
