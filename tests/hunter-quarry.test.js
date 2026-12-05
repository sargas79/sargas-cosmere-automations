import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { isQuarryTest, quarryAdvantage } from '../scripts/rules/hunter.js';
import { expiryAtThisTurnEnd } from '../scripts/rules/duration.js';
import { clearFeatures } from '../scripts/core/feature-store.js';
import { registry } from '../scripts/core/registry.js';
import { _testing, clearQuarry, getQuarry, isQuarry, quarryHolders, setQuarry } from '../scripts/core/quarry.js';
import { SEEK_QUARRY_ID, seekQuarry, setQuarryHandler } from '../scripts/features/talents/hunter/seek-quarry.js';
import { installWorld, worldActor } from './helpers/envoy.js';
import { uninstallGame } from './helpers/talents.js';

test('the quarry advantage covers attacks, Gain Advantage and the skills that find or study', () => {
  assert.equal(isQuarryTest({ isAttack: true }), true);
  assert.equal(isQuarryTest({ itemId: 'gain_advantage' }), true);
  assert.equal(isQuarryTest({ itemId: 'gain-advantage' }), true);
  for (const skillId of ['prc', 'sur', 'ins', 'ded']) assert.equal(isQuarryTest({ skillId }), true, skillId);
  assert.equal(isQuarryTest({ skillId: 'prs' }), false);
  assert.equal(isQuarryTest({}), false);
});

test('the advantage needs the quarry among the targets', () => {
  const attack = { isAttack: true };
  assert.equal(quarryAdvantage(attack, ['A', 'B'], 'B'), true);
  assert.equal(quarryAdvantage(attack, ['A'], 'B'), false);
  assert.equal(quarryAdvantage(attack, [], 'B'), false);
  assert.equal(quarryAdvantage(attack, ['B'], null), false);
  assert.equal(quarryAdvantage({ skillId: 'prs' }, ['B'], 'B'), false);
});

test('until the end of your turn: the running turn, or the next one when it is over', () => {
  assert.deepEqual(expiryAtThisTurnEnd({ round: 3, ownTurn: 'during' }), { kind: 'turnEnd', round: 3 });
  assert.deepEqual(expiryAtThisTurnEnd({ round: 3, ownTurn: 'before' }), { kind: 'turnEnd', round: 3 });
  assert.deepEqual(expiryAtThisTurnEnd({ round: 3, ownTurn: 'after' }), { kind: 'turnEnd', round: 4 });
});

let hunter;
let wolf;
let boar;
let ally;
let prompts;
let env;

beforeEach(() => {
  clearFeatures();
  hunter = worldActor({ uuid: 'Actor.hunter', name: 'Hunter', talents: ['seek-quarry'] });
  wolf = worldActor({ uuid: 'Actor.wolf', name: 'Wolf', type: 'adversary' });
  boar = worldActor({ uuid: 'Actor.boar', name: 'Boar', type: 'adversary' });
  ally = worldActor({ uuid: 'Actor.ally', name: 'Ally' });
  env = installWorld([hunter, wolf, boar, ally]);
  globalThis.game.actors = [hunter, wolf, boar, ally];
  globalThis.game.scenes = [];
  prompts = [];
  registry.setContextBinder((ctx) => {
    ctx.prompt = (options) => prompts.push({ ...options, featureId: ctx.feature.id });
  });
  registry.register(seekQuarry);
});
afterEach(() => {
  clearFeatures();
  registry.setContextBinder(() => {});
  uninstallGame();
});

test('a quarry is set as a marker without an expiry, read back, and replaced by the next one', async () => {
  assert.equal(getQuarry(hunter), null);
  assert.equal(await setQuarry(hunter, wolf), true);
  assert.equal(getQuarry(hunter), wolf);
  assert.equal(isQuarry(hunter, wolf), true);
  assert.deepEqual(hunter.flags.markers.quarry, [{ target: 'Actor.wolf', scope: 'duration' }]);
  assert.equal(await setQuarry(hunter, boar), true);
  assert.equal(getQuarry(hunter), boar);
  assert.equal(isQuarry(hunter, wolf), false);
  assert.deepEqual(hunter.flags.markers.quarry.map((m) => m.target), ['Actor.boar']);
});

