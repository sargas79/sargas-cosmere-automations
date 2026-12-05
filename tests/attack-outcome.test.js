import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { ATTRIBUTE_GROUPS, TALENT_DEFENSES, defenseForTest, defenseTypeFor, finalOutcome, grazedTargets, hitOrMiss, isAttackMessage, isDamageApplication, isListedTestItem, isTestMessage, reportOnce, resolveTargets } from '../scripts/rules/attack-outcome.js';
import { _testing } from '../scripts/core/attack-outcome.js';
import { HOOK_ADAPTERS } from '../scripts/core/registry.js';

const targets = [
  { uuid: 'Actor.low', name: 'Low', def: { phy: 10, cog: 14, spi: 12 } },
  { uuid: 'Actor.high', name: 'High', def: { phy: 16, cog: 11, spi: 12 } },
];

test('a total that reaches the defense hits and anything lower misses', () => {
  assert.equal(hitOrMiss(14, 14), 'hit');
  assert.equal(hitOrMiss(15, 14), 'hit');
  assert.equal(hitOrMiss(13, 14), 'miss');
  assert.equal(hitOrMiss(NaN, 14), 'miss');
});

test('each target is judged against the defense of the attack type', () => {
  const byUuid = (defenseType) => Object.fromEntries(resolveTargets({ total: 13, targets, defenseType }).map((r) => [r.uuid, r.outcome]));
  assert.deepEqual(byUuid('phy'), { 'Actor.low': 'hit', 'Actor.high': 'miss' });
  assert.deepEqual(byUuid('cog'), { 'Actor.low': 'miss', 'Actor.high': 'hit' });
  assert.deepEqual(byUuid('spi'), { 'Actor.low': 'hit', 'Actor.high': 'hit' });
});

test('the defense type is Physical unless the item says otherwise', () => {
  assert.equal(defenseTypeFor(undefined), 'phy');
  assert.equal(defenseTypeFor('cog'), 'cog');
  assert.equal(defenseTypeFor('bogus'), 'phy');
});

test('a graze overrides the roll result', () => {
  assert.equal(finalOutcome('miss', true), 'graze');
  assert.equal(finalOutcome('hit', true), 'graze');
  assert.equal(finalOutcome('hit', false), 'hit');
});

test('only action cards with a d20 test, targets and damage or an attack item are attacks', () => {
  const base = { type: 'action', d20Total: 12, damageRolls: 1, targets };
  assert.equal(isAttackMessage(base), true);
  assert.equal(isAttackMessage({ ...base, damageRolls: 0 }), false);
  assert.equal(isAttackMessage({ ...base, damageRolls: 0, hasAttackItem: true }), true);
  assert.equal(isAttackMessage({ ...base, targets: [] }), false);
  assert.equal(isAttackMessage({ ...base, d20Total: null }), false);
  assert.equal(isAttackMessage({ ...base, type: 'skill' }), false);
});

test('a graze goes to the card targets the damage was applied to', () => {
  assert.deepEqual(grazedTargets(targets, ['Actor.high', 'Actor.other']), ['Actor.high']);
  assert.deepEqual(grazedTargets(targets, []), []);
});

test('only the damage buttons count as applying damage', () => {
  assert.equal(isDamageApplication({ action: 'apply-damage', multiplier: '1' }), true);
  assert.equal(isDamageApplication({ action: 'apply-damage', multiplier: '0.5' }), true);
  assert.equal(isDamageApplication({ action: 'apply-damage', multiplier: '-1' }), false);
  assert.equal(isDamageApplication({ action: 'reduce-focus' }), false);
});

test('reportOnce reports each message, target and outcome once', () => {
  const seen = new Set();
  assert.equal(reportOnce(seen, 'm', 't', 'miss'), true);
  assert.equal(reportOnce(seen, 'm', 't', 'miss'), false);
  assert.equal(reportOnce(seen, 'm', 't', 'graze'), true);
});

/* --- The Foundry side, with stand-ins --- */

const attacker = { uuid: 'Actor.attacker', name: 'Attacker' };
const actors = { 'Actor.low': { uuid: 'Actor.low', name: 'Low' }, 'Actor.high': { uuid: 'Actor.high', name: 'High' } };

function attackMessage(extra = {}) {
  const flags = { 'message.type': 'action', 'message.targets': targets, 'message.item': 'Item.strike' };
  return {
    id: 'msg1',
    useGraze: false,
    rolls: [],
    d20Rolls: [{ total: 13 }],
    damageRolls: [{}],
    actorSource: attacker,
    itemSource: { hasAttack: () => true, getFlag: () => undefined },
    getFlag: (scope, key) => (scope === 'cosmere-rpg' ? flags[key] : undefined),
    ...extra,
  };
}

