import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { CHALLENGED_BY, PACIFIED, allNonMinionsPacified, enemiesIn, hasItemId, isMinion, notesInclude, wellDressedApplies } from '../scripts/rules/envoy.js';
import { clearFeatures } from '../scripts/core/feature-store.js';
import { registry } from '../scripts/core/registry.js';
import { hasMarker, markedTargets } from '../scripts/core/markers.js';
import { calmAppeal, drainHandler, pacifyHandler, peacefulSolution, practicedOratory, steadfastChallenge, steadfastHandler, wellDressed } from '../scripts/features/talents/envoy/diplomat.js';
import { collected } from '../scripts/features/talents/agent/spy.js';
import { installWorld, worldActor } from './helpers/envoy.js';
import { uninstallGame } from './helpers/talents.js';

test('Well Dressed needs a social skill, the right clothes and the scene use still unspent', () => {
  const ok = { skillId: 'prs', dressed: true, usesLeft: 1 };
  assert.equal(wellDressedApplies(ok), true);
  assert.equal(wellDressedApplies({ ...ok, skillId: 'dec' }), true);
  assert.equal(wellDressedApplies({ ...ok, skillId: 'ath' }), false);
  assert.equal(wellDressedApplies({ ...ok, dressed: false }), false);
  assert.equal(wellDressedApplies({ ...ok, usesLeft: 0 }), false);
  assert.equal(wellDressedApplies({ ...ok, skillId: null }), false);
});

test('Peaceful Solution looks at hostile non-minions only, and needs at least one', () => {
  const combatants = [
    { uuid: 'A.envoy', disposition: 1, minion: false },
    { uuid: 'A.ally', disposition: 1, minion: false },
    { uuid: 'A.boss', disposition: -1, minion: false },
    { uuid: 'A.grunt', disposition: -1, minion: true },
    { uuid: 'A.bystander', disposition: 0, minion: false },
  ];
  const enemies = enemiesIn('A.envoy', combatants);
  assert.deepEqual(enemies.map((e) => e.uuid), ['A.boss', 'A.grunt']);
  assert.equal(allNonMinionsPacified(enemies, ['A.boss']), true);
  assert.equal(allNonMinionsPacified(enemies, ['A.grunt']), false);
  assert.equal(allNonMinionsPacified([{ uuid: 'A.grunt', minion: true }], []), false, 'only minions: nothing to pacify');
  assert.equal(isMinion({ system: { role: 'minion' } }), true);
  assert.equal(isMinion({ system: { role: 'boss' } }), false);
});

test('item ids and roll notes are read safely', () => {
  assert.equal(hasItemId({ system: { id: 'steadfast-challenge' } }, ['steadfast-challenge']), true);
  assert.equal(hasItemId(null, ['x']), false);
  assert.equal(notesInclude([{ featureId: 'talent.well-dressed' }], 'talent.well-dressed'), true);
  assert.equal(notesInclude(undefined, 'talent.well-dressed'), false);
});

let envoy;
let enemy;
let ally;
let prompts;
let env;

const TALENTS = ['steadfast-challenge', 'calm-appeal', 'peaceful-solution', 'practiced-oratory', 'well-dressed'];

beforeEach(() => {
  clearFeatures();
  envoy = worldActor({ uuid: 'Actor.envoy', name: 'Envoy', talents: TALENTS, system: { skills: { prs: { rank: 2 }, dis: { rank: 3 } }, resources: { foc: { value: 5, max: { value: 8 } } } } });
  enemy = worldActor({ uuid: 'Actor.enemy', name: 'Enemy', type: 'adversary', system: { role: 'rival', resources: { foc: { value: 4, max: { value: 4 } } } } });
  ally = worldActor({ uuid: 'Actor.ally', name: 'Ally', system: { resources: { foc: { value: 2, max: { value: 6 } } } } });
  env = installWorld([envoy, enemy, ally]);
  globalThis.game.combat = [...globalThis.game.combats][0];
  globalThis.game.combat.combatants.forEach((c, i) => (c.id = `c${i}`));
  globalThis.game.combats = [globalThis.game.combat];
  globalThis.canvas = { scene: { tokens: [{ actor: envoy }, { actor: ally }, { actor: enemy }] } };
  prompts = [];
  registry.setContextBinder((ctx) => {
    ctx.prompt = (options) => prompts.push({ ...options, featureId: ctx.feature.id });
  });
  for (const feature of [steadfastChallenge, calmAppeal, peacefulSolution, practicedOratory, wellDressed, collected]) registry.register(feature);
});
afterEach(() => {
  clearFeatures();
  registry.setContextBinder(() => {});
  delete globalThis.canvas;
  uninstallGame();
});

