import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { QUERY_NAME, handleQuery, initRelay, operationNames, run } from '../scripts/core/relay.js';

const MOD = 'sargas-cosmere-automations';

/** Fake Foundry document. */
function fakeActor({ canModify = false } = {}) {
  const actor = {
    documentName: 'Actor',
    uuid: 'Actor.enemy1',
    statuses: new Set(),
    updates: [],
    damage: [],
    canUserModify: () => canModify,
    async toggleStatusEffect(id, options = {}) {
      const on = options.active ?? !actor.statuses.has(id);
      if (on) actor.statuses.add(id);
      else actor.statuses.delete(id);
    },
    async update(changes) {
      actor.updates.push(changes);
    },
    async applyDamage(instances, options) {
      actor.damage.push({ instances, options });
    },
  };
  return actor;
}

let notifications;
let queryCalls;
let docs;

function install({ isGM = false, gm = null, userId = 'player1' } = {}) {
  notifications = [];
  queryCalls = [];
  docs = new Map();
  globalThis.ui = { notifications: { warn: (key) => notifications.push(key) } };
  globalThis.CONFIG = { queries: {}, statusEffects: [{ id: 'prone' }, { id: 'slowed' }] };
  globalThis.fromUuid = async (uuid) => docs.get(uuid) ?? null;
  globalThis.game = {
    user: { isGM, id: userId },
    users: { activeGM: gm },
  };
}

beforeEach(() => install());
afterEach(() => {
  delete globalThis.ui;
  delete globalThis.CONFIG;
  delete globalThis.fromUuid;
  delete globalThis.game;
});

test('the whitelist is exactly the documented operations', () => {
  assert.deepEqual(
    operationNames().sort(),
    ['applyDamage', 'createEffect', 'deleteEffect', 'setFlag', 'toggleStatus', 'updateActor', 'updateEffect'],
  );
});

test('initRelay registers the query handler', () => {
  initRelay();
  assert.equal(globalThis.CONFIG.queries[QUERY_NAME], handleQuery);
});

test('a non-whitelisted operation is refused locally and never reaches the GM', async () => {
  const gm = { query: async () => { queryCalls.push('called'); return { ok: true }; } };
  install({ gm });
  const result = await run('deleteActor', { actorUuid: 'Actor.enemy1' });
  assert.deepEqual(result, { ok: false, error: 'not-allowed', via: 'none' });
  assert.equal(queryCalls.length, 0);
});

test('an invalid payload is refused before routing', async () => {
  const gm = { query: async () => { queryCalls.push('called'); return { ok: true }; } };
  install({ gm });
  docs.set('Actor.enemy1', fakeActor());
  const result = await run('updateActor', { actorUuid: 'Actor.enemy1', changes: { name: 'Hacked' } });
  assert.equal(result.ok, false);
  assert.match(result.error, /^invalid/);
  assert.equal(queryCalls.length, 0);
});

test('a player applies a status to an adversary through the GM client', async () => {
  const enemy = fakeActor({ canModify: false });
  const gmUser = {
    query: async (name, data, options) => {
      queryCalls.push({ name, data, options });
      // The GM client would run this handler; do the same with the GM globals installed.
      const saved = { user: globalThis.game.user };
      globalThis.game.user = { isGM: true, id: 'gm1' };
      try {
        return await handleQuery(data);
      } finally {
        globalThis.game.user = saved.user;
      }
    },
  };
  install({ gm: gmUser });
  docs.set('Actor.enemy1', enemy);

  const result = await run('toggleStatus', { actorUuid: 'Actor.enemy1', statusId: 'prone', active: true });
  assert.equal(result.ok, true);
  assert.equal(result.via, 'gm');
  assert.deepEqual(result.result, { active: true });
  assert.ok(enemy.statuses.has('prone'));
  assert.equal(queryCalls[0].name, QUERY_NAME);
  assert.equal(queryCalls[0].data.op, 'toggleStatus');
  assert.equal(queryCalls[0].data.requesterId, 'player1');
});

test('with no GM online the player is told and nothing runs', async () => {
  install({ gm: null });
  docs.set('Actor.enemy1', fakeActor());
  const result = await run('toggleStatus', { actorUuid: 'Actor.enemy1', statusId: 'prone' });
  assert.deepEqual(result, { ok: false, error: 'no-gm', via: 'none' });
  assert.deepEqual(notifications, ['SARGAS_CA.Relay.NoGM']);
});

