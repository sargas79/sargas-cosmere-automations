import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PRIORITY, baseRates, halveMovementChanges, halveRate, standUpChanges, zeroMovementChanges } from '../scripts/rules/movement.js';
import { isMeleeAttack } from '../scripts/rules/condition-rolls.js';
import { combineModifiers } from '../scripts/rules/roll-mods.js';
import { cardRecipients, showsButtons } from '../scripts/rules/condition-card.js';

const byKey = (changes, key) => changes.find((c) => c.key === key);

test('Immobilized zeroes every movement type with the top priority', () => {
  const changes = zeroMovementChanges();
  assert.equal(byKey(changes, 'system.movement.walk.rate.override').value, '0');
  assert.equal(byKey(changes, 'system.movement.fly.rate.useOverride').value, 'true');
  assert.ok(changes.every((c) => c.priority === PRIORITY.zero));
});

test('Slowed halves rounded up and skips types without a rate; 30 ft becomes 15', () => {
  assert.equal(halveRate(30), 15);
  assert.equal(halveRate(25), 13);
  const changes = halveMovementChanges({ walk: 30, swim: 0, fly: 0 });
  assert.equal(byKey(changes, 'system.movement.walk.rate.override').value, '15');
  assert.equal(changes.length, 2);
  assert.ok(!changes.some((c) => c.key.includes('swim')));
});

test('zero beats halving when both apply', () => {
  assert.ok(PRIORITY.zero > PRIORITY.halve);
});

test('stand up takes 5 feet off the walking rate but never more than the rate', () => {
  assert.equal(standUpChanges(30)[0].value, '-5');
  assert.equal(standUpChanges(2)[0].value, '-2');
  assert.equal(standUpChanges(30)[0].key, 'system.movement.walk.rate.bonus');
});

test('the base rates ignore this module override: walk reads derived, swim and fly the stored data', () => {
  const actor = {
    system: { movement: { walk: { rate: { derived: 40, override: 20, useOverride: true } } } },
    _source: { system: { movement: { fly: { rate: { override: 25 } }, swim: { rate: { override: 0 } } } } },
  };
  assert.deepEqual(baseRates(actor), { walk: 40, swim: 0, fly: 25 });
});

test('melee attacks are recognised, ranged ones are not', () => {
  assert.ok(isMeleeAttack({ system: { attack: { type: 'melee' } } }));
  assert.ok(!isMeleeAttack({ system: { attack: { type: 'ranged' } } }));
  assert.ok(!isMeleeAttack({ parent: { system: { attack: { type: 'ranged' } } } }));
  assert.ok(isMeleeAttack({}));
});

const restrained = { featureId: 'r', featureLabel: 'Restrained', modifier: { disadvantage: true, optional: { id: 'escape', label: 'Escape' } } };

test('an optional modifier is listed as a toggle and can be switched off for one test', () => {
  const on = combineModifiers([restrained]);
  assert.equal(on.advantageMode, 'disadvantage');
  assert.deepEqual(on.toggles, [{ id: 'escape', label: 'Escape', featureId: 'r' }]);
  const off = combineModifiers([restrained], {}, { disabled: ['escape'] });
  assert.equal(off.advantageMode, 'none');
  assert.equal(off.notes.length, 0);
  const other = combineModifiers([restrained, { featureId: 'e', featureLabel: 'E', modifier: { advantage: true } }], {}, { disabled: ['escape'] });
  assert.equal(other.advantageMode, 'advantage');
});

test('condition cards go to owners and GMs who are online and only open cards show buttons', () => {
  assert.deepEqual(cardRecipients({ ownerIds: ['p1', 'p2'], gmIds: ['g'], onlineIds: ['p1', 'g'] }), ['p1', 'g']);
  const state = { status: 'open', buttons: [{}] };
  assert.ok(showsButtons(state, { isGM: false, isOwner: true }));
  assert.ok(!showsButtons(state, { isGM: false, isOwner: false }));
  assert.ok(!showsButtons({ ...state, status: 'done' }, { isGM: true, isOwner: true }));
});
