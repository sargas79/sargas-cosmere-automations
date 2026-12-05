import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { BASE_DIE, COMMAND_DIE_MARKER, DIE_LADDER, checkCommandDie, dieAppliesToCard, dieFormula, dieKey, ownDieAllowed, readHeldDie, stepSize } from '../scripts/rules/command-die.js';
import { normalizeMarkers, withMarker } from '../scripts/rules/markers.js';
import { _testing, commandDieSize, giveCommandDie, heldDice, takeCommandDie } from '../scripts/core/command-die.js';
import { clearFeatures } from '../scripts/core/feature-store.js';
import { registry } from '../scripts/core/registry.js';
import { markerData } from '../scripts/core/markers.js';
import { matchFor } from '../scripts/data/handbook-ids.js';
import { installWorld, worldActor } from './helpers/envoy.js';
import { uninstallGame } from './helpers/talents.js';

test('the die grows one step at a time and stops at the largest size', () => {
  assert.equal(BASE_DIE, 4);
  assert.deepEqual([0, 1, 2, 3].map((n) => stepSize(n)), [4, 6, 8, 10]);
  assert.equal(stepSize(40), DIE_LADDER.at(-1));
  assert.equal(stepSize(-2), 4);
  assert.equal(stepSize(NaN), 4);
  assert.equal(dieFormula(8), '1d8');
});

test('the Leader may add their own die only on the skills of the talents they have', () => {
  assert.equal(ownDieAllowed('ath', ['talent.demonstrative-command']), true);
  assert.equal(ownDieAllowed('inm', ['talent.demonstrative-command']), false);
  assert.equal(ownDieAllowed('inm', ['talent.confident-command']), true);
  assert.equal(ownDieAllowed('ins', ['talent.shrewd-command']), true);
  assert.equal(ownDieAllowed('lea', ['talent.shrewd-command']), true);
  assert.equal(ownDieAllowed('prs', []), false);
  assert.equal(ownDieAllowed(null, ['talent.shrewd-command']), false);
});

test('a held die reads back only with a real size, and only newer cards may use it', () => {
  assert.deepEqual(readHeldDie({ size: 6, at: 100 }), { size: 6, at: 100 });
  assert.deepEqual(readHeldDie({ size: 6 }), { size: 6, at: 0 });
  assert.equal(readHeldDie({ size: 7 }), null);
  assert.equal(readHeldDie(null), null);
  assert.equal(dieAppliesToCard(150, 100), true);
  assert.equal(dieAppliesToCard(50, 100), false);
  assert.equal(dieAppliesToCard(undefined, 100), false);
  assert.match(dieKey('Actor.abc/def'), /^d-[A-Za-z0-9_-]+$/);
});

test('a die request is checked and each die is added once per card', () => {
  assert.equal(checkCommandDie({ size: 6, id: 'd-a', label: 'Die' }, null), null);
  assert.match(checkCommandDie({ size: 5, id: 'd-a', label: 'Die' }, null), /size/);
  assert.match(checkCommandDie({ size: 6, id: 'a b', label: 'Die' }, null), /id/);
  assert.match(checkCommandDie({ size: 6, id: 'd-a', label: '' }, null), /label/);
  assert.match(checkCommandDie({ size: 6, id: 'd-a', label: 'Die' }, { 'd-a': {} }), /already/);
});

test('markers keep their data and still drop anything else', () => {
  const list = withMarker([], { target: 'A', scope: 'duration', expires: { kind: 'turnEnd', round: 2 }, data: { size: 6, at: 5 } });
  assert.deepEqual(normalizeMarkers(list)[0].data, { size: 6, at: 5 });
  assert.equal(Object.hasOwn(normalizeMarkers([{ target: 'A', scope: 'scene' }])[0], 'data'), false);
  assert.equal(Object.hasOwn(normalizeMarkers([{ target: 'A', scope: 'scene', data: [1] }])[0], 'data'), false);
});

let leader;
let ally;

/** A Leader gets the three growing talents as active features, so the size counts them. */
const GROWERS = ['talent.demonstrative-command', 'talent.confident-command', 'talent.shrewd-command'];

