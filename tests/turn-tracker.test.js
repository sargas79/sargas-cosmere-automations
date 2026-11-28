import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initialState, reduce } from '../scripts/rules/turn-tracker.js';
import { PHASES, activationFromChanges, phaseIndex, phaseOf, phasesOfCombatant, speedOfActivation } from '../scripts/rules/phase.js';

/** Feeds events through the reducer and returns every signal as a short string, in order. */
function play(events, start = initialState()) {
  let state = start;
  const out = [];
  for (const event of events) {
    const result = reduce(state, event);
    state = result.state;
    for (const s of result.signals) out.push(describe(s));
  }
  return { out, state };
}

function describe(s) {
  switch (s.hook) {
    case 'turnStart':
    case 'turnEnd':
      return `${s.hook} r${s.round} ${s.combatantId} ${s.phase}`;
    case 'phaseStart':
      return `phaseStart r${s.round} ${s.phase}${s.late ? ' (late)' : ''}`;
    case 'roundStart':
      return `roundStart r${s.round}`;
    default:
      return `${s.hook} ${s.reason}`;
  }
}

const act = (round, combatantId, speed, actorType, boss = false) => ({
  type: 'activate',
  round,
  combatantId,
  speed,
  phase: phaseOf({ speed, actorType }),
  boss,
});

test('phases are ordered fast PC, fast NPC, slow PC, slow NPC', () => {
  assert.deepEqual([...PHASES], ['fastPC', 'fastNPC', 'slowPC', 'slowNPC']);
  assert.equal(phaseOf({ speed: 'fast', actorType: 'character' }), 'fastPC');
  assert.equal(phaseOf({ speed: 'slow', actorType: 'character' }), 'slowPC');
  assert.equal(phaseOf({ speed: 'fast', actorType: 'adversary' }), 'fastNPC');
  assert.equal(phaseOf({ speed: 'slow', actorType: 'adversary' }), 'slowNPC');
  assert.equal(phaseIndex('slowPC'), 2);
});

test('a boss takes part in both its fast and its slow phase', () => {
  assert.deepEqual(phasesOfCombatant({ actorType: 'adversary', turnSpeed: 'slow', isBoss: true }), ['fastNPC', 'slowNPC']);
  assert.deepEqual(phasesOfCombatant({ actorType: 'character', turnSpeed: 'fast', isBoss: false }), ['fastPC']);
});

test('activation flags are read from an updateCombatant change set', () => {
  assert.equal(activationFromChanges({ flags: { 'cosmere-rpg': { activated: true } } }), 'normal');
  assert.equal(activationFromChanges({ flags: { 'cosmere-rpg': { bossFastActivated: true } } }), 'bossFast');
  assert.equal(activationFromChanges({ flags: { 'cosmere-rpg': { activated: false, bossFastActivated: false } } }), null);
  assert.equal(activationFromChanges({ flags: { other: { activated: true } } }), null);
  assert.equal(activationFromChanges({ name: 'x' }), null);
  assert.equal(activationFromChanges(undefined), null);
});

test('a boss fast activation is a fast turn whatever its turn speed flag says', () => {
  assert.equal(speedOfActivation('bossFast', 'slow'), 'fast');
  assert.equal(speedOfActivation('normal', 'slow'), 'slow');
  assert.equal(speedOfActivation('normal', 'fast'), 'fast');
});

test('a full round with PCs, an adversary and a boss fires each signal once, in order', () => {
  const { out } = play([
    { type: 'round', round: 1 },
    act(1, 'pc1', 'fast', 'character'),
    act(1, 'orc', 'fast', 'adversary'),
    act(1, 'boss', 'fast', 'adversary', true),
    act(1, 'pc2', 'slow', 'character'),
    act(1, 'boss', 'slow', 'adversary', true),
    { type: 'round', round: 2 },
  ]);
  assert.deepEqual(out, [
    'roundStart r1',
    'phaseStart r1 fastPC',
    'turnStart r1 pc1 fastPC',
    'turnEnd r1 pc1 fastPC',
    'phaseStart r1 fastNPC',
    'turnStart r1 orc fastNPC',
    'turnEnd r1 orc fastNPC',
    'turnStart r1 boss fastNPC',
    'turnEnd r1 boss fastNPC',
    'phaseStart r1 slowPC',
    'turnStart r1 pc2 slowPC',
    'turnEnd r1 pc2 slowPC',
    'phaseStart r1 slowNPC',
    'turnStart r1 boss slowNPC',
    'turnEnd r1 boss slowNPC',
    'roundStart r2',
  ]);
});

