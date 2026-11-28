import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  adjustStacks,
  adjustStatusStacks,
  applyEffect,
  findEffects,
  getStatusStacks,
  initEffects,
  removeEffects,
  removeFeatureEffects,
  setStacks,
  sweepExpired,
} from '../scripts/core/effects.js';
import { add } from '../scripts/rules/effect-changes.js';

const MOD = 'sargas-cosmere-automations';

function setByPath(target, path, value) {
  const keys = path.split('.');
  const last = keys.pop();
  let node = target;
  for (const key of keys) node = node[key] ??= {};
  node[last] = value;
}

let docs;
let hookHandlers;

function fakeActor(uuid = 'Actor.a1') {
  const effects = [];
  let counter = 0;
  const actor = {
    uuid,
    documentName: 'Actor',
    effects: Object.assign(effects, { get: (id) => effects.find((e) => e.id === id) }),
    canUserModify: () => true,
    async createEmbeddedDocuments(_type, [data]) {
      return [makeEffect(`e${++counter}`, data)];
    },
    async toggleStatusEffect(statusId, { active } = {}) {
      const existing = effects.find((e) => e.statuses.has(statusId));
      const on = active ?? !existing;
      if (on && !existing) makeEffect(`cond${statusId}`, { name: statusId, statuses: [statusId], changes: [], flags: {}, system: { isStackable: statusId === 'exhausted' } });
      if (!on && existing) await existing.delete();
    },
    get statuses() {
      return new Set(effects.flatMap((e) => [...e.statuses]));
    },
  };
  function makeEffect(id, data) {
    const effect = {
      id,
      uuid: `${uuid}.ActiveEffect.${id}`,
      documentName: 'ActiveEffect',
      name: data.name,
      img: data.img,
      origin: data.origin,
      disabled: data.disabled ?? false,
      changes: data.changes ?? [],
      statuses: new Set(data.statuses ?? []),
      flags: structuredClone(data.flags ?? {}),
      system: structuredClone(data.system ?? {}),
      canUserModify: () => true,
      async update(flat) {
        for (const [path, value] of Object.entries(flat)) setByPath(effect, path, value);
        if (flat.statuses) effect.statuses = new Set(flat.statuses);
      },
      async delete() {
        effects.splice(effects.indexOf(effect), 1);
      },
    };
    effects.push(effect);
    docs.set(effect.uuid, effect);
    return effect;
  }
  docs.set(uuid, actor);
  return actor;
}

beforeEach(() => {
  docs = new Map();
  hookHandlers = {};
  globalThis.game = { user: { isGM: true, id: 'gm1' }, users: { activeGM: null }, actors: [], scenes: [] };
  globalThis.game.users.activeGM = globalThis.game.user;
  globalThis.ui = { notifications: { warn() {} } };
  globalThis.CONFIG = { queries: {}, statusEffects: [{ id: 'exhausted', system: { isStackable: true } }, { id: 'prone' }] };
  globalThis.fromUuid = async (uuid) => docs.get(uuid) ?? null;
  globalThis.Hooks = { on: (name, fn) => { hookHandlers[name] = fn; } };
});

afterEach(() => {
  for (const key of ['game', 'ui', 'CONFIG', 'fromUuid', 'Hooks']) delete globalThis[key];
});

const spec = (extra = {}) => ({ feature: 'stance.vigilant-stance', origin: 'Item.abc', name: 'Vigilant', changes: [add('system.deflect.bonus', 1)], ...extra });

test('applying the same effect twice creates it once and then leaves it alone', async () => {
  const actor = fakeActor();
  const first = await applyEffect(actor, spec());
  const second = await applyEffect(actor, spec());
  assert.equal(first.action, 'created');
  assert.equal(second.action, 'unchanged');
  assert.equal(actor.effects.length, 1);
  assert.equal(findEffects(actor, { feature: 'stance.vigilant-stance' }).length, 1);
});

