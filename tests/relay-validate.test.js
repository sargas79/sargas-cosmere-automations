import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  checkActorChanges,
  checkDamageInstances,
  checkEffectChanges,
  checkEffectCreateData,
  checkFlagTarget,
  chooseRoute,
  flatten,
  hasManagedFlag,
  isStatusId,
  isUuid,
} from '../scripts/rules/relay-validate.js';

const MOD = 'sargas-cosmere-automations';

test('flatten turns nested objects into dotted keys and keeps arrays whole', () => {
  assert.deepEqual(flatten({ a: { b: 1, c: { d: 2 } }, e: [1, 2] }), { 'a.b': 1, 'a.c.d': 2, e: [1, 2] });
  assert.deepEqual(flatten({ 'flags.x.y': 3 }), { 'flags.x.y': 3 });
});

test('actor changes: module flags and resource values are allowed', () => {
  const ok = checkActorChanges({ flags: { [MOD]: { stance: { active: true } } }, 'system.resources.foc.value': 3 });
  assert.ok(ok.ok);
  assert.deepEqual(Object.keys(ok.changes).sort(), [`flags.${MOD}.stance.active`, 'system.resources.foc.value']);
  assert.ok(checkActorChanges({ [`flags.${MOD}.-=old`]: null }).ok);
});

test('actor changes: anything else is rejected, naming the paths', () => {
  const bad = checkActorChanges({ name: 'Hacked', 'system.attributes.str.value': 10, flags: { 'other-module': { x: 1 } } });
  assert.equal(bad.ok, false);
  assert.deepEqual(bad.rejected.sort(), ['flags.other-module.x', 'name', 'system.attributes.str.value']);
});

test('actor changes: resource values must be non-negative integers; max values are not writable', () => {
  assert.equal(checkActorChanges({ 'system.resources.hea.value': -1 }).ok, false);
  assert.equal(checkActorChanges({ 'system.resources.hea.value': 2.5 }).ok, false);
  assert.equal(checkActorChanges({ 'system.resources.hea.max.bonus': 5 }).ok, false);
  assert.equal(checkActorChanges({}).ok, false);
  assert.equal(checkActorChanges(null).ok, false);
  assert.equal(checkActorChanges([]).ok, false);
});

test('effect changes: only whitelisted fields, and replaced changes must target system data', () => {
  assert.ok(checkEffectChanges({ disabled: true, 'system.stacks': 2 }).ok);
  assert.ok(checkEffectChanges({ changes: [{ key: 'system.attributes.str.bonus', mode: 2, value: '1' }] }).ok);
  assert.equal(checkEffectChanges({ changes: [{ key: 'name', mode: 5, value: 'x' }] }).ok, false);
  assert.equal(checkEffectChanges({ changes: 'nope' }).ok, false);
  assert.equal(checkEffectChanges({ 'flags.core.statusId': 'x' }).ok, false);
  assert.equal(checkEffectChanges({ _id: 'abc' }).ok, false);
});

test('managed flag needs a feature id', () => {
  assert.ok(hasManagedFlag({ [MOD]: { effect: { feature: 'stance.x', origin: 'Item.1' } } }));
  assert.ok(!hasManagedFlag({ [MOD]: { effect: {} } }));
  assert.ok(!hasManagedFlag({ [MOD]: { effect: { feature: '' } } }));
  assert.ok(!hasManagedFlag(undefined));
});

test('effect creation requires the managed flag and system-only changes', () => {
  const managed = { name: 'X', flags: { [MOD]: { effect: { feature: 'a.b' } } }, changes: [{ key: 'system.movement.walk.rate.bonus', mode: 2, value: '-5' }] };
  assert.equal(checkEffectCreateData(managed), null);
  assert.match(checkEffectCreateData({ name: 'Plain' }), /managed/);
  assert.match(checkEffectCreateData({ ...managed, changes: [{ key: 'ownership.default', mode: 5, value: '3' }] }), /system data/);
  assert.match(checkEffectCreateData(null), /object/);
});

test('damage instances are bounded and typed', () => {
  assert.equal(checkDamageInstances([{ amount: 5, type: 'keen' }]), null);
  assert.equal(checkDamageInstances([{ amount: 5 }]), null);
  assert.ok(checkDamageInstances([]));
  assert.ok(checkDamageInstances([{ amount: -1 }]));
  assert.ok(checkDamageInstances([{ amount: 5000 }]));
  assert.ok(checkDamageInstances([{ amount: 'five' }]));
  assert.ok(checkDamageInstances([{ amount: 1, type: 'Not A Type' }]));
  assert.ok(checkDamageInstances('x'));
});

test('flag writes are limited to this module and plain keys', () => {
  assert.equal(checkFlagTarget(MOD, 'prompt.status'), null);
  assert.ok(checkFlagTarget('cosmere-rpg', 'mode.stance'));
  assert.ok(checkFlagTarget(MOD, 'a..b'));
  assert.ok(checkFlagTarget(MOD, 'a b'));
  assert.ok(checkFlagTarget(MOD, 5));
});

test('id helpers', () => {
  assert.ok(isStatusId('prone') && isStatusId('some-status'));
  assert.ok(!isStatusId('Prone') && !isStatusId('') && !isStatusId(4));
  assert.ok(isUuid('Actor.abc123') && isUuid('Scene.a.Token.b.Actor.c'));
  assert.ok(!isUuid('') && !isUuid('a b') && !isUuid(null) && !isUuid('x'.repeat(300)));
});

test('route: local when allowed or GM, otherwise the GM, otherwise nowhere', () => {
  assert.equal(chooseRoute({ canRunLocally: true, isGM: false, hasActiveGM: false }), 'local');
  assert.equal(chooseRoute({ canRunLocally: false, isGM: true, hasActiveGM: true }), 'local');
  assert.equal(chooseRoute({ canRunLocally: false, isGM: false, hasActiveGM: true }), 'gm');
  assert.equal(chooseRoute({ canRunLocally: false, isGM: false, hasActiveGM: false }), 'no-gm');
});
