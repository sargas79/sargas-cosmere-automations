import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { WATCHFUL_EYE_RANGE, opportunistAccess } from '../scripts/rules/opportunist.js';
import { clearFeatures } from '../scripts/core/feature-store.js';
import { registry } from '../scripts/core/registry.js';
import { opportunist } from '../scripts/features/talents/agent/opportunist.js';
import { fakeActor, installGame, uninstallGame } from './helpers/talents.js';

const facts = { hasOpportunist: true, hasWatchfulEye: false, isRoller: true, allyInRange: false, state: null, usesLeft: 1 };

test('a character uses Opportunist on their own die while a use is left and the die is untouched', () => {
  assert.equal(opportunistAccess(facts), 'own');
  assert.equal(opportunistAccess({ ...facts, usesLeft: 0 }), null);
  assert.equal(opportunistAccess({ ...facts, state: { by: 'x' } }), null);
  assert.equal(opportunistAccess({ ...facts, hasOpportunist: false }), null);
});

test('an ally die needs Watchful Eye and an ally in range', () => {
  const ally = { ...facts, isRoller: false };
  assert.equal(opportunistAccess(ally), null);
  assert.equal(opportunistAccess({ ...ally, hasWatchfulEye: true }), null);
  assert.equal(opportunistAccess({ ...ally, hasWatchfulEye: true, allyInRange: true }), 'watchful-eye');
  assert.equal(WATCHFUL_EYE_RANGE, 20);
});

/* --- The feature --- */

let kal;
let env;

beforeEach(() => {
  clearFeatures();
  kal = fakeActor({ talents: ['opportunist'] });
  env = installGame({ actors: [kal] });
  registry.register(opportunist);
});
afterEach(() => {
  clearFeatures();
  uninstallGame();
});

const collect = (actor, extra = {}) => registry.collect('plotDieActions', actor, { message: {}, rollIndex: 0, face: 1, state: null, roller: actor, handle: {}, ...extra }).map((c) => c.modifier);

test('the owner of a plot die roll is offered the reroll button', () => {
  const [action] = collect(kal);
  assert.equal(action.id, 'opportunist.reroll');
  assert.equal(action.confirm, undefined);
});

test('nobody else is offered it: another roller, an untouched-die rule and a missing talent', () => {
  assert.deepEqual(collect(kal, { roller: fakeActor({ uuid: 'Actor.other' }) }), []);
  assert.deepEqual(collect(kal, { state: { by: kal.uuid, kind: 'reroll', rerolls: 1 } }), []);
  assert.deepEqual(collect(fakeActor({ talents: [] })), []);
});

test('Prompt mode asks first', () => {
  uninstallGame();
  env = installGame({ actors: [kal], modes: { 'talent.opportunist': 'prompt' } });
  const [action] = collect(kal);
  assert.ok(action.confirm);
});

test('pressing the button spends the round use and rerolls once; a second press is refused', async () => {
  const rerolls = [];
  const handle = { reroll: async (options) => rerolls.push(options) };
  const [action] = collect(kal);
  await action.run(handle);
  assert.deepEqual(rerolls, [{ by: kal.uuid }]);
  assert.deepEqual(kal.flags.uses.opportunist, { scope: 'round', count: 1 });
  assert.deepEqual(collect(kal), []);
  await action.run(handle);
  assert.equal(rerolls.length, 1);
  assert.equal(env.notes.at(-1)[0], 'warn');
});
