import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { droppedToZero, resilientDamage, valiantApplies } from '../scripts/rules/leader.js';
import { clearFeatures } from '../scripts/core/feature-store.js';
import { registry } from '../scripts/core/registry.js';
import { hasMarker } from '../scripts/core/markers.js';
import { MODULE_HOOKS } from '../scripts/constants.js';
import { chargeHandler, combatCoordination, noteHandler, resilientHandler, resilientHero, resoluteStand, valiantDisadvantage, valiantHandler, valiantIntervention } from '../scripts/features/talents/leader/champion.js';
import { decisiveCommand } from '../scripts/features/talents/leader/decisive-command.js';
import { giveStatus, installWorld, worldActor } from './helpers/envoy.js';
import { uninstallGame } from './helpers/talents.js';

test('Resilient Hero leaves the character at the Athletics modifier, only when the damage would take them to 0', () => {
  assert.equal(resilientDamage({ health: 5, calculated: 9, athletics: 3 }), 2);
  assert.equal(resilientDamage({ health: 5, calculated: 5, athletics: 3 }), 2);
  assert.equal(resilientDamage({ health: 5, calculated: 4, athletics: 3 }), null);
  assert.equal(resilientDamage({ health: 0, calculated: 4, athletics: 3 }), null, 'already down');
  assert.equal(resilientDamage({ health: 5, calculated: -2, athletics: 3 }), null, 'healing');
  assert.equal(resilientDamage({ health: 5, calculated: 9, athletics: 0 }), null, 'no modifier to land on');
  assert.equal(droppedToZero({ health: 0, dealt: 5 }), true);
  assert.equal(droppedToZero({ health: 0, dealt: 0 }), false);
  assert.equal(droppedToZero({ health: 2, dealt: 5 }), false);
});

test('Valiant Intervention bites only on a test that targets an ally of the Leader', () => {
  const isAllyOf = (leader, target) => leader === 'L' && target === 'A';
  assert.equal(valiantApplies({ leaders: ['L'], targets: [{ uuid: 'A' }], isAllyOf }), true);
  assert.equal(valiantApplies({ leaders: ['L'], targets: [{ uuid: 'X' }], isAllyOf }), false);
  assert.equal(valiantApplies({ leaders: [], targets: [{ uuid: 'A' }], isAllyOf }), false);
});

const token = (x, disposition = 1) => ({ center: { x, y: 0 }, document: { disposition } });

let leader;
let ally;
let enemy;
let prompts;
let env;
let notes;

function setup(modes = {}) {
  clearFeatures();
  leader = worldActor({ uuid: 'Actor.leader', name: 'Leader', talents: ['decisive-command', 'combat-coordination', 'resilient-hero', 'valiant-intervention', 'resolute-stand'], tokens: [token(0)], system: { skills: { lea: { rank: 2 }, ath: { mod: { value: 3 } } }, resources: { foc: { value: 4, max: { value: 8 } }, hea: { value: 6 } } } });
  ally = worldActor({ uuid: 'Actor.ally', name: 'Ally', tokens: [token(10)] });
  enemy = worldActor({ uuid: 'Actor.enemy', name: 'Enemy', type: 'adversary', tokens: [token(5, -1)] });
  env = installWorld([leader, ally, enemy], { modes });
  globalThis.game.combats = [];
  globalThis.canvas = { scene: { tokens: [{ actor: leader }, { actor: ally }, { actor: enemy }] }, grid: { measurePath: ([a, b]) => ({ distance: Math.abs(a.x - b.x) }) } };
  notes = [];
  globalThis.ChatMessage = { create: async (data) => notes.push(data), getSpeaker: () => ({}) };
  prompts = [];
  registry.setContextBinder((ctx) => {
    ctx.prompt = (options) => prompts.push({ ...options, featureId: ctx.feature.id });
  });
  for (const feature of [decisiveCommand, combatCoordination, resilientHero, valiantIntervention, valiantDisadvantage, resoluteStand]) registry.register(feature);
}

beforeEach(() => setup());
afterEach(() => {
  clearFeatures();
  registry.setContextBinder(() => {});
  delete globalThis.canvas;
  delete globalThis.ChatMessage;
  uninstallGame();
});

const strike = { type: 'action', isStrikeAction: true, system: { id: 'strike' }, parent: { type: 'weapon' } };
const resolved = (outcome, item, id = 'm1') => ({ attacker: leader, target: enemy, outcome, item, message: { id } });

test('Combat Coordination offers the die after a Strike: 1 focus on a hit, none on a miss, once per card, not for a graze', () => {
  registry.dispatch('attackResolved', [resolved('hit', strike)]);
  registry.dispatch('attackResolved', [resolved('miss', strike)]);
  assert.equal(prompts.length, 1);
  assert.deepEqual(prompts[0].data, { targetUuids: [], cost: 1, source: 'combat-coordination' });
  registry.dispatch('attackResolved', [resolved('miss', strike, 'm2')]);
  assert.equal(prompts[1].data.cost, 0);
  registry.dispatch('attackResolved', [resolved('graze', strike, 'm3')]);
  registry.dispatch('attackResolved', [resolved('hit', { type: 'action', system: { id: 'seek-quarry' } }, 'm4')]);
  assert.equal(prompts.length, 2);
});

test('Combat Coordination does not offer a paid die without the focus', () => {
  leader.system.resources.foc.value = 0;
  registry.dispatch('attackResolved', [resolved('hit', strike, 'n1')]);
  assert.equal(prompts.length, 0);
  registry.dispatch('attackResolved', [resolved('miss', strike, 'n2')]);
  assert.equal(prompts.length, 1);
});

/* --- Resilient Hero --- */

