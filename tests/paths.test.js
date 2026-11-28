import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PATHS, WALK_RATES, fixedMovementChanges, walkRateForSpeed } from '../scripts/rules/paths.js';

test('paths point at the bonus fields of derived values', () => {
  assert.equal(PATHS.attributeBonus('str'), 'system.attributes.str.bonus');
  assert.equal(PATHS.skillModBonus('ath'), 'system.skills.ath.mod.bonus');
  assert.equal(PATHS.defenseBonus('phy'), 'system.defenses.phy.bonus');
  assert.equal(PATHS.deflectBonus, 'system.deflect.bonus');
  assert.equal(PATHS.movementRateBonus(), 'system.movement.walk.rate.bonus');
  assert.equal(PATHS.movementRateBonus('fly'), 'system.movement.fly.rate.bonus');
  assert.equal(PATHS.resourceMaxBonus('hea'), 'system.resources.hea.max.bonus');
  assert.equal(PATHS.resourceValue('foc'), 'system.resources.foc.value');
  assert.equal(PATHS.sensesRangeBonus, 'system.senses.range.bonus');
});

test('no path targets a derived value the system recomputes after effects', () => {
  const samples = [
    PATHS.attributeBonus('spd'), PATHS.skillModBonus('agi'), PATHS.defenseBonus('cog'), PATHS.deflectBonus,
    PATHS.movementRateBonus(), PATHS.resourceMaxBonus('inv'), PATHS.sensesRangeBonus,
  ];
  for (const path of samples) assert.ok(!path.endsWith('.derived'), path);
});

test('fixedMovementChanges sets the override flag and the value', () => {
  assert.deepEqual(fixedMovementChanges(0), [
    { key: 'system.movement.walk.rate.useOverride', mode: 5, value: 'true' },
    { key: 'system.movement.walk.rate.override', mode: 5, value: '0' },
  ]);
  assert.equal(fixedMovementChanges(-5)[1].value, '0');
  assert.equal(fixedMovementChanges(12.7, 'swim')[1].key, 'system.movement.swim.rate.override');
  assert.equal(fixedMovementChanges(12.7, 'swim')[1].value, '12');
});

test('the walk rate steps once per two points of Speed and caps at the last entry', () => {
  assert.deepEqual([...WALK_RATES], [20, 25, 30, 40, 60, 80]);
  assert.equal(walkRateForSpeed(0), 20);
  assert.equal(walkRateForSpeed(1), 25);
  assert.equal(walkRateForSpeed(2), 25);
  assert.equal(walkRateForSpeed(3), 30);
  assert.equal(walkRateForSpeed(10), 80);
  assert.equal(walkRateForSpeed(99), 80);
});
