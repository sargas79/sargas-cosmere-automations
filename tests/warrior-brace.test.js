import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { isBraceAction } from '../scripts/rules/warrior.js';
import { clearFeatures } from '../scripts/core/feature-store.js';
import { registry } from '../scripts/core/registry.js';
import { endBrace, isBracing, startBrace } from '../scripts/core/brace.js';
import { afterEvent } from '../scripts/rules/markers.js';
import { brace } from '../scripts/features/talents/warrior/brace.js';
import { installWorld, worldActor } from './helpers/envoy.js';
import { uninstallGame } from './helpers/talents.js';

test('only the Brace action is recognised', () => {
  assert.equal(isBraceAction({ system: { id: 'brace' } }), true);
  assert.equal(isBraceAction({ system: { id: 'dodge' } }), false);
  assert.equal(isBraceAction(null), false);
});

let kal;
let combat;

beforeEach(() => {
  clearFeatures();
  kal = worldActor({ uuid: 'Actor.kal', name: 'Kal' });
  installWorld([kal]);
  combat = { started: true, round: 2, combatants: [{ id: 'c1', actor: kal, activated: false }], getFlag: () => undefined };
  globalThis.game.combats = [combat];
  registry.register(brace);
});
afterEach(() => {
  clearFeatures();
  uninstallGame();
});

test('using Brace marks the character until their next turn starts', async () => {
  assert.equal(isBracing(kal), false);
  registry.dispatch('useItem', [{ actor: kal, system: { id: 'brace' } }, {}]);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(isBracing(kal), true);
  const [marker] = kal.flags.markers.brace;
  assert.equal(marker.scope, 'duration');
  // Kal has not acted this round: the next turn start is this round's.
  assert.deepEqual(marker.expires, { kind: 'turnStart', round: 2 });
  assert.equal(afterEvent(kal.flags.markers.brace, { type: 'turnStart', round: 2 }).length, 0, 'the turn start clears it');
  assert.equal(afterEvent(kal.flags.markers.brace, { type: 'turnStart', round: 1 }).length, 1);
});

test('a Brace used on the character\'s own turn lasts to the next round', async () => {
  combat.combatants[0].activated = true;
  await startBrace(kal);
  assert.deepEqual(kal.flags.markers.brace[0].expires, { kind: 'turnStart', round: 3 });
});

test('outside a combat the marker lasts until the scene ends, and can be ended early', async () => {
  globalThis.game.combats = [];
  await startBrace(kal);
  assert.equal(kal.flags.markers.brace[0].scope, 'scene');
  assert.equal(isBracing(kal), true);
  await endBrace(kal);
  assert.equal(isBracing(kal), false);
});

test('other items do not mark the character', async () => {
  registry.dispatch('useItem', [{ actor: kal, system: { id: 'dodge' } }, {}]);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(isBracing(kal), false);
});