test('two simultaneous applies still create one effect', async () => {
  const actor = fakeActor();
  const [a, b] = await Promise.all([applyEffect(actor, spec()), applyEffect(actor, spec())]);
  assert.deepEqual([a.action, b.action], ['created', 'unchanged']);
  assert.equal(actor.effects.length, 1);
});

test('a changed definition updates the existing effect', async () => {
  const actor = fakeActor();
  await applyEffect(actor, spec());
  const result = await applyEffect(actor, spec({ changes: [add('system.deflect.bonus', 2)], name: 'Vigilant+' }));
  assert.equal(result.action, 'updated');
  assert.equal(actor.effects.length, 1);
  assert.equal(actor.effects[0].name, 'Vigilant+');
  assert.equal(actor.effects[0].changes[0].value, '2');
});

test('different keys or origins make separate effects', async () => {
  const actor = fakeActor();
  await applyEffect(actor, spec());
  await applyEffect(actor, spec({ key: 'second' }));
  await applyEffect(actor, spec({ origin: 'Item.other' }));
  assert.equal(actor.effects.length, 3);
});

test('duplicates left behind by an older run are cleaned up on the next apply', async () => {
  const actor = fakeActor();
  const data = { name: 'Dup', flags: { [MOD]: { effect: { feature: 'stance.vigilant-stance', origin: 'Item.abc', key: 'default' } } } };
  await actor.createEmbeddedDocuments('ActiveEffect', [data]);
  await actor.createEmbeddedDocuments('ActiveEffect', [data]);
  assert.equal(actor.effects.length, 2);
  await applyEffect(actor, spec());
  assert.equal(actor.effects.length, 1);
});

test('removeEffects only removes matching managed effects', async () => {
  const actor = fakeActor();
  await applyEffect(actor, spec());
  await applyEffect(actor, spec({ feature: 'stance.other' }));
  await actor.createEmbeddedDocuments('ActiveEffect', [{ name: 'Not ours', flags: {} }]);
  assert.equal(await removeEffects(actor, { feature: 'stance.vigilant-stance' }), 1);
  assert.deepEqual(actor.effects.map((e) => e.name).sort(), ['Not ours', 'Vigilant']);
  assert.deepEqual(actor.effects.map((e) => e.flags[MOD]?.effect?.feature ?? null).sort(), [null, 'stance.other']);
});

test('stackable managed effects: add, add, remove all', async () => {
  const actor = fakeActor();
  const one = await adjustStacks(actor, spec({ feature: 'cond.x' }), 1);
  assert.equal(one.stacks, 1);
  assert.equal(actor.effects[0].system.isStackable, true);
  const three = await adjustStacks(actor, spec({ feature: 'cond.x' }), 2);
  assert.equal(three.stacks, 3);
  assert.equal(actor.effects.length, 1);
  assert.equal(actor.effects[0].system.stacks, 3);
  const none = await adjustStacks(actor, spec({ feature: 'cond.x' }), -3);
  assert.equal(none.action, 'removed');
  assert.equal(actor.effects.length, 0);
  assert.equal((await adjustStacks(actor, spec({ feature: 'cond.x' }), -1)).action, 'none');
});

test('adjustStacks respects a maximum, and setStacks sets an exact count', async () => {
  const actor = fakeActor();
  await adjustStacks(actor, spec({ feature: 'cond.x' }), 5, { max: 4 });
  assert.equal(actor.effects[0].system.stacks, 4);
  await setStacks(actor, spec({ feature: 'cond.x' }), 2);
  assert.equal(actor.effects[0].system.stacks, 2);
  await setStacks(actor, spec({ feature: 'cond.x' }), 0);
  assert.equal(actor.effects.length, 0);
});

