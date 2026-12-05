import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { allyGetsBond, feralHealth, hunterKeepsBond } from '../scripts/rules/hunter.js';
import { clearFeatures } from '../scripts/core/feature-store.js';
import { registry } from '../scripts/core/registry.js';
import { setCompanion } from '../scripts/core/companion.js';
import { getQuarry, setQuarry } from '../scripts/core/quarry.js';
import { markedTargets } from '../scripts/core/markers.js';
import { surefooted } from '../scripts/features/talents/agent/thief.js';
import { seekQuarry, setQuarryHandler } from '../scripts/features/talents/hunter/seek-quarry.js';
import { animalBond, bondAlly, companionTrack, feralConnection, huntersEdge, packHunt, packHunting, protectiveBond, protectiveHandler } from '../scripts/features/talents/hunter/tracker.js';
import { installWorld, worldActor } from './helpers/envoy.js';
import { uninstallGame } from './helpers/talents.js';

test('the Hunter keeps the bond while the companion is close, unless it stands with the guarded ally', () => {
  assert.equal(hunterKeepsBond({ companionNear: true, assigned: false, guardNear: false }), true);
  assert.equal(hunterKeepsBond({ companionNear: false, assigned: false, guardNear: false }), false);
  assert.equal(hunterKeepsBond({ companionNear: true, assigned: true, guardNear: true }), false);
  assert.equal(hunterKeepsBond({ companionNear: true, assigned: true, guardNear: false }), true);
});

test('the ally has the bond only while the companion stands with them', () => {
  assert.equal(allyGetsBond({ assigned: true, guardNear: true }), true);
  assert.equal(allyGetsBond({ assigned: true, guardNear: false }), false);
  assert.equal(allyGetsBond({ assigned: false, guardNear: true }), false);
});

test('Feral Connection adds 5 health per tier', () => {
  assert.equal(feralHealth(2), 10);
  assert.equal(feralHealth(5), 25);
  assert.equal(feralHealth(0), 0);
  assert.equal(feralHealth(undefined), 0);
});

let hunter;
let wolf;
let ally;
let enemy;
let prompts;
let env;

/** A token stand-in on a grid measuring straight lines in feet. */
const token = (x, y, disposition = 1) => ({ center: { x, y }, document: { disposition } });
const move = (actor, x, y, disposition = 1) => (actor.getActiveTokens = () => [token(x, y, disposition)]);

beforeEach(async () => {
  clearFeatures();
  hunter = worldActor({ uuid: 'Actor.hunter', name: 'Hunter', talents: ['seek-quarry', 'animal-bond', 'protective-bond', 'feral-connection', 'hunters-edge', 'pack-hunting', 'surefooted'], system: { tier: 2, skills: { sur: { rank: 3 } }, resources: { foc: { value: 4, max: { value: 8 } }, hea: { value: 10 } } } });
  wolf = worldActor({ uuid: 'Actor.wolf', name: 'Wolf', type: 'adversary' });
  ally = worldActor({ uuid: 'Actor.ally', name: 'Ally' });
  enemy = worldActor({ uuid: 'Actor.enemy', name: 'Enemy', type: 'adversary' });
  env = installWorld([hunter, wolf, ally, enemy]);
  globalThis.game.actors = [hunter, wolf, ally, enemy];
  globalThis.game.scenes = [];
  globalThis.canvas = { grid: { measurePath: ([a, b]) => ({ distance: Math.hypot(a.x - b.x, a.y - b.y) }) }, scene: { tokens: [{ actor: hunter }, { actor: wolf }, { actor: ally }, { actor: enemy }] } };
  move(hunter, 0, 0);
  move(wolf, 5, 0);
  move(ally, 20, 0);
  move(enemy, 0, 40, -1);
  prompts = [];
  registry.setContextBinder((ctx) => {
    ctx.prompt = (options) => prompts.push({ ...options, featureId: ctx.feature.id });
  });
  for (const feature of [seekQuarry, animalBond, companionTrack, protectiveBond, bondAlly, feralConnection, huntersEdge, packHunting, surefooted]) registry.register(feature);
  await setCompanion(hunter, wolf);
});
afterEach(() => {
  clearFeatures();
  registry.setContextBinder(() => {});
  delete globalThis.canvas;
  uninstallGame();
});

