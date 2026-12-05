import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_OPPORTUNITY,
  LOWEST_OPPORTUNITY,
  bonusPart,
  combineModifiers,
  netAdvantage,
  normalizeModifier,
} from '../scripts/rules/roll-mods.js';

const entry = (modifier, featureId = 'f.one', featureLabel = 'Feature one') => ({ featureId, featureLabel, modifier });

test('normalizeModifier cleans values and drops unknown keys', () => {
  assert.deepEqual(normalizeModifier({ advantage: true, bonus: 2.9, opportunity: 2, junk: 1 }), { advantage: 1, disadvantage: 0, bonus: 2, opportunity: 2 });
  assert.deepEqual(normalizeModifier({ disadvantage: 3, bonus: -1, label: 'Hindered' }), { advantage: 0, disadvantage: 3, bonus: -1, opportunity: 0, label: 'Hindered' });
  assert.deepEqual(normalizeModifier({ bonus: 'x', opportunity: -4, advantage: 'yes' }), { advantage: 0, disadvantage: 0, bonus: 0, opportunity: 0 });
  assert.deepEqual(normalizeModifier(null), { advantage: 0, disadvantage: 0, bonus: 0, opportunity: 0 });
});

test('advantage and disadvantage cancel one for one', () => {
  assert.equal(netAdvantage(1, 1), 'none');
  assert.equal(netAdvantage(2, 1), 'advantage');
  assert.equal(netAdvantage(1, 2), 'disadvantage');
  assert.equal(netAdvantage(0, 0), 'none');
  assert.equal(netAdvantage(3, 0), 'advantage');
});

test('combining: one advantage and one disadvantage leave the roll as it was', () => {
  const result = combineModifiers([entry({ advantage: true }, 'a'), entry({ disadvantage: true }, 'b')]);
  assert.equal(result.advantageMode, 'none');
  assert.equal(result.changed, false);
  // Both features are still reported, so the roll note shows what happened.
  assert.equal(result.notes.length, 2);
});

test('combining: two advantages and one disadvantage give advantage', () => {
  const result = combineModifiers([entry({ advantage: true }, 'a'), entry({ advantage: true }, 'b'), entry({ disadvantage: true }, 'c')]);
  assert.equal(result.advantageMode, 'advantage');
  assert.equal(result.changed, true);
});

test('the roll existing mode counts as one source', () => {
  // A held advantage key plus a feature disadvantage cancels out.
  const cancelled = combineModifiers([entry({ disadvantage: true })], { advantageMode: 'advantage' });
  assert.equal(cancelled.advantageMode, 'none');
  assert.equal(cancelled.changed, true);
  // A held advantage key plus a feature advantage is still just advantage, and nothing changed.
  const same = combineModifiers([entry({ advantage: true })], { advantageMode: 'advantage' });
  assert.equal(same.advantageMode, 'advantage');
  assert.equal(same.changed, false);
  // A held disadvantage key and a feature disadvantage: still disadvantage.
  assert.equal(combineModifiers([entry({ disadvantage: true })], { advantageMode: 'disadvantage' }).advantageMode, 'disadvantage');
});

test('flat bonuses add up, penalties included', () => {
  const result = combineModifiers([entry({ bonus: 2 }, 'a'), entry({ bonus: -5 }, 'b'), entry({ bonus: 1 }, 'c')]);
  assert.equal(result.bonus, -2);
  assert.equal(result.changed, true);
  assert.equal(combineModifiers([entry({ bonus: 2 }, 'a'), entry({ bonus: -2 }, 'b')]).changed, false);
});

test('the Opportunity range widens from the default or from the roll threshold', () => {
  assert.equal(combineModifiers([entry({ opportunity: 2 })]).opportunity, 18);
  assert.equal(combineModifiers([entry({ opportunity: 1 }, 'a'), entry({ opportunity: 1 }, 'b')]).opportunity, 18);
  assert.equal(combineModifiers([entry({ opportunity: 2 })], { opportunity: 19 }).opportunity, 17);
  assert.equal(combineModifiers([entry({ bonus: 1 })]).opportunity, undefined);
});

test('the range never reaches a natural 1', () => {
  assert.equal(combineModifiers([entry({ opportunity: 50 })]).opportunity, LOWEST_OPPORTUNITY);
  assert.equal(DEFAULT_OPPORTUNITY, 20);
});

test('notes list what each feature did, using its label', () => {
  const result = combineModifiers([
    entry({ advantage: true, bonus: 1 }, 'stance.x', 'Some Stance'),
    entry({ opportunity: 2, label: 'Custom label' }, 'cond.y', 'Cond'),
    entry({}, 'does.nothing', 'Idle'),
  ]);
  assert.deepEqual(result.notes, [
    { featureId: 'stance.x', label: 'Some Stance', effects: [{ type: 'advantage', value: 1 }, { type: 'bonus', value: 1 }] },
    { featureId: 'cond.y', label: 'Custom label', effects: [{ type: 'opportunity', value: 2 }] },
  ]);
});

test('no entries means nothing changed', () => {
  const result = combineModifiers([]);
  assert.equal(result.changed, false);
  assert.equal(result.advantageMode, 'none');
  assert.deepEqual(result.notes, []);
});

test('bonusPart is a plain signed number string', () => {
  assert.equal(bonusPart(3), '3');
  assert.equal(bonusPart(-2), '-2');
});

test('an optional modifier that starts off applies only once the player switches it on', () => {
  const peering = entry({ advantage: true, optional: { id: 'peer', label: 'Peering', defaultOff: true } }, 'a');
  const off = combineModifiers([peering]);
  assert.equal(off.advantageMode, 'none');
  assert.deepEqual(off.toggles, [{ id: 'peer', label: 'Peering', featureId: 'a', defaultOff: true }]);
  const on = combineModifiers([peering], {}, { enabled: ['peer'] });
  assert.equal(on.advantageMode, 'advantage');
  assert.equal(on.notes.length, 1);
  assert.equal(combineModifiers([peering], {}, { disabled: ['peer'] }).advantageMode, 'none', 'switching off does nothing to one that starts off');
});