const steadfastHit = (extra = {}) => ({ attacker: envoy, target: enemy, outcome: 'hit', item: { type: 'action', system: { id: 'steadfast-challenge' } }, message: { id: 'm1' }, ...extra });

test('Steadfast Challenge offers its effect on a hit, once per target, and ignores other cards', () => {
  registry.dispatch('attackResolved', [steadfastHit()]);
  registry.dispatch('attackResolved', [steadfastHit()]);
  registry.dispatch('attackResolved', [steadfastHit({ outcome: 'miss', message: { id: 'm2' } })]);
  registry.dispatch('attackResolved', [steadfastHit({ item: { system: { id: 'strike' } }, message: { id: 'm3' } })]);
  const hits = prompts.filter((p) => p.handler === 'talent.steadfast-challenge.land');
  assert.equal(hits.length, 1);
  assert.deepEqual(hits[0].data, { targetUuid: 'Actor.enemy' });
});

test('applying Steadfast Challenge disorients the target, marks it, announces it, and can be undone', async () => {
  const out = await steadfastHandler.apply({ actor: envoy, data: { targetUuid: 'Actor.enemy' } });
  assert.equal(enemy.statuses.has('disoriented'), true);
  assert.equal(hasMarker(enemy, CHALLENGED_BY, envoy), true);
  assert.deepEqual(enemy.flags.markers[CHALLENGED_BY][0].expires, { kind: 'turnEnd', round: 1 });
  assert.equal(env.hooks.some(([name]) => name.endsWith('steadfastLanded')), true);
  await steadfastHandler.undo({ actor: envoy, data: { targetUuid: 'Actor.enemy' }, undoData: out });
  assert.equal(enemy.statuses.has('disoriented'), false);
  assert.equal(hasMarker(enemy, CHALLENGED_BY, envoy), false);
});

test('a challenged enemy tests against the Envoy at a disadvantage until the marker goes', async () => {
  const mods = () => registry.collect('targetRollMods', envoy, { isAttack: true, attacker: enemy, target: envoy });
  assert.equal(mods().length, 0);
  await steadfastHandler.apply({ actor: envoy, data: { targetUuid: 'Actor.enemy' } });
  assert.deepEqual(mods().map((m) => m.modifier.disadvantage), [true]);
  assert.equal(registry.collect('targetRollMods', envoy, { isAttack: false, attacker: enemy, target: envoy }).length, 1);
  assert.equal(registry.collect('targetRollMods', envoy, { isAttack: true, attacker: ally, target: envoy }).length, 0);
});

test('outside a started combat Steadfast Challenge applies nothing and says so', async () => {
  globalThis.game.combats = [];
  const out = await steadfastHandler.apply({ actor: envoy, data: { targetUuid: 'Actor.enemy' } });
  assert.deepEqual(out, {});
  assert.equal(enemy.statuses.has('disoriented'), false);
  assert.equal(env.notes.at(-1)[0], 'info');
});

test('Calm Appeal offers to pacify when Steadfast Challenge lands, and to drain focus when it is resisted', () => {
  registry.dispatch('steadfastLanded', [{ actor: envoy, target: enemy }]);
  registry.dispatch('attackResolved', [steadfastHit({ outcome: 'miss' })]);
  assert.deepEqual(prompts.map((p) => p.handler), ['talent.calm-appeal.pacify', 'talent.calm-appeal.drain']);
  assert.match(prompts[1].summary, /"ranks":3/);
});

test('pacifying costs 1 focus, marks the target until the scene ends, and undo gives both back', async () => {
  await pacifyHandler.apply({ actor: envoy, data: { targetUuid: 'Actor.enemy' } });
  assert.equal(envoy.system.resources.foc.value, 4);
  assert.deepEqual(markedTargets(envoy, PACIFIED), ['Actor.enemy']);
  assert.equal(env.hooks.some(([name]) => name.endsWith('pacified')), true);
  await pacifyHandler.undo({ actor: envoy, data: { targetUuid: 'Actor.enemy' } });
  assert.equal(envoy.system.resources.foc.value, 5);
  assert.deepEqual(markedTargets(envoy, PACIFIED), []);
});

test('pacifying without focus fails and leaves nothing behind', async () => {
  envoy.system.resources.foc.value = 0;
  await assert.rejects(() => pacifyHandler.apply({ actor: envoy, data: { targetUuid: 'Actor.enemy' } }));
  assert.deepEqual(markedTargets(envoy, PACIFIED), []);
});

