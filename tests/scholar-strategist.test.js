import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { MODULE_ID } from '../scripts/constants.js';
import { GUIDED_ADVANTAGE } from '../scripts/rules/envoy.js';
import { KEEN_BY, isTurningPoint, tookSlowTurn } from '../scripts/rules/scholar.js';
import { defenseTypeFor } from '../scripts/rules/attack-outcome.js';
import { clearFeatures } from '../scripts/core/feature-store.js';
import { registry } from '../scripts/core/registry.js';
import { hasMarker } from '../scripts/core/markers.js';
import { contingency, keenHandler, keenInsight, keenInsightDisadvantage, knowYourMoment, strategize, strategizeHandler, turningNoteHandler, turningPayHandler, turningPoint } from '../scripts/features/talents/scholar/strategist.js';
import { guidedAdvantage } from '../scripts/features/talents/envoy/mentor.js';
import { installWorld, worldActor } from './helpers/envoy.js';
import { uninstallGame } from './helpers/talents.js';

test('a slow turn counts once it started', () => {
  assert.equal(tookSlowTurn({ turnSpeed: 'slow', position: 'during' }), true);
  assert.equal(tookSlowTurn({ turnSpeed: 'slow', position: 'after' }), true);
  assert.equal(tookSlowTurn({ turnSpeed: 'slow', position: 'before' }), false);
  assert.equal(tookSlowTurn({ turnSpeed: 'fast', position: 'after' }), false);
  assert.equal(isTurningPoint({ system: { id: 'turning-point' } }), true);
  assert.equal(isTurningPoint({ system: { id: 'tactical-ploy' } }), false);
  assert.equal(defenseTypeFor(undefined, 'turning-point'), 'cog');
});

const token = (x, disposition) => ({ center: { x, y: 0 }, document: { disposition } });

let scholar;
let ally;
let enemy;
let prompts;
let combatant;
let notes;

beforeEach(() => {
  clearFeatures();
  scholar = worldActor({ uuid: 'Actor.scholar', name: 'Scholar', talents: ['contingency', 'keen-insight', 'know-your-moment', 'strategize', 'turning-point'], tokens: [token(0, 1)], system: { resources: { foc: { value: 5, max: { value: 8 } } } } });
  scholar.systemFlags = { 'talent.erudition.skills.selected': ['ded'] };
  const flags = scholar.getFlag;
  scholar.getFlag = (scope, key) => (scope === 'cosmere-rpg' ? scholar.systemFlags[key] : flags(scope, key));
  ally = worldActor({ uuid: 'Actor.ally', name: 'Ally', tokens: [token(10, 1)] });
  enemy = worldActor({ uuid: 'Actor.enemy', name: 'Enemy', type: 'adversary', tokens: [token(5, -1)] });
  installWorld([scholar, ally, enemy]);
  combatant = { id: 'c0', actor: scholar, turnSpeed: 'slow', activated: true };
  globalThis.game.combats = [{ started: true, round: 1, combatants: [combatant, { id: 'c1', actor: ally }, { id: 'c2', actor: enemy }] }];
  globalThis.canvas = {
    scene: { tokens: [{ actor: scholar }, { actor: ally }, { actor: enemy }] },
    grid: { measurePath: ([a, b]) => ({ distance: Math.abs(a.x - b.x) }) },
  };
  notes = [];
  globalThis.ChatMessage = { create: async (data) => notes.push(data), getSpeaker: () => ({}) };
  prompts = [];
  registry.setContextBinder((ctx) => {
    ctx.prompt = (options) => prompts.push({ ...options, featureId: ctx.feature.id });
  });
  for (const feature of [contingency, keenInsight, keenInsightDisadvantage, knowYourMoment, strategize, turningPoint, guidedAdvantage]) registry.register(feature);
});
afterEach(() => {
  clearFeatures();
  registry.setContextBinder(() => {});
  delete globalThis.canvas;
  delete globalThis.ChatMessage;
  uninstallGame();
});

const gainAdvantage = { type: 'action', system: { id: 'gain_advantage' } };
const resolved = (outcome, item = gainAdvantage, id = 'm1') => ({ attacker: scholar, target: enemy, outcome, item, message: { id, getFlag: () => 'action', d20Rolls: [{ total: 15, data: { skill: { id: 'ded', attribute: 'int' } } }], rolls: [] } });

/* --- Contingency --- */

const plotCtx = (extra = {}) => ({ message: {}, rollIndex: 0, face: 1, state: null, roller: ally, handle: {}, ...extra });
const buttons = (ctx) => registry.collect('plotDieActions', scholar, ctx).map((c) => c.modifier);