const effectsOf = (actor, featureId) => registry.effectsFor(actor).find((e) => e.feature.id === featureId).specs;
const defensesOf = (specs) => specs.flatMap((s) => s.changes.map((c) => [c.key, c.value]));

/* --- Animal Bond --- */

test('Animal Bond raises every defense by 1 while the companion is within 10 feet', () => {
  assert.deepEqual(defensesOf(effectsOf(hunter, 'talent.animal-bond')), [['system.defenses.phy.bonus', '1'], ['system.defenses.cog.bonus', '1'], ['system.defenses.spi.bonus', '1']]);
  move(wolf, 10, 0);
  assert.equal(effectsOf(hunter, 'talent.animal-bond').length, 1);
  move(wolf, 11, 0);
  assert.deepEqual(effectsOf(hunter, 'talent.animal-bond'), []);
  wolf.getActiveTokens = () => [];
  assert.deepEqual(effectsOf(hunter, 'talent.animal-bond'), [], 'a companion with no token is not near');
});

test('Animal Bond does nothing without a linked companion or without the item\'s own bonus covered', async () => {
  await setCompanion(hunter, null);
  hunter.flags.companion = null;
  assert.deepEqual(effectsOf(hunter, 'talent.animal-bond'), []);
  hunter.flags.companion = 'Actor.wolf';
  hunter.items.find((i) => i.system.id === 'animal-bond').effects = [{ transfer: true, changes: [{ key: 'system.defenses.phy.bonus', mode: 2, value: '1' }] }];
  assert.deepEqual(effectsOf(hunter, 'talent.animal-bond')[0].changes.map((c) => c.key), ['system.defenses.cog.bonus', 'system.defenses.spi.bonus']);
});

test('the companion\'s Track makes its pick the quarry, for a Hunter with Animal Bond only', async () => {
  globalThis.game.user.targets = new Set([{ actor: enemy }]);
  registry.dispatch('useItem', [{ actor: wolf, system: { id: 'track' } }, {}]);
  assert.equal(prompts.length, 1);
  assert.equal(prompts[0].actor, hunter, 'the prompt goes to the Hunter');
  assert.equal(prompts[0].handler, 'talent.seek-quarry.set');
  assert.deepEqual(prompts[0].data, { targetUuid: 'Actor.enemy' });
  await setQuarryHandler.apply({ actor: hunter, data: prompts[0].data });
  assert.equal(getQuarry(hunter), enemy);
  registry.dispatch('useItem', [{ actor: ally, system: { id: 'track' } }, {}]);
  assert.equal(prompts.length, 1, 'a stranger\'s Track changes nothing');
  registry.dispatch('useItem', [{ actor: wolf, system: { id: 'bite' } }, {}]);
  assert.equal(prompts.length, 1);
  globalThis.game.user.targets = new Set();
  registry.dispatch('useItem', [{ actor: wolf, system: { id: 'track' } }, {}]);
  assert.equal(prompts.length, 1);
  assert.equal(env.notes.at(-1)[0], 'info');
});

/* --- Protective Bond --- */

test('using Protective Bond offers the assignment', () => {
  registry.dispatch('useItem', [{ actor: hunter, system: { id: 'protective-bond' } }, {}]);
  assert.equal(prompts.length, 1);
  assert.equal(prompts[0].handler, 'talent.protective-bond.assign');
});

