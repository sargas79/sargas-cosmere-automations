import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeDescriptor, toCriteriaList, validateDescriptor } from '../scripts/rules/feature-descriptor.js';

const valid = { id: 'stance.vigilant-stance', group: 'stances', match: { type: 'talent', id: 'vigilant-stance' }, defaultMode: 'prompt' };

test('a well-formed descriptor has no errors', () => {
  assert.deepEqual(validateDescriptor(valid), []);
});

test('id and group are required and id is lowercase', () => {
  assert.ok(validateDescriptor({ group: 'x' }).length > 0);
  assert.ok(validateDescriptor({ id: 'Bad Id', group: 'x' }).length > 0);
  assert.ok(validateDescriptor({ id: 'ok' }).length > 0);
});

test('matching by name is refused', () => {
  const errors = validateDescriptor({ id: 'x', group: 'g', match: { name: 'Vigilant Stance' } });
  assert.equal(errors.length, 1);
  assert.match(errors[0], /never by name/);
});

test('match values must be non-empty strings or string arrays', () => {
  assert.ok(validateDescriptor({ id: 'x', group: 'g', match: { id: '' } }).length > 0);
  assert.ok(validateDescriptor({ id: 'x', group: 'g', match: { id: [] } }).length > 0);
  assert.deepEqual(validateDescriptor({ id: 'x', group: 'g', match: [{ type: 'talent' }, { id: ['a', 'b'] }] }), []);
  assert.ok(validateDescriptor({ id: 'x', group: 'g', match: {} }).length > 0);
});

test('bad mode, skipIf and hooks are reported', () => {
  assert.ok(validateDescriptor({ ...valid, defaultMode: 'manual' }).length > 0);
  assert.ok(validateDescriptor({ ...valid, skipIf: 'sargas-cosmere-infusion' }).length > 0);
  assert.ok(validateDescriptor({ ...valid, hooks: { useItem: 5 } }).length > 0);
  assert.ok(validateDescriptor({ ...valid, rollMods: 'nope' }).length > 0);
});

test('unknown hook keys are errors only when a known list is given', () => {
  const d = { ...valid, hooks: { useItem() {}, madeUp() {} } };
  assert.deepEqual(validateDescriptor(d), []);
  assert.equal(validateDescriptor(d, { knownHooks: ['useItem'] }).length, 1);
});

test('normalizeDescriptor fills defaults and freezes', () => {
  const n = normalizeDescriptor({ id: 'a.b', group: 'g' });
  assert.equal(n.defaultMode, 'prompt');
  assert.deepEqual(n.skipIf, []);
  assert.equal(n.hookSubject, 'actor');
  assert.equal(n.labelKey, 'SARGAS_CA.Features.a.b');
  assert.ok(Object.isFrozen(n));
});

test('toCriteriaList handles null, one object and arrays', () => {
  assert.deepEqual(toCriteriaList(null), []);
  assert.deepEqual(toCriteriaList(undefined), []);
  assert.deepEqual(toCriteriaList({ type: 'talent' }), [{ type: 'talent' }]);
  assert.deepEqual(toCriteriaList([{ type: 'a' }, { type: 'b' }]), [{ type: 'a' }, { type: 'b' }]);
});
