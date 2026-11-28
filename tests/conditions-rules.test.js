import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isSafeFormula, normalizeConditionData, parseConditionForm } from '../scripts/rules/conditions.js';
import { expiryAfter, expiryAtNextTurnStart, hasExpired } from '../scripts/rules/duration.js';
import { currentPhase, initialState } from '../scripts/rules/turn-tracker.js';

test('only plain dice formulas are accepted', () => {
  assert.ok(isSafeFormula('1d4'));
  assert.ok(isSafeFormula('2d6 + 3'));
  assert.ok(!isSafeFormula(''));
  assert.ok(!isSafeFormula('@str'));
  assert.ok(!isSafeFormula('1d4; drop'));
});

test('afflicted data needs a usable formula and a damage type, or none', () => {
  assert.deepEqual(normalizeConditionData('afflicted', { formula: '1d4' }), { ok: true, data: { formula: '1d4', damageType: 'vital' } });
  assert.deepEqual(normalizeConditionData('afflicted', {}), { ok: true, data: null });
  assert.equal(normalizeConditionData('afflicted', { formula: 'x' }).ok, false);
  assert.equal(normalizeConditionData('afflicted', { formula: '1d4', damageType: 'fire' }).ok, false);
});

test('enhanced needs an attribute and a non-zero whole bonus; exhausted a penalty of at least 1', () => {
  assert.deepEqual(normalizeConditionData('enhanced', { attribute: 'spd', bonus: '2' }), { ok: true, data: { attribute: 'spd', bonus: 2 } });
  assert.equal(normalizeConditionData('enhanced', { attribute: 'xx', bonus: 2 }).ok, false);
  assert.equal(normalizeConditionData('enhanced', { attribute: 'spd', bonus: 0 }).ok, false);
  assert.deepEqual(normalizeConditionData('exhausted', { penalty: -2 }), { ok: true, data: { penalty: 2 } });
  assert.equal(normalizeConditionData('exhausted', { penalty: 0 }).ok, false);
});

test('the dialog form becomes apply options', () => {
  assert.deepEqual(parseConditionForm('prone', { rounds: '2' }), { ok: true, options: { rounds: 2 } });
  assert.deepEqual(parseConditionForm('prone', { rounds: '', untilEndOfNextTurn: true }), { ok: true, options: { untilEndOfNextTurn: true } });
  assert.deepEqual(parseConditionForm('afflicted', { rounds: '1', formula: '1d6', damageType: 'keen' }), { ok: true, options: { rounds: 1, data: { formula: '1d6', damageType: 'keen' } } });
  assert.equal(parseConditionForm('prone', { rounds: '-1' }).ok, false);
});

test('turn start expiry ends at the next turn start of the character', () => {
  const own = expiryAtNextTurnStart({ round: 2, ownTurn: 'during' });
  assert.deepEqual(own, { kind: 'turnStart', round: 3 });
  assert.equal(hasExpired(own, { type: 'turnStart', round: 2 }), false);
  assert.equal(hasExpired(own, { type: 'turnStart', round: 3 }), true);
  assert.equal(hasExpired(own, { type: 'turnEnd', round: 3 }), false);
  assert.equal(expiryAtNextTurnStart({ round: 2, ownTurn: 'before' }).round, 2);
});

test('a one round condition applied in the fast NPC phase ends at the next fast NPC phase start', () => {
  const state = { round: 4, open: { combatantId: 'x', speed: 'fast', phase: 'fastNPC' }, fired: ['fastPC', 'fastNPC'] };
  const start = currentPhase(state);
  assert.deepEqual(start, { round: 4, phase: 'fastNPC' });
  const expiry = expiryAfter({ round: start.round, phase: start.phase }, 1);
  assert.equal(hasExpired(expiry, { type: 'phaseStart', round: 5, phase: 'fastPC' }), false);
  assert.equal(hasExpired(expiry, { type: 'phaseStart', round: 5, phase: 'fastNPC' }), true);
});

test('currentPhase falls back to the latest started phase, then the first', () => {
  assert.equal(currentPhase({ round: 1, open: null, fired: ['fastPC', 'fastNPC'] }).phase, 'fastNPC');
  assert.equal(currentPhase(initialState()).phase, 'fastPC');
});