test('in Auto the damage is changed before it lands and the scene use is spent', async () => {
  setup({ 'talent.resilient-hero': 'auto' });
  const damage = { calculated: 9 };
  registry.dispatch('preApplyDamage', [leader, damage]);
  assert.equal(damage.calculated, 3, 'health 6 - 3 leaves 3, the Athletics modifier');
  assert.equal(notes.length, 1);
  await new Promise((resolve) => setTimeout(resolve, 0));
  const again = { calculated: 9 };
  registry.dispatch('preApplyDamage', [leader, again]);
  assert.equal(again.calculated, 9, 'once per scene');
});

test('in Auto, damage that leaves health above 0 is untouched', () => {
  setup({ 'talent.resilient-hero': 'auto' });
  const damage = { calculated: 2 };
  registry.dispatch('preApplyDamage', [leader, damage]);
  assert.equal(damage.calculated, 2);
  assert.equal(notes.length, 0);
});

test('in Prompt the damage is left alone and a card offers the rescue once health hit 0', async () => {
  const damage = { calculated: 9 };
  registry.dispatch('preApplyDamage', [leader, damage]);
  assert.equal(damage.calculated, 9);
  leader.system.resources.hea.value = 0;
  registry.dispatch('applyDamage', [leader, { calculated: 9, dealt: 6 }]);
  assert.equal(prompts.length, 1);
  giveStatus(leader, 'unconscious');
  const out = await resilientHandler.apply({ actor: leader, data: {} });
  assert.equal(leader.system.resources.hea.value, 3);
  assert.equal(leader.statuses.has('unconscious'), false);
  assert.deepEqual(out, { before: 0, wasDown: true });
  await assert.rejects(() => resilientHandler.apply({ actor: leader, data: {} }), /Used/);
  await resilientHandler.undo({ actor: leader, undoData: out });
  assert.equal(leader.system.resources.hea.value, 0);
});

test('in Prompt, damage that left health above 0, or came as healing, offers nothing', () => {
  registry.dispatch('applyDamage', [leader, { calculated: 2, dealt: 2 }]);
  leader.system.resources.hea.value = 0;
  registry.dispatch('applyDamage', [leader, { calculated: -2, dealt: 0 }]);
  assert.equal(prompts.length, 0);
});

/* --- Valiant Intervention and Resolute Stand --- */

test('a hit with Valiant Intervention offers the marker once per target; a miss or another action does not', () => {
  const valiant = { type: 'action', system: { id: 'valiant-intervention' } };
  registry.dispatch('attackResolved', [resolved('miss', valiant)]);
  registry.dispatch('attackResolved', [resolved('hit', strike, 'm2')]);
  assert.equal(prompts.filter((p) => p.handler === 'talent.valiant-intervention.land').length, 0);
  registry.dispatch('attackResolved', [resolved('hit', valiant, 'm3')]);
  registry.dispatch('attackResolved', [resolved('hit', valiant, 'm3')]);
  const cards = prompts.filter((p) => p.handler === 'talent.valiant-intervention.land');
  assert.equal(cards.length, 1);
  assert.deepEqual(cards[0].data, { targetUuid: 'Actor.enemy' });
});

test('Apply marks the enemy, which then tests at a disadvantage against the Leader\'s allies only; Undo clears it', async () => {
  await valiantHandler.apply({ actor: leader, data: { targetUuid: 'Actor.enemy' } });
  assert.equal(hasMarker(enemy, 'valiant-by', leader), true);
  const hook = env.hooks.find(([name]) => name === MODULE_HOOKS.valiantLanded);
  assert.equal(hook[1].target, enemy);
  const mods = (actor, targets) => registry.collect('rollMods', actor, { targets }).map((m) => m.modifier);
  assert.deepEqual(mods(enemy, [ally]).map((m) => m.disadvantage), [true]);
  assert.deepEqual(mods(enemy, [leader]), [], 'the Leader themself is not one of their allies');
  assert.deepEqual(mods(enemy, []), []);
  assert.deepEqual(mods(ally, [leader]), [], 'only the marked enemy suffers');
  await valiantHandler.undo({ actor: leader, data: { targetUuid: 'Actor.enemy' } });
  assert.equal(hasMarker(enemy, 'valiant-by', leader), false);
});

test('Resolute Stand charges the extra Valiant Intervention targets up to the Leadership ranks', async () => {
  const extra = worldActor({ uuid: 'Actor.e2', name: 'E2', type: 'adversary' });
  const extra2 = worldActor({ uuid: 'Actor.e3', name: 'E3', type: 'adversary' });
  const extra3 = worldActor({ uuid: 'Actor.e4', name: 'E4', type: 'adversary' });
  globalThis.game.user.targets = new Set([enemy, extra, extra2, extra3].map((actor) => ({ actor })));
  registry.dispatch('useItem', [{ actor: leader, system: { id: 'valiant-intervention' } }, {}]);
  const card = prompts.find((p) => p.handler === 'talent.resolute-stand.charge');
  assert.deepEqual(card.data, { count: 2 }, '4 targets, the first free, the rest capped at 2 Leadership ranks');
  await chargeHandler.apply({ actor: leader, data: card.data });
  assert.equal(leader.system.resources.foc.value, 2);
  await chargeHandler.undo({ actor: leader, data: card.data });
  assert.equal(leader.system.resources.foc.value, 4);
  assert.equal(globalThis.ui.notifications !== undefined, true);
});

test('when Valiant Intervention lands, Resolute Stand offers the note about Reactive Strikes', async () => {
  registry.dispatch('valiantLanded', [{ actor: leader, target: enemy }]);
  const card = prompts.find((p) => p.handler === 'talent.resolute-stand.note');
  assert.deepEqual(card.data, { targetName: 'Enemy' });
  await noteHandler.apply({ actor: leader, data: card.data });
  assert.equal(notes.length, 1);
});