test('a user who may modify the document runs the operation locally, without the GM', async () => {
  const gm = { query: async () => { queryCalls.push('called'); return { ok: true }; } };
  install({ gm });
  const mine = fakeActor({ canModify: true });
  docs.set('Actor.enemy1', mine);
  const result = await run('toggleStatus', { actorUuid: 'Actor.enemy1', statusId: 'slowed', active: true });
  assert.equal(result.via, 'local');
  assert.ok(mine.statuses.has('slowed'));
  assert.equal(queryCalls.length, 0);
});

test('the GM runs everything locally', async () => {
  install({ isGM: true, userId: 'gm1' });
  const enemy = fakeActor({ canModify: false });
  docs.set('Actor.enemy1', enemy);
  const result = await run('applyDamage', { actorUuid: 'Actor.enemy1', instances: [{ amount: 4, type: 'keen' }] });
  assert.equal(result.via, 'local');
  assert.deepEqual(enemy.damage, [{ instances: [{ amount: 4, type: 'keen' }], options: { chatMessage: true } }]);
});

test('the GM handler refuses forged requests: not GM, unknown operation, invalid payload', async () => {
  install({ isGM: false });
  assert.deepEqual(await handleQuery({ op: 'toggleStatus', payload: {} }), { ok: false, error: 'not-gm' });

  install({ isGM: true, userId: 'gm1' });
  assert.deepEqual(await handleQuery({ op: 'deleteActor', payload: {} }), { ok: false, error: 'not-allowed' });
  const invalid = await handleQuery({ op: 'updateActor', payload: { actorUuid: 'Actor.enemy1', changes: { 'system.attributes.str.value': 10 } }, requesterId: 'p' });
  assert.equal(invalid.ok, false);
  assert.match(invalid.error, /^invalid/);
});

test('an unknown status is rejected by the GM handler', async () => {
  install({ isGM: true, userId: 'gm1' });
  docs.set('Actor.enemy1', fakeActor());
  const result = await handleQuery({ op: 'toggleStatus', payload: { actorUuid: 'Actor.enemy1', statusId: 'madeup' }, requesterId: 'p' });
  assert.equal(result.ok, false);
  assert.match(result.error, /unknown status/);
});

test('effects the module does not manage cannot be updated or deleted through the relay', async () => {
  install({ isGM: true, userId: 'gm1' });
  const foreign = { documentName: 'ActiveEffect', uuid: 'Actor.a.ActiveEffect.b', id: 'b', flags: {}, statuses: new Set(), canUserModify: () => true, update: async () => {}, delete: async () => {} };
  docs.set(foreign.uuid, foreign);
  const update = await handleQuery({ op: 'updateEffect', payload: { effectUuid: foreign.uuid, changes: { disabled: true } }, requesterId: 'p' });
  assert.equal(update.ok, false);
  const del = await handleQuery({ op: 'deleteEffect', payload: { effectUuid: foreign.uuid }, requesterId: 'p' });
  assert.equal(del.ok, false);

  const managed = { ...foreign, uuid: 'Actor.a.ActiveEffect.c', id: 'c', flags: { [MOD]: { effect: { feature: 'x.y' } } }, deleted: false };
  managed.delete = async () => { managed.deleted = true; };
  docs.set(managed.uuid, managed);
  const ok = await handleQuery({ op: 'deleteEffect', payload: { effectUuid: managed.uuid }, requesterId: 'p' });
  assert.equal(ok.ok, true);
  assert.equal(managed.deleted, true);
});

test('setFlag refuses another scope and writes this module scope', async () => {
  install({ isGM: true, userId: 'gm1' });
  const calls = [];
  const message = { documentName: 'ChatMessage', uuid: 'ChatMessage.m1', canUserModify: () => true, setFlag: async (...args) => calls.push(args) };
  docs.set('ChatMessage.m1', message);
  const refused = await run('setFlag', { uuid: 'ChatMessage.m1', scope: 'cosmere-rpg', key: 'x', value: 1 });
  assert.equal(refused.ok, false);
  const done = await run('setFlag', { uuid: 'ChatMessage.m1', scope: MOD, key: 'prompt.status', value: 'applied' });
  assert.equal(done.ok, true);
  assert.deepEqual(calls, [[MOD, 'prompt.status', 'applied']]);
});