test('system status stacks: switch on, raise, lower, switch off', async () => {
  const actor = fakeActor();
  assert.equal(getStatusStacks(actor, 'exhausted'), 0);
  const on = await adjustStatusStacks(actor, 'exhausted', 2);
  assert.equal(on.stacks, 2);
  assert.equal(getStatusStacks(actor, 'exhausted'), 2);
  assert.equal(actor.effects[0].system.stacks, 2);
  assert.equal((await adjustStatusStacks(actor, 'exhausted', -1)).stacks, 1);
  assert.equal(getStatusStacks(actor, 'exhausted'), 1);
  assert.equal((await adjustStatusStacks(actor, 'exhausted', -1)).action, 'removed');
  assert.equal(getStatusStacks(actor, 'exhausted'), 0);
});

test('a status that is not stackable cannot go above one', async () => {
  const actor = fakeActor();
  const result = await adjustStatusStacks(actor, 'prone', 3);
  assert.equal(result.ok, false);
  assert.equal(result.error, 'not-stackable');
  assert.equal(actor.effects.length, 0);
  assert.equal((await adjustStatusStacks(actor, 'prone', 1)).ok, true);
  assert.equal(getStatusStacks(actor, 'prone'), 1);
});

test('removeFeatureEffects clears a feature on world actors and unlinked token actors only', async () => {
  const world = fakeActor('Actor.w1');
  const token = fakeActor('Scene.s1.Token.t1.Actor.z');
  await applyEffect(world, spec());
  await applyEffect(token, spec());
  await applyEffect(world, spec({ feature: 'keep.me' }));
  globalThis.game.actors = [world];
  globalThis.game.scenes = [{ tokens: [{ actorLink: false, actor: token }, { actorLink: true, actor: world }] }];
  assert.equal(await removeFeatureEffects('stance.vigilant-stance'), 2);
  assert.equal(world.effects.length, 1);
  assert.equal(token.effects.length, 0);
});

test('switching a feature off removes its effects, but only on the active GM client', async () => {
  const actor = fakeActor();
  await applyEffect(actor, spec());
  globalThis.game.actors = [actor];
  initEffects();
  const handler = hookHandlers['sargas-cosmere-automations.modeChanged'];

  globalThis.game.users.activeGM = { id: 'someone-else' };
  handler('stance.vigilant-stance', 'off', 'prompt');
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(actor.effects.length, 1);

  globalThis.game.users.activeGM = globalThis.game.user;
  handler('stance.vigilant-stance', 'auto', 'off');
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(actor.effects.length, 1);

  handler('stance.vigilant-stance', 'off', 'auto');
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(actor.effects.length, 0);
});

test('sweepExpired removes effects whose phase or turn-end marker has been reached', async () => {
  const actor = fakeActor();
  await applyEffect(actor, spec({ key: 'phase', expires: { kind: 'phase', round: 3, phase: 'slowPC' } }));
  await applyEffect(actor, spec({ key: 'turn', expires: { kind: 'turnEnd', round: 2 } }));
  await applyEffect(actor, spec({ key: 'forever' }));
  assert.equal(actor.effects.length, 3);

  assert.equal(await sweepExpired([actor], { type: 'phaseStart', round: 3, phase: 'fastPC' }), 0);
  assert.equal(await sweepExpired([actor], { type: 'turnEnd', round: 1 }), 0);
  assert.equal(await sweepExpired([actor], { type: 'turnEnd', round: 2 }), 1);
  assert.equal(await sweepExpired([actor], { type: 'phaseStart', round: 3, phase: 'slowPC' }), 1);
  assert.deepEqual(actor.effects.map((e) => e.flags[MOD].effect.key), ['forever']);
});

test('the timing hooks drive the sweep', async () => {
  const actor = fakeActor();
  await applyEffect(actor, spec({ expires: { round: 2, phase: 'fastPC' } }));
  const seen = {};
  globalThis.Hooks = { on: (name, fn) => { seen[name] = fn; } };
  initEffects();
  seen['sargas-cosmere-automations.phaseStart']({ round: 2, phase: 'fastPC', combatActors: [actor] });
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(actor.effects.length, 0);
});