test('Contingency offers a button on a nearby ally\'s complication, and not for blank faces, far allies, the Scholar or low focus', () => {
  assert.equal(buttons(plotCtx()).length, 1);
  assert.equal(buttons(plotCtx({ face: 2 })).length, 1);
  assert.equal(buttons(plotCtx({ face: 4 })).length, 0);
  assert.equal(buttons(plotCtx({ face: 6 })).length, 0);
  assert.equal(buttons(plotCtx({ roller: scholar })).length, 0);
  ally.getActiveTokens = () => [token(40, 1)];
  assert.equal(buttons(plotCtx()).length, 0, 'beyond 20 feet');
  ally.getActiveTokens = () => [token(10, 1)];
  scholar.system.resources.foc.value = 1;
  assert.equal(buttons(plotCtx()).length, 0);
});

test('Contingency pays 2 focus and sets a blank face; the focus comes back when the card cannot change', async () => {
  const [button] = buttons(plotCtx());
  assert.ok(button.confirm, 'Prompt mode asks first');
  const set = [];
  await button.run({ set: async (face, options) => set.push([face, options]) });
  assert.deepEqual(set, [[4, { by: scholar.uuid }]]);
  assert.equal(scholar.system.resources.foc.value, 3);
  await assert.rejects(button.run({ set: async () => { throw new Error('no'); } }), /no/);
  assert.equal(scholar.system.resources.foc.value, 3, 'paid 2, refunded 2');
});

/* --- Keen Insight --- */

test('Keen Insight offers the marker after a hit with Gain Advantage, once per card', async () => {
  registry.dispatch('testResolved', [resolved('hit')]);
  registry.dispatch('testResolved', [resolved('hit')]);
  registry.dispatch('testResolved', [resolved('miss', gainAdvantage, 'm2')]);
  registry.dispatch('testResolved', [resolved('hit', { type: 'action', system: { id: 'aid' } }, 'm3')]);
  assert.equal(prompts.filter((p) => p.featureId === 'talent.keen-insight').length, 1);
  await keenHandler.apply({ actor: scholar, data: { targetUuid: 'Actor.enemy' } });
  assert.equal(hasMarker(enemy, KEEN_BY, scholar), true);
});

test('the marked enemy tests at a disadvantage, and its next roll spends the marker', async () => {
  await keenHandler.apply({ actor: scholar, data: { targetUuid: 'Actor.enemy' } });
  const mods = () => registry.collect('rollMods', enemy, { targets: [] }).map((m) => m.modifier.disadvantage);
  assert.deepEqual(mods(), [true]);
  assert.deepEqual(registry.collect('rollMods', ally, {}), []);
  const roll = { options: { [MODULE_ID]: { notes: [{ featureId: 'scholar.keen-insight-disadvantage' }] } } };
  registry.dispatch('skillRolled', [roll, enemy, {}]);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(mods(), []);
  await keenHandler.apply({ actor: scholar, data: { targetUuid: 'Actor.enemy' } });
  await keenHandler.undo({ actor: scholar, data: { targetUuid: 'Actor.enemy' } });
  assert.deepEqual(mods(), []);
});

/* --- Know Your Moment --- */

test('Know Your Moment puts +2 on every defense from the round start until the Scholar\'s next turn starts', async () => {
  registry.dispatch('roundStart', [{ round: 2, actors: [scholar, ally] }]);
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(scholar.effects.length, 1);
  assert.equal(ally.effects.length, 0, 'only the owner of the talent');
  const [effect] = scholar.effects;
  assert.deepEqual(effect.changes.map((c) => c.key).sort(), ['system.defenses.cog.bonus', 'system.defenses.phy.bonus', 'system.defenses.spi.bonus']);
  assert.ok(effect.changes.every((c) => c.value === '2'));
  assert.deepEqual(effect.flags[MODULE_ID].effect.expires, { kind: 'turnStart', round: 2 });
  registry.dispatch('sceneEnd', [{ actors: [scholar] }]);
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(scholar.effects.length, 0);
});

test('Know Your Moment steps aside when the Handbook item carries an enabled defense effect, not a disabled one', async () => {
  scholar.items[2].effects = [{ disabled: true, transfer: true, changes: [{ key: 'system.defenses.phy.bonus' }] }];
  registry.dispatch('roundStart', [{ round: 1, actors: [scholar] }]);
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(scholar.effects.length, 1);
  scholar.effects.length = 0;
  scholar.items[2].effects = [{ disabled: false, transfer: true, changes: [{ key: 'system.defenses.phy.bonus' }] }];
  registry.dispatch('roundStart', [{ round: 2, actors: [scholar] }]);
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(scholar.effects.length, 0);
});

/* --- Strategize --- */