test('the boss gets two turn starts and two turn ends per round', () => {
  const { out } = play([
    { type: 'round', round: 1 },
    act(1, 'boss', 'fast', 'adversary', true),
    act(1, 'boss', 'slow', 'adversary', true),
    { type: 'round', round: 2 },
  ]);
  assert.equal(out.filter((s) => s.startsWith('turnStart r1 boss')).length, 2);
  assert.equal(out.filter((s) => s.startsWith('turnEnd r1 boss')).length, 2);
});

test('phases that were skipped over are announced late, once, before the turn that jumped past them', () => {
  const { out } = play([
    { type: 'round', round: 1 },
    act(1, 'orc', 'slow', 'adversary'),
    act(1, 'pc1', 'fast', 'character'),
  ]);
  assert.deepEqual(out, [
    'roundStart r1',
    'phaseStart r1 fastPC (late)',
    'phaseStart r1 fastNPC (late)',
    'phaseStart r1 slowPC (late)',
    'phaseStart r1 slowNPC',
    'turnStart r1 orc slowNPC',
    // The PC acting afterwards finds its phase already announced.
    'turnEnd r1 orc slowNPC',
    'turnStart r1 pc1 fastPC',
  ]);
});

test('a new round ends the open turn and announces the phases nobody acted in', () => {
  const { out } = play([
    { type: 'round', round: 1 },
    act(1, 'pc1', 'fast', 'character'),
    { type: 'round', round: 2 },
  ]);
  assert.deepEqual(out.slice(3), [
    'turnEnd r1 pc1 fastPC',
    'phaseStart r1 fastNPC (late)',
    'phaseStart r1 slowPC (late)',
    'phaseStart r1 slowNPC (late)',
    'roundStart r2',
  ]);
});

test('repeating the same round does nothing', () => {
  const { out, state } = play([{ type: 'round', round: 1 }, act(1, 'pc1', 'fast', 'character'), { type: 'round', round: 1 }]);
  assert.equal(out.filter((s) => s.startsWith('roundStart')).length, 1);
  assert.equal(state.open.combatantId, 'pc1');
});

test('an activation in an unseen round catches up first (another GM client took over)', () => {
  const { out } = play([act(3, 'pc1', 'fast', 'character')]);
  assert.deepEqual(out, ['roundStart r3', 'phaseStart r3 fastPC', 'turnStart r3 pc1 fastPC']);
});

test('ending the scene closes the open turn, signals sceneEnd and resets', () => {
  const { out, state } = play([{ type: 'round', round: 1 }, act(1, 'pc1', 'fast', 'character'), { type: 'end', reason: 'combatDeleted' }]);
  assert.deepEqual(out.slice(-2), ['turnEnd r1 pc1 fastPC', 'sceneEnd combatDeleted']);
  assert.deepEqual(state, initialState());
  // A scene end with no combat running still signals.
  assert.deepEqual(play([{ type: 'end', reason: 'manual' }]).out, ['sceneEnd manual']);
});

test('reset closes the open turn without a scene end', () => {
  const { out, state } = play([{ type: 'round', round: 1 }, act(1, 'pc1', 'fast', 'character'), { type: 'reset' }]);
  assert.equal(out.at(-1), 'turnEnd r1 pc1 fastPC');
  assert.ok(!out.some((s) => s.startsWith('sceneEnd')));
  assert.deepEqual(state, initialState());
});

test('the reducer does not change the state it is given', () => {
  const state = { round: 1, open: { combatantId: 'a', speed: 'fast', phase: 'fastPC' }, fired: ['fastPC'] };
  const frozen = structuredClone(state);
  reduce(state, act(1, 'b', 'slow', 'character'));
  assert.deepEqual(state, frozen);
});