test('assigning an ally moves the bond to them once the companion stands with them', async () => {
  globalThis.foundry = { applications: { api: { DialogV2: { prompt: async () => 'Actor.ally' } } } };
  const out = await protectiveHandler.apply({ actor: hunter });
  assert.deepEqual(out, { allyUuid: 'Actor.ally', previousUuid: null });
  assert.deepEqual(markedTargets(hunter, 'protective-bond'), ['Actor.ally']);
  assert.equal(hunter.flags.markers['protective-bond'][0].scope, 'scene');
  // The companion is still beside the Hunter: nothing moves yet.
  assert.equal(effectsOf(hunter, 'talent.animal-bond').length, 1);
  assert.deepEqual(effectsOf(ally, 'hunter.bond-ally'), []);
  // The companion goes to the ally.
  move(wolf, 22, 0);
  assert.deepEqual(effectsOf(hunter, 'talent.animal-bond'), []);
  assert.deepEqual(defensesOf(effectsOf(ally, 'hunter.bond-ally')).length, 3);
  assert.deepEqual(effectsOf(enemy, 'hunter.bond-ally'), []);
  // Undo ends the assignment.
  await protectiveHandler.undo({ actor: hunter, undoData: out });
  assert.deepEqual(markedTargets(hunter, 'protective-bond'), []);
  assert.deepEqual(effectsOf(ally, 'hunter.bond-ally'), []);
});

test('an assignment can be ended from the same dialog, and only allies within 30 feet are offered', async () => {
  let offered;
  globalThis.foundry = { applications: { api: { DialogV2: { prompt: async ({ content }) => { offered = content; return 'Actor.ally'; } } } } };
  move(enemy, 0, 10, 1);
  await protectiveHandler.apply({ actor: hunter });
  assert.match(offered, /Actor.ally/);
  assert.match(offered, /Actor.enemy/, 'a friendly token is an ally');
  assert.doesNotMatch(offered, /Actor.wolf/, 'the companion is not offered as the one to guard');
  move(enemy, 0, 100, 1);
  globalThis.foundry = { applications: { api: { DialogV2: { prompt: async ({ content }) => { offered = content; return ''; } } } } };
  const out = await protectiveHandler.apply({ actor: hunter });
  assert.doesNotMatch(offered, /Actor.enemy/);
  assert.match(offered, /SARGAS_CA.Talents.ProtectiveBond.End/);
  assert.equal(out.allyUuid, null);
  assert.deepEqual(markedTargets(hunter, 'protective-bond'), []);
});

test('Protective Bond needs a linked companion', async () => {
  hunter.flags.companion = null;
  await assert.rejects(() => protectiveHandler.apply({ actor: hunter }));
});

/* --- Feral Connection --- */

test('Feral Connection scales the companion by the Hunter\'s tier and gives its tests the Survival ranks', () => {
  const specs = effectsOf(wolf, 'talent.feral-connection');
  assert.deepEqual(defensesOf(specs), [
    ['system.resources.hea.max.bonus', '10'],
    ['system.defenses.phy.bonus', '2'],
    ['system.defenses.cog.bonus', '2'],
    ['system.defenses.spi.bonus', '2'],
  ]);
  hunter.system.tier = 3;
  assert.equal(effectsOf(wolf, 'talent.feral-connection')[0].changes[0].value, '15');
  assert.deepEqual(registry.collect('rollMods', wolf, { skillId: 'ath' }).map((m) => m.modifier.bonus).filter(Boolean), [3]);
  assert.deepEqual(effectsOf(ally, 'talent.feral-connection'), [], 'only the linked companion');
  assert.deepEqual(registry.collect('rollMods', ally, {}).filter((m) => m.modifier.bonus), []);
});

/* --- Hunter's Edge --- */

test('Hunter\'s Edge gives the companion advantage against the Hunter\'s quarry', async () => {
  await setQuarry(hunter, enemy);
  const edge = (targets) => registry.collect('rollMods', wolf, { targets }).map((m) => m.modifier).filter((m) => m.advantage);
  assert.equal(edge([enemy]).length, 1);
  assert.equal(edge([ally]).length, 0);
  assert.equal(edge([]).length, 0);
  assert.equal(registry.collect('rollMods', ally, { targets: [enemy] }).filter((m) => m.modifier.advantage).length, 0, 'not for someone else\'s companion');
});

/* --- Pack Hunting --- */

