import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { activeResult, faceFromUniform, faceKind, normalizePlotState, resultForFace, sameSide, setActiveFace, sureOutcomeFace, termTotal, withinRange } from '../scripts/rules/plot-die.js';
import { plotRolls } from '../scripts/core/plot-die.js';
import { run } from '../scripts/core/relay.js';

test('faces 1 and 2 are complications, 3 and 4 blank, 5 and 6 opportunities', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6].map(faceKind), ['complication', 'complication', 'blank', 'blank', 'opportunity', 'opportunity']);
});

test('a uniform number picks a face', () => {
  assert.deepEqual([0, 0.1666, 0.17, 0.5, 0.99, 1].map(faceFromUniform), [1, 1, 2, 4, 6, 6]);
});

test('the stored result matches what the system writes', () => {
  assert.deepEqual(resultForFace(1), { result: 1, active: true, failure: true, count: 2 });
  assert.deepEqual(resultForFace(2), { result: 2, active: true, failure: true, count: 4 });
  assert.deepEqual(resultForFace(4), { result: 4, active: true, count: 0 });
  assert.deepEqual(resultForFace(6), { result: 6, active: true, success: true, count: 0 });
  assert.throws(() => resultForFace(7));
});

test('Sure Outcome improves a complication or a blank and leaves an opportunity', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6].map(sureOutcomeFace), [4, 4, 5, 5, null, null]);
});

test('setting the active face rewrites the result and the cached total', () => {
  const term = { results: [resultForFace(1)], _total: 2 };
  assert.deepEqual(setActiveFace(term, 6), { from: 1, to: 6 });
  assert.deepEqual(term.results[0], { result: 6, active: true, success: true, count: 0, discarded: false });
  assert.equal(term._total, 0);
  setActiveFace(term, 2);
  assert.equal(term._total, 4);
  assert.equal(term.results[0].success, undefined);
});

test('with two results only the kept one changes', () => {
  const term = { results: [{ ...resultForFace(5), active: false, discarded: true }, resultForFace(1)], _total: 2 };
  assert.equal(activeResult(term.results).result, 1);
  setActiveFace(term, 3);
  assert.equal(term.results[0].result, 5);
  assert.equal(term.results[1].result, 3);
  assert.equal(termTotal(term.results), 0);
});

test('a term with nothing active cannot be changed', () => {
  assert.equal(setActiveFace({ results: [] }, 3), null);
});

test('stored state is read defensively', () => {
  assert.equal(normalizePlotState(null), null);
  assert.equal(normalizePlotState({ kind: 'set' }), null);
  assert.deepEqual(normalizePlotState({ by: 'Actor.a', kind: 'set', rerolls: -2 }), { by: 'Actor.a', kind: 'set', rerolls: 0 });
  assert.deepEqual(normalizePlotState({ by: 'Actor.a', kind: 'reroll', rerolls: 1 }), { by: 'Actor.a', kind: 'reroll', rerolls: 1 });
});

test('range and sides', () => {
  assert.equal(withinRange(20, 20), true);
  assert.equal(withinRange(25, 20), false);
  assert.equal(withinRange(null, 20), false);
  assert.equal(sameSide(1, 1), true);
  assert.equal(sameSide(1, -1), false);
  assert.equal(sameSide(0, 0), false);
  assert.equal(sameSide(undefined, 1), false);
});

/* --- The card --- */

function fakeMessage(face = 1) {
  const term = { isPlotDie: true, results: [resultForFace(face)], _total: resultForFace(face).count };
  const roll = {
    terms: [{ faces: 20 }, term],
    _total: 12,
    _evaluateTotal() {
      return 10 + term._total;
    },
    get total() {
      return this._total;
    },
  };
  const message = {
    uuid: 'ChatMessage.m1',
    rolls: [roll],
    updates: [],
    canUserModify: () => true,
    getFlag: () => undefined,
    async update(data) {
      this.updates.push(data);
    },
  };
  return { message, roll, term };
}

beforeEach(() => {
  globalThis.game = { user: { isGM: true, id: 'gm' }, users: { activeGM: null }, i18n: { localize: (k) => k } };
  globalThis.ui = { notifications: { warn() {} } };
});
afterEach(() => {
  for (const key of ['game', 'ui', 'fromUuid']) delete globalThis[key];
});

test('plotRolls finds the d20 rolls that carry a plot die', () => {
  const { message } = fakeMessage();
  assert.deepEqual(plotRolls(message).map((r) => r.index), [0]);
  assert.deepEqual(plotRolls({ rolls: [{ terms: [{ faces: 20 }] }] }), []);
});

test('the setPlotDie operation rewrites the roll, records the state and adds a note', async () => {
  const { message, roll, term } = fakeMessage(1);
  globalThis.fromUuid = async () => message;
  const state = { by: 'Actor.spy', kind: 'reroll', rerolls: 1 };
  const result = await run('setPlotDie', { messageUuid: message.uuid, rollIndex: 0, face: 6, state, verb: 'reroll', name: 'Kal' });
  assert.equal(result.ok, true);
  assert.deepEqual(result.result, { from: 1, to: 6, total: 10 });
  assert.equal(roll.total, 10);
  assert.equal(term.results[0].result, 6);
  const [update] = message.updates;
  assert.equal(update.rolls, message.rolls);
  assert.deepEqual(update['flags.sargas-cosmere-automations.plotDie.0'], state);
  assert.equal(update['flags.sargas-cosmere-automations.notes.plotDie-0'].key, 'SARGAS_CA.PlotDie.NoteReroll');
});

test('the setPlotDie operation refuses bad input', async () => {
  const { message } = fakeMessage();
  globalThis.fromUuid = async () => message;
  const base = { messageUuid: message.uuid, rollIndex: 0, face: 3, state: { by: 'a', kind: 'set', rerolls: 0 }, verb: 'set', name: 'Kal' };
  assert.match((await run('setPlotDie', { ...base, face: 9 })).error, /face/);
  assert.match((await run('setPlotDie', { ...base, verb: 'cheat' })).error, /verb/);
  assert.match((await run('setPlotDie', { ...base, state: null })).error, /state/);
  assert.equal((await run('setPlotDie', { ...base, rollIndex: 4 })).ok, false);
});
