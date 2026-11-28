import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CHANGE_MODES,
  add,
  buildEffectData,
  change,
  changesEqual,
  downgrade,
  effectDiff,
  managedMeta,
  matchesFilter,
  multiply,
  nextStacks,
  normalizeChanges,
  override,
  upgrade,
} from '../scripts/rules/effect-changes.js';

const MOD = 'sargas-cosmere-automations';

test('change entries use string values and the Foundry mode numbers', () => {
  assert.deepEqual(add('system.attributes.str.bonus', 2), { key: 'system.attributes.str.bonus', mode: 2, value: '2' });
  assert.deepEqual(override('system.movement.walk.rate.override', 0), { key: 'system.movement.walk.rate.override', mode: 5, value: '0' });
  assert.equal(multiply('k', 0.5).mode, CHANGE_MODES.MULTIPLY);
  assert.equal(upgrade('k', 1).mode, CHANGE_MODES.UPGRADE);
  assert.equal(downgrade('k', 1).mode, CHANGE_MODES.DOWNGRADE);
  assert.deepEqual(change('k', 2, -3, 20), { key: 'k', mode: 2, value: '-3', priority: 20 });
});

test('normalizeChanges sorts and copies, so order does not matter', () => {
  const a = [add('b', 1), add('a', 2)];
  const b = [add('a', 2), add('b', 1)];
  assert.ok(changesEqual(a, b));
  assert.ok(!changesEqual(a, [add('a', 2)]));
  assert.ok(!changesEqual([add('a', 2)], [add('a', 3)]));
  assert.deepEqual(normalizeChanges(undefined), []);
  assert.equal(a[0].key, 'b');
});

test('buildEffectData flags the effect and defaults the key', () => {
  const data = buildEffectData({ feature: 'stance.x', origin: 'Item.abc', name: 'X', changes: [add('system.deflect.bonus', 1)] });
  assert.equal(data.name, 'X');
  assert.equal(data.origin, 'Item.abc');
  assert.deepEqual(data.flags[MOD].effect, { feature: 'stance.x', origin: 'Item.abc', key: 'default', expires: null, data: null });
  assert.equal(data.disabled, false);
  assert.equal(data.system, undefined);
});

test('origin only fills the effect origin field when it looks like a uuid', () => {
  assert.equal(buildEffectData({ feature: 'f', origin: 'actor' }).origin, undefined);
  assert.equal(buildEffectData({ feature: 'f', origin: 'Actor.abc.Item.def' }).origin, 'Actor.abc.Item.def');
});

test('stackable effects carry isStackable and at least one stack', () => {
  assert.deepEqual(buildEffectData({ feature: 'f', origin: 'o', stackable: true }).system, { isStackable: true, stacks: 1 });
  assert.equal(buildEffectData({ feature: 'f', origin: 'o', stackable: true, stacks: 3 }).system.stacks, 3);
  assert.equal(buildEffectData({ feature: 'f', origin: 'o', stackable: true, stacks: 0 }).system.stacks, 1);
});

test('managedMeta and matchesFilter', () => {
  const flags = { [MOD]: { effect: { feature: 'a.b', origin: 'o1', key: 'k1' } } };
  const meta = managedMeta(flags);
  assert.equal(meta.feature, 'a.b');
  assert.equal(managedMeta({}), null);
  assert.equal(managedMeta({ [MOD]: { effect: { feature: '' } } }), null);
  assert.ok(matchesFilter(meta, {}));
  assert.ok(matchesFilter(meta, { feature: 'a.b', origin: 'o1', key: 'k1' }));
  assert.ok(!matchesFilter(meta, { feature: 'other' }));
  assert.ok(!matchesFilter(meta, { origin: 'o2' }));
  assert.ok(!matchesFilter(meta, { key: 'k2' }));
  assert.ok(!matchesFilter(null, {}));
  assert.ok(matchesFilter({ feature: 'a', origin: 'o' }, { key: 'default' }));
});

/** What Foundry would hold for an effect created from `data`. */
const stored = (data) => ({ name: data.name, img: data.img, disabled: data.disabled, changes: data.changes, statuses: new Set(data.statuses), flags: structuredClone(data.flags), system: data.system });

test('effectDiff is null when nothing differs, so applying twice is a no-op', () => {
  const data = buildEffectData({ feature: 'f', origin: 'o', name: 'N', changes: [add('a', 1), add('b', 2)], statuses: ['prone'] });
  assert.equal(effectDiff(stored(data), data), null);
  const reordered = buildEffectData({ feature: 'f', origin: 'o', name: 'N', changes: [add('b', 2), add('a', 1)], statuses: ['prone'] });
  assert.equal(effectDiff(stored(data), reordered), null);
});

test('effectDiff lists only what changed', () => {
  const data = buildEffectData({ feature: 'f', origin: 'o', name: 'N', changes: [add('a', 1)] });
  const next = buildEffectData({ feature: 'f', origin: 'o', name: 'Renamed', changes: [add('a', 5)], disabled: true });
  const diff = effectDiff(stored(data), next);
  assert.deepEqual(Object.keys(diff).sort(), ['changes', 'disabled', 'name']);
  assert.equal(diff.name, 'Renamed');
});

test('effectDiff notices expiry and extra data changes and writes them as dotted flag paths', () => {
  const data = buildEffectData({ feature: 'f', origin: 'o' });
  const next = buildEffectData({ feature: 'f', origin: 'o', expires: { round: 3, phase: 'slowPC' }, data: { amount: 2 } });
  const diff = effectDiff(stored(data), next);
  assert.deepEqual(diff[`flags.${MOD}.effect.expires`], { round: 3, phase: 'slowPC' });
  assert.deepEqual(diff[`flags.${MOD}.effect.data`], { amount: 2 });
});

test('effectDiff keeps the existing stack count when asked, and sets isStackable when missing', () => {
  const data = buildEffectData({ feature: 'f', origin: 'o', stackable: true, stacks: 1 });
  const existing = { ...stored(data), system: { isStackable: true, stacks: 4 } };
  assert.equal(effectDiff(existing, data, { keepStacks: true }), null);
  assert.deepEqual(effectDiff(existing, data), { 'system.stacks': 1 });
  const plain = { ...stored(data), system: {} };
  assert.equal(effectDiff(plain, data, { keepStacks: true })['system.isStackable'], true);
});

test('nextStacks clamps at zero and at the maximum; a missing count means one', () => {
  assert.equal(nextStacks(2, 1), 3);
  assert.equal(nextStacks(2, -5), 0);
  assert.equal(nextStacks(undefined, 1), 2);
  assert.equal(nextStacks(null, -1), 0);
  assert.equal(nextStacks(3, 5, 4), 4);
  assert.equal(nextStacks(0, 2, 5), 2);
});