test('a resisted challenge drains focus equal to Discipline ranks, never below 0', async () => {
  await drainHandler.apply({ actor: envoy, data: { targetUuid: 'Actor.enemy' } });
  assert.equal(enemy.system.resources.foc.value, 1);
  await drainHandler.apply({ actor: envoy, data: { targetUuid: 'Actor.enemy' } });
  assert.equal(enemy.system.resources.foc.value, 0);
});

test('Peaceful Solution posts a notice only once every non-minion enemy is pacified', async () => {
  const boss = worldActor({ uuid: 'Actor.boss', name: 'Boss', type: 'adversary', system: { role: 'boss' } });
  const posted = [];
  globalThis.ChatMessage = { create: async (data) => posted.push(data), getSpeaker: () => ({}) };
  globalThis.game.users = { activeGM: null, [Symbol.iterator]: () => [{ id: 'gm', isGM: true, active: true }][Symbol.iterator]() };
  globalThis.game.combats = [{ started: true, combatants: [
    { actor: envoy, token: { disposition: 1 } },
    { actor: enemy, token: { disposition: -1 } },
    { actor: boss, token: { disposition: -1 } },
  ] }];
  await setPacified(envoy, enemy);
  registry.dispatch('pacified', [{ actor: envoy, target: enemy }]);
  assert.equal(posted.length, 0);
  await setPacified(envoy, boss);
  registry.dispatch('pacified', [{ actor: envoy, target: boss }]);
  assert.equal(posted.length, 1);
  delete globalThis.ChatMessage;
});

async function setPacified(holder, target) {
  const { setMarker } = await import('../scripts/core/markers.js');
  await setMarker(holder, PACIFIED, target, { scope: 'scene' });
}

test('Practiced Oratory charges the extra Steadfast Challenge targets only', () => {
  const steadfastUse = { item: { actor: envoy, system: { id: 'steadfast-challenge' } } };
  globalThis.game.user.targets = new Set([{ actor: enemy }]);
  registry.dispatch('useItem', [steadfastUse.item, {}]);
  assert.equal(prompts.length, 0);
  globalThis.game.user.targets = new Set([{ actor: enemy }, { actor: ally }, { actor: worldActor({ uuid: 'Actor.x' }) }, { actor: worldActor({ uuid: 'Actor.y' }) }]);
  registry.dispatch('useItem', [steadfastUse.item, {}]);
  const charge = prompts.find((p) => p.handler === 'talent.practiced-oratory.charge');
  assert.deepEqual(charge.data, { count: 2 });
});

test('Well Dressed gives advantage on the first social test of the scene while dressed, then spends the use', async () => {
  const roll = (skillId) => registry.collect('rollMods', envoy, { skillId, context: 'Skill' });
  assert.equal(roll('prs').length, 0, 'not dressed up');
  envoy.items.push({ type: 'armor', system: { equipped: true, traits: { presentable: { active: true } } }, effects: [] });
  assert.deepEqual(roll('prs').map((m) => m.modifier.advantage), [true]);
  assert.equal(roll('ath').length, 0);

  const rolled = { options: { 'sargas-cosmere-automations': { applied: true, notes: [{ featureId: 'talent.well-dressed' }] } } };
  registry.dispatch('skillRolled', [rolled, envoy, {}]);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(roll('prs').length, 0, 'the scene use is gone');
  assert.equal(roll('lea').length, 0);
});

test('Well Dressed does not spend its use on a roll it did not change', async () => {
  envoy.items.push({ type: 'armor', system: { equipped: true, traits: { presentable: { active: true } } }, effects: [] });
  registry.dispatch('skillRolled', [{ options: {} }, envoy, {}]);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(registry.collect('rollMods', envoy, { skillId: 'prs' }).length, 1);
});

test('the toggles stand in for clothing: fashionable clothing helps Well Dressed', () => {
  envoy.flags.outfit = { fashionable: true };
  assert.equal(registry.collect('rollMods', envoy, { skillId: 'dec' }).length, 1);
});

test('Collected, shared from the Agent path, still gives Cognitive and Spiritual defense +2', () => {
  envoy.items.push({ type: 'talent', system: { id: 'collected' }, effects: [] });
  const [spec] = registry.effectsFor(envoy).find((e) => e.feature.id === 'talent.collected').specs;
  assert.deepEqual(spec.changes.map((c) => [c.key, c.value]), [['system.defenses.cog.bonus', '2'], ['system.defenses.spi.bonus', '2']]);
});
