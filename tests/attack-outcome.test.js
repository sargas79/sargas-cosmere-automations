import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { defenseTypeFor, finalOutcome, grazedTargets, hitOrMiss, isAttackMessage, isDamageApplication, reportOnce, resolveTargets } from '../scripts/rules/attack-outcome.js';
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