let fired;
beforeEach(() => {
  fired = [];
  _testing.reported.clear();
  _testing.reportedTests.clear();
  globalThis.game = { user: { id: 'me', targets: new Set() } };
  globalThis.canvas = { tokens: { controlled: [] } };
  globalThis.Hooks = { callAll: (name, payload) => fired.push({ name, ...payload }) };
  globalThis.fromUuidSync = (uuid) => actors[uuid] ?? null;
  globalThis.ChatMessage = { getSpeakerActor: () => attacker };
});
afterEach(() => {
  for (const key of ['game', 'canvas', 'Hooks', 'fromUuidSync', 'ChatMessage']) delete globalThis[key];
});

test('the attacker client reports a hit and a miss for each target, once', () => {
  const message = attackMessage();
  _testing.onCreateMessage(message, {}, 'me');
  assert.deepEqual(
    fired.map((f) => [f.name, f.target.uuid, f.outcome, f.attacker.uuid]),
    [
      ['sargas-cosmere-automations.attackResolved', 'Actor.low', 'hit', 'Actor.attacker'],
      ['sargas-cosmere-automations.attackResolved', 'Actor.high', 'miss', 'Actor.attacker'],
    ],
  );
  assert.equal(fired[0].message, message);
  assert.ok(fired[0].item);
  _testing.onCreateMessage(message, {}, 'me');
  assert.equal(fired.length, 2);
});

test('another client does not report the attack', () => {
  _testing.onCreateMessage(attackMessage(), {}, 'someone-else');
  assert.equal(fired.length, 0);
});

test('a card that is not an attack is ignored', () => {
  _testing.onCreateMessage(attackMessage({ d20Rolls: [], rolls: [] }), {}, 'me');
  assert.equal(fired.length, 0);
});

test('applying damage with the graze switch on reports a graze for the targets it goes to', () => {
  const message = attackMessage({ useGraze: true });
  globalThis.canvas.tokens.controlled = [{ actor: actors['Actor.high'] }];
  const event = { currentTarget: { dataset: { action: 'apply-damage', multiplier: '1' } } };
  assert.equal(_testing.onInteract(message, event), undefined);
  assert.deepEqual(fired.map((f) => [f.target.uuid, f.outcome]), [['Actor.high', 'graze']]);
  _testing.onInteract(message, event);
  assert.equal(fired.length, 1);
});

test('applying full damage, or pressing another button, reports nothing', () => {
  globalThis.canvas.tokens.controlled = [{ actor: actors['Actor.high'] }];
  _testing.onInteract(attackMessage({ useGraze: false }), { currentTarget: { dataset: { action: 'apply-damage', multiplier: '1' } } });
  _testing.onInteract(attackMessage({ useGraze: true }), { currentTarget: { dataset: { action: 'reduce-focus' } } });
  assert.equal(fired.length, 0);
});

test('the registry hook adapters pick the attacker or the target as the subject actor', () => {
  const payload = { attacker, target: actors['Actor.low'], outcome: 'miss', item: {}, message: {} };
  assert.equal(HOOK_ADAPTERS.attackResolved.subjects([payload])[0].actor, attacker);
  assert.equal(HOOK_ADAPTERS.attackResolvedAsTarget.subjects([payload])[0].actor, actors['Actor.low']);
  assert.equal(HOOK_ADAPTERS.attackResolved.subjects([payload])[0].outcome, 'miss');
  assert.deepEqual(HOOK_ADAPTERS.attackResolved.subjects([{ target: attacker }]), []);
  assert.equal(HOOK_ADAPTERS.attackResolved.event, 'sargas-cosmere-automations.attackResolved');
});

/* --- Talent defenses and plain tests --- */

test('talents that aim at Cognitive or Spiritual defense are listed by id', () => {
  assert.equal(defenseTypeFor(undefined, 'cheap-shot'), 'cog');
  assert.equal(defenseTypeFor(undefined, 'get-em-talking'), 'spi');
  assert.equal(defenseTypeFor(undefined, 'strike'), 'phy');
  assert.equal(defenseTypeFor('spi', 'cheap-shot'), 'spi');
  assert.equal(isListedTestItem('close-the-case'), true);
  assert.equal(isListedTestItem('strike'), false);
  assert.equal(isListedTestItem(undefined), false);
  assert.ok(Object.keys(TALENT_DEFENSES).length >= 4);
});

test('the Hunter talents that test Cognitive defense are listed, and the ranged shot stays Physical', () => {
  for (const id of ['sharp-eye', 'fatal-thrust', 'startling-blow']) assert.equal(defenseTypeFor(undefined, id), 'cog', id);
  assert.equal(defenseTypeFor(undefined, 'tagging-shot'), 'phy');
  assert.equal(isListedTestItem('sharp-eye'), true, 'a test without damage still counts');
});

test('the Leader talents that test a mind defense are listed', () => {
  assert.equal(defenseTypeFor(undefined, 'valiant-intervention'), 'spi');
  assert.equal(isListedTestItem('valiant-intervention'), true);
});