test('nobody pursues themselves, and the pursuit can be ended', async () => {
  assert.equal(await setQuarry(hunter, hunter), false);
  await setQuarry(hunter, wolf);
  assert.equal(await clearQuarry(hunter), true);
  assert.equal(getQuarry(hunter), null);
});

test('the holders of a quarry are the hunters pursuing it', async () => {
  await setQuarry(hunter, wolf);
  assert.deepEqual(quarryHolders(wolf).map((a) => a.uuid), ['Actor.hunter']);
  assert.deepEqual(quarryHolders(boar), []);
});

const mods = (ctx) => registry.collect('rollMods', hunter, ctx).map((m) => m.modifier);

test('advantage on attacks against the quarry while it is targeted, and not against anyone else', async () => {
  await setQuarry(hunter, wolf);
  assert.deepEqual(mods({ isAttack: true, targets: [wolf] }).map((m) => m.advantage), [true]);
  assert.deepEqual(mods({ isAttack: true, targets: [boar] }), []);
  assert.deepEqual(mods({ isAttack: true, targets: [] }), []);
  assert.deepEqual(mods({ isAttack: false, skillId: 'prc', targets: [wolf] }).map((m) => m.advantage), [true]);
  assert.deepEqual(mods({ isAttack: false, skillId: 'prs', targets: [wolf] }), []);
  assert.deepEqual(mods({ isAttack: false, item: { system: { id: 'gain_advantage' } }, targets: [wolf] }).map((m) => m.advantage), [true]);
});

test('using Seek Quarry with a target offers to set it, and without one says so', () => {
  registry.dispatch('useItem', [{ actor: hunter, system: { id: SEEK_QUARRY_ID } }, {}]);
  assert.equal(prompts.length, 0);
  assert.equal(env.notes.at(-1)[0], 'info');
  globalThis.game.user.targets = new Set([{ actor: wolf }, { actor: hunter }]);
  registry.dispatch('useItem', [{ actor: hunter, system: { id: SEEK_QUARRY_ID } }, {}]);
  assert.equal(prompts.length, 1);
  assert.equal(prompts[0].handler, 'talent.seek-quarry.set');
  assert.deepEqual(prompts[0].data, { targetUuid: 'Actor.wolf' });
  registry.dispatch('useItem', [{ actor: hunter, system: { id: 'something-else' } }, {}]);
  assert.equal(prompts.length, 1);
});

test('applying sets the quarry and Undo brings the earlier one back (or none)', async () => {
  await setQuarry(hunter, boar);
  const out = await setQuarryHandler.apply({ actor: hunter, data: { targetUuid: 'Actor.wolf' } });
  assert.equal(getQuarry(hunter), wolf);
  assert.deepEqual(out, { previousUuid: 'Actor.boar' });
  await setQuarryHandler.undo({ actor: hunter, undoData: out });
  assert.equal(getQuarry(hunter), boar);
  await clearQuarry(hunter);
  const second = await setQuarryHandler.apply({ actor: hunter, data: { targetUuid: 'Actor.wolf' } });
  await setQuarryHandler.undo({ actor: hunter, undoData: second });
  assert.equal(getQuarry(hunter), null);
});

test('damage that takes the quarry to 0 health tells its hunters, once, and nothing else does', async () => {
  await setQuarry(hunter, wolf);
  wolf.system.resources.hea.value = 0;
  _testing.onApplyDamage(wolf, { dealt: 4 });
  _testing.onApplyDamage(wolf, { dealt: 0 });
  _testing.onApplyDamage(boar, { dealt: 4 });
  boar.system.resources.hea.value = 0;
  _testing.onApplyDamage(boar, { dealt: 4 });
  const fired = env.hooks.filter(([name]) => name.endsWith('quarryDown'));
  assert.equal(fired.length, 1);
  assert.equal(fired[0][1].actor, hunter);
  assert.equal(fired[0][1].quarry, wolf);
});
