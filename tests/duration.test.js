import { test } from 'node:test';
import assert from 'node:assert/strict';
import { expiryAfter, expiryAtNextTurnEnd, hasExpired } from '../scripts/rules/duration.js';

const phaseStart = (round, phase) => ({ type: 'phaseStart', round, phase });
const turnEnd = (round) => ({ type: 'turnEnd', round });

test('one round lasts until the same phase starts next round', () => {
  const expiry = expiryAfter({ round: 2, phase: 'slowPC' });
  assert.deepEqual(expiry, { kind: 'phase', round: 3, phase: 'slowPC' });
  // Still active through the rest of this round and the earlier phases of the next one.
  assert.equal(hasExpired(expiry, phaseStart(2, 'slowNPC')), false);
  assert.equal(hasExpired(expiry, phaseStart(3, 'fastPC')), false);
  assert.equal(hasExpired(expiry, phaseStart(3, 'fastNPC')), false);
  // Ends when the same phase starts, and certainly later.
  assert.equal(hasExpired(expiry, phaseStart(3, 'slowPC')), true);
  assert.equal(hasExpired(expiry, phaseStart(3, 'slowNPC')), true);
  assert.equal(hasExpired(expiry, phaseStart(4, 'fastPC')), true);
});

test('N rounds shifts the end by N rounds and never goes below one', () => {
  assert.equal(expiryAfter({ round: 1, phase: 'fastPC' }, 3).round, 4);
  assert.equal(expiryAfter({ round: 1, phase: 'fastPC' }, 0).round, 2);
  assert.equal(expiryAfter({ round: 1, phase: 'fastPC' }, 2.9).round, 3);
});

test('a missed phase start still expires the effect at a later phase', () => {
  const expiry = expiryAfter({ round: 1, phase: 'fastNPC' });
  assert.equal(hasExpired(expiry, phaseStart(2, 'slowPC')), true);
});

test('phase expiry ignores turn ends, and turn-end expiry ignores phase starts', () => {
  assert.equal(hasExpired(expiryAfter({ round: 1, phase: 'fastPC' }), turnEnd(5)), false);
  assert.equal(hasExpired(expiryAtNextTurnEnd({ round: 1, ownTurn: 'before' }), phaseStart(9, 'slowNPC')), false);
});

test('until the end of the next turn: the turn of this round if it has not happened yet, otherwise next round', () => {
  const before = expiryAtNextTurnEnd({ round: 4, ownTurn: 'before' });
  assert.deepEqual(before, { kind: 'turnEnd', round: 4 });
  assert.equal(hasExpired(before, turnEnd(4)), true);

  const during = expiryAtNextTurnEnd({ round: 4, ownTurn: 'during' });
  assert.equal(during.round, 5);
  assert.equal(hasExpired(during, turnEnd(4)), false);
  assert.equal(hasExpired(during, turnEnd(5)), true);

  assert.equal(expiryAtNextTurnEnd({ round: 4, ownTurn: 'after' }).round, 5);
});

test('no expiry never expires', () => {
  assert.equal(hasExpired(null, phaseStart(99, 'slowNPC')), false);
  assert.equal(hasExpired(undefined, turnEnd(99)), false);
});

test('an expiry without a kind is a phase expiry', () => {
  assert.equal(hasExpired({ round: 2, phase: 'fastPC' }, phaseStart(2, 'fastPC')), true);
});

test('a scene expiry ends only with the scene', async () => {
  const { expiryAtSceneEnd, hasExpired } = await import('../scripts/rules/duration.js');
  const expiry = expiryAtSceneEnd();
  assert.deepEqual(expiry, { kind: 'scene' });
  assert.equal(hasExpired(expiry, { type: 'sceneEnd' }), true);
  assert.equal(hasExpired(expiry, { type: 'turnEnd', round: 9 }), false);
  assert.equal(hasExpired(expiry, { type: 'phaseStart', round: 9, phase: 'slowNPC' }), false);
});