function attackCard() {
  const flags = {};
  return {
    id: 'm1',
    uuid: 'ChatMessage.m1',
    documentName: 'ChatMessage',
    rolls: [],
    d20Rolls: [{ terms: [], resetFormula() {}, _evaluateTotal: () => 17, total: 17 }],
    damageRolls: [{ terms: [], resetFormula() {}, _evaluateTotal: () => 9, total: 9 }],
    canUserModify: () => true,
    getFlag: (scope, key) => (scope === 'cosmere-rpg' && key === 'message.targets' ? [{ uuid: 'Actor.enemy' }] : key.split('.').reduce((o, k) => o?.[k], flags)),
    async update(data) {
      for (const [path, value] of Object.entries(data)) if (path.startsWith('flags.sargas-cosmere-automations.')) {
        const parts = path.replace('flags.sargas-cosmere-automations.', '').split('.');
        const last = parts.pop();
        parts.reduce((o, k) => (o[k] ??= {}), flags)[last] = value;
      }
    },
  };
}

const helperCtx = (message, extra = {}) => {
  const buttons = [];
  return { buttons, ctx: { actor: hunter, roller: ally, message, isAttack: true, outcome: 'unknown', addButton: (spec) => buttons.push(spec), ...extra } };
};

test('Pack Hunting puts an attack and a damage button on an ally\'s attack against the quarry', async () => {
  await setQuarry(hunter, enemy);
  const { buttons, ctx } = helperCtx(attackCard());
  registry.dispatch('allyTest', [ctx]);
  assert.deepEqual(buttons.map((b) => b.id), ['pack-hunting-attack', 'pack-hunting-damage']);
});

test('Pack Hunting offers only the attack button for a test that is not an attack, and nothing for another target or without focus', async () => {
  await setQuarry(hunter, enemy);
  let { buttons, ctx } = helperCtx(attackCard(), { isAttack: false });
  registry.dispatch('allyTest', [ctx]);
  assert.deepEqual(buttons.map((b) => b.id), ['pack-hunting-attack']);
  await setQuarry(hunter, wolf);
  ({ buttons, ctx } = helperCtx(attackCard()));
  registry.dispatch('allyTest', [ctx]);
  assert.equal(buttons.length, 0, 'the card is not against the quarry');
  await setQuarry(hunter, enemy);
  hunter.system.resources.foc.value = 0;
  ({ buttons, ctx } = helperCtx(attackCard()));
  registry.dispatch('allyTest', [ctx]);
  assert.equal(buttons.length, 0);
});

test('Pack Hunting costs 1 focus, adds the Survival ranks to the chosen roll, and only once per card', async () => {
  const message = attackCard();
  const actors = { 'Actor.hunter': hunter };
  globalThis.fromUuid = async (uuid) => (uuid === 'ChatMessage.m1' ? message : (actors[uuid] ?? null));
  globalThis.foundry = { dice: { terms: { OperatorTerm: class {}, NumericTerm: class {} } } };
  assert.deepEqual(await packHunt({ actor: hunter, message, roll: 'd20' }), { amount: 3 });
  assert.equal(hunter.system.resources.foc.value, 3);
  assert.equal(message.d20Rolls[0].terms.length, 2);
  assert.equal(message.damageRolls[0].terms.length, 0);
  await assert.rejects(() => packHunt({ actor: hunter, message, roll: 'damage' }), /Used/);
  assert.equal(hunter.system.resources.foc.value, 3, 'no second charge');
});

test('Pack Hunting hands the focus back when the card cannot take the bonus', async () => {
  const message = attackCard();
  message.d20Rolls = [];
  message.rolls = [];
  globalThis.fromUuid = async (uuid) => (uuid === 'ChatMessage.m1' ? message : hunter);
  await assert.rejects(() => packHunt({ actor: hunter, message, roll: 'd20' }));
  assert.equal(hunter.system.resources.foc.value, 4);
});

/* --- Shared --- */

test('Surefooted still matches a Hunter: movement +10', () => {
  const specs = effectsOf(hunter, 'talent.surefooted');
  assert.deepEqual(specs[0].changes.map((c) => [c.key, c.value]), [['system.movement.walk.rate.bonus', '10']]);
});