beforeEach(() => {
  clearFeatures();
  leader = worldActor({ uuid: 'Actor.leader', name: 'Leader', talents: ['demonstrative-command', 'shrewd-command'], system: { resources: { foc: { value: 3, max: { value: 8 } } } } });
  ally = worldActor({ uuid: 'Actor.ally', name: 'Ally' });
  installWorld([leader, ally]);
  globalThis.game.combats = [];
  for (const key of GROWERS) registry.register({ id: key, group: 'talents.leader', match: matchFor(key), defaultMode: 'prompt' });
});
afterEach(() => {
  clearFeatures();
  delete globalThis.Roll;
  uninstallGame();
});

test('the die size counts the growing talents the Leader owns and has on', () => {
  assert.equal(commandDieSize(leader), 8);
  assert.equal(commandDieSize(ally), 4);
});

test('giving a die marks the ally with its size, and taking it back removes the mark', async () => {
  const result = await giveCommandDie(leader, ally);
  assert.deepEqual({ ok: result.ok, size: result.size }, { ok: true, size: 8 });
  assert.equal(markerData(ally, COMMAND_DIE_MARKER, leader).size, 8);
  assert.deepEqual(heldDice(ally).map((d) => [d.leaderUuid, d.size]), [['Actor.leader', 8]]);
  await takeCommandDie(leader, ally);
  assert.deepEqual(heldDice(ally), []);
});

/** A card of the ally with a skill d20 and the flags the buttons read. */
function card({ timestamp = Date.now() + 1000, skill = 'ath', flags = {} } = {}) {
  const roll = { terms: [{ faces: 20 }], data: { skill: { id: skill } }, total: 12, resetFormula() {}, _evaluateTotal() { return this.total + (this.added ?? 0); } };
  const message = {
    uuid: 'ChatMessage.m1',
    timestamp,
    rolls: [roll],
    d20Rolls: [roll],
    flags,
    updates: [],
    canUserModify: () => true,
    getFlag: (scope, key) => key.split('.').reduce((o, k) => o?.[k], flags[scope]),
    async update(data) {
      message.updates.push(data);
    },
  };
  return { message, roll };
}

test('the ally gets an Add button for a held die on a later card only, and the Leader a button for their own die', async () => {
  await giveCommandDie(leader, ally);
  const { message, roll } = card({ skill: 'dec' });
  const labels = (actor) => _testing.actionsFor(message, actor, roll).map((a) => a.id);
  assert.deepEqual(labels(ally), ['d-Actor_leader']);
  assert.deepEqual(labels(leader), ['own']);
  const old = card({ timestamp: 1 });
  assert.deepEqual(_testing.actionsFor(old.message, ally, old.roll), []);
  const used = card({ flags: { 'sargas-cosmere-automations': { commandDie: { 'd-Actor_leader': { size: 8 }, own: {} } } } });
  assert.deepEqual(_testing.actionsFor(used.message, ally, used.roll), []);
  assert.deepEqual(_testing.actionsFor(used.message, leader, used.roll), []);
});

test('pressing the held die button rolls it onto the card, notes it and spends the die', async () => {
  const { OperatorTerm } = { OperatorTerm: class { constructor(o) { Object.assign(this, o); } } };
  globalThis.foundry.dice = { terms: { OperatorTerm } };
  globalThis.Roll = class {
    constructor(formula) {
      this.formula = formula;
    }
    async evaluate() {
      this.total = 5;
      this.terms = [{ faces: 8, total: 5 }];
      return this;
    }
  };
  await giveCommandDie(leader, ally);
  const { message, roll } = card();
  roll.added = 5;
  globalThis.fromUuid = async (uuid) => (uuid === message.uuid ? message : uuid === 'Actor.leader' ? leader : uuid === 'Actor.ally' ? ally : null);
  const [action] = _testing.actionsFor(message, ally, roll);
  await action.run();
  const update = message.updates[0];
  assert.equal(roll.terms.length, 3);
  assert.deepEqual(update['flags.sargas-cosmere-automations.commandDie.d-Actor_leader'], { size: 8, rolled: 5 });
  assert.equal(update['flags.sargas-cosmere-automations.notes.commandDie-d-Actor_leader'].params.rolled, 5);
  assert.deepEqual(heldDice(ally), []);
});

test('the own die costs 1 focus and the focus comes back when the card cannot take it', async () => {
  const { message, roll } = card({ skill: 'ath' });
  globalThis.fromUuid = async () => null; // the card is gone: the relay cannot write it
  const [own] = _testing.actionsFor(message, leader, roll);
  await assert.rejects(() => own.run());
  assert.equal(leader.system.resources.foc.value, 3);
  leader.system.resources.foc.value = 0;
  await assert.rejects(() => own.run(), /NoFocus/);
});
