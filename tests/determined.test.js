import { test } from 'node:test';
import assert from 'node:assert/strict';
import { offersDetermined, testOutcome } from '../scripts/rules/determined.js';

const target = (phy, cog, spi) => ({ def: { phy, cog, spi } });

test('without targets the outcome is unknown and the button is offered', () => {
  assert.equal(testOutcome({ total: 5 }), 'unknown');
  assert.equal(testOutcome({ total: 5, targets: [] }), 'unknown');
  assert.ok(offersDetermined('unknown'));
});

test('a total below every defense is a failure, at or above all of them a success', () => {
  const targets = [target(12, 14, 10)];
  assert.equal(testOutcome({ total: 9, targets }), 'failure');
  assert.equal(testOutcome({ total: 14, targets }), 'success');
  assert.equal(testOutcome({ total: 11, targets }), 'unknown');
  assert.ok(offersDetermined('failure'));
  assert.ok(!offersDetermined('success'));
});

test('several targets are judged against all of their defenses', () => {
  const targets = [target(10, 10, 10), target(16, 16, 16)];
  assert.equal(testOutcome({ total: 12, targets }), 'unknown');
  assert.equal(testOutcome({ total: 9, targets }), 'failure');
});
