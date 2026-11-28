import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { END_SCENE_QUERY, endScene, initTiming } from '../scripts/core/timing.js';

const MOD = 'sargas-cosmere-automations';

let handlers;
let fired;
let combat;
let updates;

function combatant(id, type, { turnSpeed = 'slow', isBoss = false } = {}) {
  return { id, actor: { name: id, type }, turnSpeed, isBoss, parent: null, getFlag: (scope, key) => (key === 'turnSpeed' ? turnSpeed : undefined) };
}

function makeCombat(list) {
  const map = new Map(list.map((c) => [c.id, c]));
  const c = {
    id: 'combat1',
    started: true,
    round: 1,
    isOwner: true,
    combatants: Object.assign([...list], { get: (id) => map.get(id) }),
    getFlag: () => undefined,
    update: async (data) => { updates.push(data); },
  };
  for (const member of list) member.parent = c;
  return c;
}

const activate = (c, slot = 'activated') => handlers.updateCombatant(c, { flags: { 'cosmere-rpg': { [slot]: true } } });
const label = (name, p) => `${name}:${p.round}${p.phase ? `:${p.phase}` : ''}${p.actor ? `:${p.actor.name}` : ''}${p.late ? ':late' : ''}`;

beforeEach(() => {
  handlers = {};
  fired = [];
  updates = [];
  globalThis.Hooks = {
    on: (name, fn) => { handlers[name] = fn; },
    callAll: (name, payload) => fired.push(label(name.replace(`${MOD}.`, ''), payload)),
  };
  globalThis.CONFIG = { queries: {} };
  const gm = { isGM: true, id: 'gm1' };
  globalThis.game = { user: gm, users: { activeGM: gm }, combat: null };
  globalThis.ui = { notifications: { warn() {}, info() {} } };
  globalThis.canvas = { scene: { tokens: [{ actor: { name: 'Token A' } }, { actor: { name: 'Token B' } }] } };
  initTiming();
  const pc = combatant('pc1', 'character', { turnSpeed: 'fast' });
  const orc = combatant('orc', 'adversary', { turnSpeed: 'fast' });
  const boss = combatant('boss', 'adversary', { turnSpeed: 'slow', isBoss: true });
  const pc2 = combatant('pc2', 'character', { turnSpeed: 'slow' });
  combat = makeCombat([pc, orc, boss, pc2]);
});

afterEach(() => {
  for (const key of ['Hooks', 'CONFIG', 'game', 'ui', 'canvas']) delete globalThis[key];
});

test('a test combat with PCs, an adversary and a boss fires each hook once per turn, in order', () => {
  const [pc, orc, boss, pc2] = combat.combatants;
  handlers.updateCombat(combat, { round: 1 });
  activate(pc);
  activate(orc);
  activate(boss, 'bossFastActivated');
  activate(pc2);
  activate(boss);
  handlers.updateCombat(combat, { round: 2 });

  assert.deepEqual(fired, [
    'roundStart:1',
    'phaseStart:1:fastPC',
    'turnStart:1:fastPC:pc1',
    'turnEnd:1:fastPC:pc1',
    'phaseStart:1:fastNPC',
    'turnStart:1:fastNPC:orc',
    'turnEnd:1:fastNPC:orc',
    'turnStart:1:fastNPC:boss',
    'turnEnd:1:fastNPC:boss',
    'phaseStart:1:slowPC',
    'turnStart:1:slowPC:pc2',
    'turnEnd:1:slowPC:pc2',
    'phaseStart:1:slowNPC',
    'turnStart:1:slowNPC:boss',
    'turnEnd:1:slowNPC:boss',
    'roundStart:2',
  ]);
});

test('phaseStart lists the actors of that phase; a boss belongs to its fast and slow phases', () => {
  const payloads = [];
  globalThis.Hooks.callAll = (name, payload) => { if (name.endsWith('phaseStart')) payloads.push(payload); };
  handlers.updateCombat(combat, { round: 1 });
  activate(combat.combatants[0]);
  activate(combat.combatants[3]);
  const names = Object.fromEntries(payloads.map((p) => [p.phase, p.actors.map((a) => a.name).sort()]));
  assert.deepEqual(names.fastPC, ['pc1']);
  assert.deepEqual(names.fastNPC, ['boss', 'orc']);
  assert.deepEqual(names.slowPC, ['pc2']);
});

test('only the active GM fires hooks', () => {
  globalThis.game.users.activeGM = { id: 'other-gm' };
  handlers.updateCombat(combat, { round: 1 });
  activate(combat.combatants[0]);
  assert.deepEqual(fired, []);
});

test('flag changes that do not start a turn are ignored', () => {
  handlers.updateCombat(combat, { round: 1 });
  fired.length = 0;
  handlers.updateCombatant(combat.combatants[0], { flags: { 'cosmere-rpg': { activated: false, bossFastActivated: false } } });
  handlers.updateCombatant(combat.combatants[0], { name: 'renamed' });
  handlers.updateCombat(combat, { flags: { [MOD]: { timing: {} } } });
  assert.deepEqual(fired, []);
});

test('activations before the combat has started are ignored', () => {
  combat.started = false;
  activate(combat.combatants[0]);
  assert.deepEqual(fired, []);
});

test('deleting the combat ends the open turn, then the scene', () => {
  handlers.updateCombat(combat, { round: 1 });
  activate(combat.combatants[0]);
  fired.length = 0;
  handlers.deleteCombat(combat);
  assert.deepEqual(fired, ['turnEnd:1:fastPC:pc1', 'sceneEnd:1']);
});

test('resetting the combat to round 0 closes the open turn without a scene end', () => {
  handlers.updateCombat(combat, { round: 1 });
  activate(combat.combatants[0]);
  fired.length = 0;
  handlers.updateCombat(combat, { round: 0 });
  assert.deepEqual(fired, ['turnEnd:1:fastPC:pc1']);
});

test('state is mirrored to a combat flag after a turn starts', () => {
  handlers.updateCombat(combat, { round: 1 });
  activate(combat.combatants[0]);
  const last = updates.at(-1);
  const state = last[`flags.${MOD}.timing`];
  assert.equal(state.round, 1);
  assert.equal(state.open.combatantId, 'pc1');
});

test('End scene with a combat running fires sceneEnd and keeps the combat', async () => {
  globalThis.game.combat = combat;
  handlers.updateCombat(combat, { round: 1 });
  activate(combat.combatants[0]);
  fired.length = 0;
  await endScene();
  assert.deepEqual(fired, ['turnEnd:1:fastPC:pc1', 'sceneEnd:1']);
});

test('End scene without a combat still fires sceneEnd with the scene token actors', async () => {
  const payloads = [];
  globalThis.Hooks.callAll = (name, payload) => payloads.push([name, payload]);
  await endScene();
  assert.equal(payloads.length, 1);
  assert.equal(payloads[0][0], `${MOD}.sceneEnd`);
  assert.equal(payloads[0][1].reason, 'manual');
  assert.deepEqual(payloads[0][1].actors.map((a) => a.name), ['Token A', 'Token B']);
});

test('a GM who is not the active GM asks the active GM through a query', async () => {
  const asked = [];
  const active = { id: 'gm-active', query: async (name) => { asked.push(name); } };
  globalThis.game.users.activeGM = active;
  await endScene();
  assert.deepEqual(asked, [END_SCENE_QUERY]);
  assert.deepEqual(fired, []);
});

test('players cannot end the scene', async () => {
  globalThis.game.user = { isGM: false, id: 'p1' };
  await endScene();
  assert.deepEqual(fired, []);
});
