import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { checkRider, formulaIncludes, perActionDamage } from '../scripts/rules/damage-riders.js';
import { addDamageRider, hasRider } from '../scripts/core/damage-riders.js';

test('a formula that already holds the extra dice is detected', () => {
  assert.equal(formulaIncludes('1d8 + 1d6 + @mod', '1d6'), true);
  assert.equal(formulaIncludes('1D8+1D6', '1d6'), true);
  assert.equal(formulaIncludes('1d8 + 12d6', '2d6'), false);
  assert.equal(formulaIncludes('1d8 + 2d6x', '2d6'), false);
  assert.equal(formulaIncludes('1d6', '1d6'), true);
  assert.equal(formulaIncludes('', '1d6'), false);
  assert.equal(formulaIncludes('1d8', ''), false);
});

test('per-action damage is (1 + tier) for each action', () => {
  assert.equal(perActionDamage({ tier: 2, actions: 2 }), 6);
  assert.equal(perActionDamage({ tier: 1, actions: 1 }), 2);
  assert.equal(perActionDamage({ tier: 3, actions: 0 }), 0);
  assert.equal(perActionDamage({ tier: 3, actions: -1 }), 0);
});

test('riders are checked before they are added', () => {
  const ok = { id: 'mighty', label: 'Mighty', amount: 6 };
  assert.equal(checkRider(ok, {}), null);
  assert.match(checkRider({ ...ok, id: 'a.b' }, {}), /id/);
  assert.match(checkRider({ ...ok, amount: 0 }, {}), /amount/);
  assert.match(checkRider({ ...ok, amount: 1.5 }, {}), /amount/);
  assert.match(checkRider({ ...ok, label: '' }, {}), /label/);
  assert.match(checkRider(ok, { mighty: {} }), /already/);
});

/* --- The card --- */

class Term {
  constructor(data) {
    Object.assign(this, data);
  }
}

function fakeMessage() {
  const roll = {
    terms: [{ total: 7 }],
    _total: 7,
    resetFormula() {
      this.reset = true;
    },
    _evaluateTotal() {
      return this.terms.reduce((sum, t) => sum + (t.number ?? t.total ?? 0), 0);
    },
    get total() {
      return this._total;
    },
  };
  const flags = {};
  const message = {
    uuid: 'ChatMessage.m1',
    rolls: [roll],
    damageRolls: [roll],
    updates: [],
    canUserModify: () => true,
    getFlag: (scope, key) => (key === 'riders.mighty' ? flags.riders?.mighty : flags[key]),
    async update(data) {
      this.updates.push(data);
      if (data['flags.sargas-cosmere-automations.riders.mighty']) flags.riders = { mighty: data['flags.sargas-cosmere-automations.riders.mighty'] };
    },
  };
  return { message, roll };
}

beforeEach(() => {
  globalThis.game = { user: { isGM: true, id: 'gm' }, users: { activeGM: null } };
  globalThis.foundry = { dice: { terms: { OperatorTerm: Term, NumericTerm: Term } } };
});
afterEach(() => {
  for (const key of ['game', 'foundry', 'fromUuid']) delete globalThis[key];
});

test('a rider adds a flat term to the first damage roll, recomputes it and notes the card', async () => {
  const { message, roll } = fakeMessage();
  globalThis.fromUuid = async () => message;
  const result = await addDamageRider(message, { id: 'mighty', label: 'Mighty', amount: 6 });
  assert.deepEqual(result, { ok: true, total: 13, error: undefined });
  assert.equal(roll.terms.length, 3);
  assert.equal(roll.reset, true);
  const [update] = message.updates;
  assert.equal(update.rolls, message.rolls);
  assert.deepEqual(update['flags.sargas-cosmere-automations.riders.mighty'], { label: 'Mighty', amount: 6 });
  assert.equal(update['flags.sargas-cosmere-automations.notes.rider-mighty'].key, 'SARGAS_CA.Riders.Note');
  assert.equal(hasRider(message, 'mighty'), true);
});

test('the same rider is not added twice', async () => {
  const { message, roll } = fakeMessage();
  globalThis.fromUuid = async () => message;
  await addDamageRider(message, { id: 'mighty', label: 'Mighty', amount: 6 });
  const again = await addDamageRider(message, { id: 'mighty', label: 'Mighty', amount: 6 });
  assert.equal(again.ok, false);
  assert.match(again.error, /already/);
  assert.equal(roll.terms.length, 3);
});

/* --- Dice and attack riders --- */

test('dice riders and attack riders are checked', () => {
  const ok = { id: 'fatal-thrust', label: 'Fatal Thrust', dice: '4d4' };
  assert.equal(checkRider(ok, {}), null);
  assert.equal(checkRider({ ...ok, dice: '10d4' }, {}), null);
  assert.match(checkRider({ ...ok, dice: '4d7' }, {}), /dice/);
  assert.match(checkRider({ ...ok, dice: 'x' }, {}), /dice/);
  assert.match(checkRider({ ...ok, roll: 'd20' }, {}), /damage/);
  assert.equal(checkRider({ id: 'pack', label: 'Pack', amount: 3, roll: 'd20' }, {}), null);
  assert.match(checkRider({ id: 'pack', label: 'Pack', amount: 3, roll: 'saving' }, {}), /roll/);
  assert.match(checkRider({ id: 'pack', label: 'Pack', roll: 'd20' }, {}), /amount/);
});

test('a dice rider rolls the dice, adds their terms and reports how many show their highest face', async () => {
  const { message, roll } = fakeMessage();
  globalThis.fromUuid = async () => message;
  globalThis.Roll = class {
    constructor(formula) {
      this.formula = formula;
    }
    async evaluate() {
      this.terms = [{ faces: 4, results: [{ result: 4, active: true }, { result: 1, active: true }], total: 5 }];
      return this;
    }
  };
  roll.terms.unshift({ faces: 6, results: [{ result: 6, active: true }], total: 6 });
  const result = await addDamageRider(message, { id: 'fatal-thrust', label: 'Fatal Thrust', dice: '2d4' });
  assert.deepEqual(result, { ok: true, total: 18, maxDice: 2, error: undefined });
  assert.equal(roll.terms.length, 4);
  assert.equal(message.updates[0]['flags.sargas-cosmere-automations.notes.rider-fatal-thrust'].key, 'SARGAS_CA.Riders.NoteDice');
  delete globalThis.Roll;
});

test('an attack rider adds to the first d20 roll instead of the damage', async () => {
  const { message } = fakeMessage();
  const d20 = { terms: [{ faces: 20, total: 12 }], _total: 12, resetFormula() {}, _evaluateTotal() { return this.terms.reduce((sum, t) => sum + (t.number ?? t.total ?? 0), 0); }, get total() { return this._total; } };
  message.rolls = [d20, ...message.rolls];
  message.d20Rolls = [d20];
  globalThis.fromUuid = async () => message;
  const result = await addDamageRider(message, { id: 'pack', label: 'Pack Hunting', amount: 3, roll: 'd20' });
  assert.equal(result.ok, true);
  assert.equal(result.total, 15);
  assert.equal(d20.terms.length, 3);
  assert.equal(message.damageRolls[0].terms.length, 1, 'the damage is untouched');
  assert.equal(message.updates[0]['flags.sargas-cosmere-automations.notes.rider-pack'].key, 'SARGAS_CA.Riders.NoteAttack');
});