test('a plain test is measured against the defense of its attribute group', () => {
  assert.deepEqual(ATTRIBUTE_GROUPS, { str: 'phy', spd: 'phy', int: 'cog', wil: 'cog', awa: 'spi', pre: 'spi' });
  assert.equal(defenseForTest(undefined, undefined, 'int'), 'cog');
  assert.equal(defenseForTest(undefined, undefined, 'pre'), 'spi');
  assert.equal(defenseForTest(undefined, undefined, null), 'phy');
  assert.equal(defenseForTest(undefined, 'get-em-talking', 'int'), 'spi');
  assert.equal(defenseForTest('phy', 'get-em-talking', 'int'), 'phy');
});

test('a test message needs a total and at least one target', () => {
  assert.equal(isTestMessage({ type: 'skill', d20Total: 12, targets }), true);
  assert.equal(isTestMessage({ type: 'action', d20Total: 12, targets }), true);
  assert.equal(isTestMessage({ type: 'taken', d20Total: 12, targets }), false);
  assert.equal(isTestMessage({ type: 'skill', d20Total: null, targets }), false);
  assert.equal(isTestMessage({ type: 'skill', d20Total: 12, targets: [] }), false);
});

test('a skill test with targets that is not an attack reports testResolved against its attribute defense', () => {
  const flags = { 'message.type': 'skill', 'message.targets': targets };
  const message = {
    id: 'msg-skill',
    rolls: [],
    d20Rolls: [{ total: 12, data: { skill: { attribute: 'int' } } }],
    damageRolls: [],
    actorSource: attacker,
    itemSource: null,
    getFlag: (scope, key) => (scope === 'cosmere-rpg' ? flags[key] : undefined),
  };
  _testing.reportedTests.clear();
  _testing.onCreateMessage(message, {}, 'me');
  // Cognitive defense: Low 14, High 11. A total of 12 misses Low and beats High.
  assert.deepEqual(fired.map((f) => [f.name, f.target.uuid, f.outcome, f.attributeId]), [
    ['sargas-cosmere-automations.testResolved', 'Actor.low', 'miss', 'int'],
    ['sargas-cosmere-automations.testResolved', 'Actor.high', 'hit', 'int'],
  ]);
  _testing.onCreateMessage(message, {}, 'me');
  assert.equal(fired.length, 2);
});

test('a listed talent without damage counts as an attack and uses its own defense', () => {
  const flags = { 'message.type': 'action', 'message.targets': targets, 'message.item': 'Item.gt' };
  const message = {
    id: 'msg-gt',
    rolls: [],
    d20Rolls: [{ total: 12 }],
    damageRolls: [],
    actorSource: attacker,
    itemSource: { system: { id: 'get-em-talking' }, hasAttack: () => false, getFlag: () => undefined },
    getFlag: (scope, key) => (scope === 'cosmere-rpg' ? flags[key] : undefined),
  };
  _testing.onCreateMessage(message, {}, 'me');
  // Spiritual defense is 12 for both: a total of 12 hits both.
  assert.deepEqual(fired.map((f) => [f.name, f.target.uuid, f.outcome]), [
    ['sargas-cosmere-automations.attackResolved', 'Actor.low', 'hit'],
    ['sargas-cosmere-automations.attackResolved', 'Actor.high', 'hit'],
  ]);
});

test('the testResolved adapter takes the tester as the subject actor', () => {
  const payload = { attacker: { uuid: 'Actor.a' }, target: { uuid: 'Actor.t' }, outcome: 'hit' };
  const [subject] = HOOK_ADAPTERS.testResolved.subjects([payload]);
  assert.equal(subject.actor.uuid, 'Actor.a');
});

/* --- Markers dropped by a miss --- */

test('a registered miss marker is cleared from the target that was missed, and only that one', async () => {
  const flagStore = { markers: { 'test-illusion': [{ target: 'Actor.low', scope: 'scene' }] } };
  const written = [];
  const holder = {
    uuid: 'Actor.low',
    getFlag: (scope, key) => key.split('.').reduce((o, k) => o?.[k], flagStore),
  };
  globalThis.game = { user: { isGM: true, id: 'gm' }, users: { activeGM: null } };
  globalThis.fromUuid = async () => ({ ...holder, canUserModify: () => true, documentName: 'Actor', setFlag: async (scope, key, value) => written.push([key, value]) });
  _testing.missMarkerKinds.add('test-illusion');
  try {
    await _testing.clearMissMarkers({ uuid: 'Actor.high', getFlag: () => undefined });
    assert.deepEqual(written, [], 'a target without the marker is untouched');
    await _testing.clearMissMarkers(holder);
    assert.deepEqual(written, [['markers.test-illusion', []]]);
  } finally {
    _testing.missMarkerKinds.delete('test-illusion');
    delete globalThis.fromUuid;
  }
});