test('Strategize offers the hand-over after a Gain Advantage hit with an Erudition skill only', () => {
  registry.dispatch('testResolved', [resolved('hit', gainAdvantage, 's1')]);
  assert.equal(prompts.filter((p) => p.featureId === 'talent.strategize').length, 1);
  const other = resolved('hit', gainAdvantage, 'm5');
  other.message.d20Rolls[0].data.skill.id = 'ath';
  registry.dispatch('testResolved', [other]);
  registry.dispatch('testResolved', [resolved('miss', gainAdvantage, 'm6')]);
  assert.equal(prompts.filter((p) => p.featureId === 'talent.strategize').length, 1);
});

test('Strategize marks the chosen ally, and 2 focus more posts the reaction note; undo reverses both', async () => {
  const answers = ['Actor.ally', true];
  globalThis.foundry.applications = { api: { DialogV2: { prompt: async () => answers[0], confirm: async () => answers[1] } } };
  const out = await strategizeHandler.apply({ actor: scholar, data: { targetUuid: 'Actor.enemy' } });
  assert.deepEqual(out, { allyUuid: 'Actor.ally', paid: true });
  assert.equal(hasMarker(ally, GUIDED_ADVANTAGE, enemy), true);
  assert.equal(scholar.system.resources.foc.value, 3);
  assert.equal(notes.length, 1);
  await strategizeHandler.undo({ actor: scholar, data: { targetUuid: 'Actor.enemy' }, undoData: out });
  assert.equal(hasMarker(ally, GUIDED_ADVANTAGE, enemy), false);
  assert.equal(scholar.system.resources.foc.value, 5);
});

test('Strategize without the extra payment keeps the focus, and no ally chosen fails', async () => {
  globalThis.foundry.applications = { api: { DialogV2: { prompt: async () => 'Actor.ally', confirm: async () => false } } };
  const out = await strategizeHandler.apply({ actor: scholar, data: { targetUuid: 'Actor.enemy' } });
  assert.equal(out.paid, false);
  assert.equal(scholar.system.resources.foc.value, 5);
  globalThis.foundry.applications = { api: { DialogV2: { prompt: async () => null } } };
  await assert.rejects(() => strategizeHandler.apply({ actor: scholar, data: { targetUuid: 'Actor.enemy' } }), /Cancelled/);
});

/* --- Turning Point --- */

test('Turning Point gives advantage on its own test after a slow turn only', () => {
  const mods = (item) => registry.collect('rollMods', scholar, { item, targets: [] }).filter((m) => m.feature.id === 'talent.turning-point').map((m) => m.modifier.advantage);
  const item = { system: { id: 'turning-point' } };
  assert.deepEqual(mods(item), [true]);
  assert.deepEqual(mods({ system: { id: 'other' } }), []);
  combatant.turnSpeed = 'fast';
  assert.deepEqual(mods(item), []);
  combatant.turnSpeed = 'slow';
  combatant.activated = false;
  assert.deepEqual(mods(item), [], 'the slow turn has not started yet');
  globalThis.game.combats = [];
  assert.deepEqual(mods(item), [], 'no combat');
});

test('using Turning Point offers the payment once per scene; the payment spends focus and the use, undo gives both back', async () => {
  const use = { actor: scholar, system: { id: 'turning-point' }, id: 'x' };
  registry.dispatch('useItem', [{ ...use, actor: scholar }, {}]);
  assert.equal(prompts.length, 1);
  assert.equal(prompts[0].handler, 'talent.turning-point.pay');
  await turningPayHandler.apply({ actor: scholar });
  assert.equal(scholar.system.resources.foc.value, 3);
  await assert.rejects(() => turningPayHandler.apply({ actor: scholar }), /Used/);
  registry.dispatch('useItem', [{ ...use, actor: scholar }, {}]);
  assert.equal(prompts.length, 1, 'no second offer this scene');
  await turningPayHandler.undo({ actor: scholar });
  assert.equal(scholar.system.resources.foc.value, 5);
  scholar.system.resources.foc.value = 1;
  await assert.rejects(() => turningPayHandler.apply({ actor: scholar }), /NoFocus/);
  scholar.system.resources.foc.value = 5;
  await turningPayHandler.apply({ actor: scholar });
});

test('a hit with Turning Point offers the chat note once per target; a miss does not', async () => {
  const turning = { type: 'action', system: { id: 'turning-point' } };
  registry.dispatch('attackResolved', [resolved('miss', turning)]);
  registry.dispatch('attackResolved', [resolved('hit', turning)]);
  registry.dispatch('attackResolved', [resolved('hit', turning)]);
  assert.equal(prompts.length, 1);
  await turningNoteHandler.apply({ actor: scholar });
  assert.equal(notes.length, 1);
});
