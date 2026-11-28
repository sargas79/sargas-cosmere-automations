import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { _testing, handleRunPrompt, pendingCount, prompt, registerPromptHandler } from '../scripts/core/prompt.js';
import { QUERY_NAME, handleQuery } from '../scripts/core/relay.js';

const MOD = 'sargas-cosmere-automations';

let created;
let warnings;
let messages;
let sendAllToGM;

function user(id, { isGM = false, active = true, owns = [] } = {}) {
  return { id, name: id.toUpperCase(), isGM, active, owns };
}

function install({ me = 'p1', users } = {}) {
  created = [];
  warnings = [];
  messages = new Map();
  sendAllToGM = false;
  const list = users ?? [user('p1'), user('p2'), user('gm1', { isGM: true })];
  const usersApi = Object.assign([...list], {
    get: (id) => list.find((u) => u.id === id),
    activeGM: list.find((u) => u.isGM && u.active) ?? null,
  });
  globalThis.game = {
    user: list.find((u) => u.id === me),
    users: usersApi,
    settings: { get: () => sendAllToGM },
  };
  globalThis.ui = { notifications: { warn: (key) => warnings.push(key), error: () => {} } };
  globalThis.game.i18n = { localize: (k) => k };
  globalThis.CONFIG = { queries: {} };
  globalThis.foundry = { utils: { randomID: (() => { let n = 0; return () => `id${++n}`; })() } };
  globalThis.ChatMessage = {
    getSpeaker: ({ actor }) => ({ alias: actor?.name }),
    create: async (data) => {
      const id = `msg${created.length + 1}`;
      const message = {
        id,
        uuid: `ChatMessage.${id}`,
        documentName: 'ChatMessage',
        flags: data.flags,
        data,
        getFlag: (scope, key) => message.flags[scope]?.[key],
        canUserModify: () => true,
        async setFlag(scope, key, value) {
          const path = key.split('.');
          const last = path.pop();
          let node = message.flags[scope];
          for (const part of path) node = node[part] ??= {};
          node[last] = path.length || typeof value !== 'object' || value === null ? value : { ...node[last], ...value };
        },
      };
      created.push(message);
      messages.set(message.uuid, message);
      return message;
    },
  };
  globalThis.fromUuid = async (uuid) => messages.get(uuid) ?? null;
}

const actorOf = (...ownerIds) => ({
  name: 'Kal',
  uuid: 'Actor.kal',
  testUserPermission: (u) => ownerIds.includes(u.id),
});

beforeEach(() => install());
afterEach(() => {
  for (const key of ['game', 'ui', 'foundry', 'ChatMessage', 'fromUuid', 'CONFIG']) delete globalThis[key];
});

test('mode off does nothing', async () => {
  let ran = false;
  const result = await prompt({ actor: actorOf('p1'), featureId: 'f', title: 'T', apply: () => { ran = true; }, mode: 'off' });
  assert.equal(result.status, 'off');
  assert.equal(created.length, 0);
  assert.equal(ran, false);
});

test('prompt mode posts a whispered pending card to the owning player and applies nothing yet', async () => {
  let ran = false;
  const result = await prompt({ actor: actorOf('p1'), featureId: 'f', title: 'Heal', summary: 'Recover 3 health', apply: () => { ran = true; }, mode: 'prompt' });
  assert.equal(result.status, 'pending');
  assert.equal(ran, false);
  const [message] = created;
  assert.deepEqual(message.data.whisper, ['p1']);
  const state = message.flags[MOD].prompt;
  assert.equal(state.status, 'pending');
  assert.equal(state.recipientId, 'p1');
  assert.equal(state.title, 'Heal');
  assert.equal(state.actorUuid, 'Actor.kal');
});

test('an adversary with no player owner sends the card to the GM', async () => {
  await prompt({ actor: actorOf(), featureId: 'f', title: 'T', apply: () => {}, mode: 'prompt' });
  assert.deepEqual(created[0].data.whisper, ['gm1']);
});

test('send-all-to-GM routes even a player-owned actor to the GM', async () => {
  sendAllToGM = true;
  await prompt({ actor: actorOf('p1'), featureId: 'f', title: 'T', apply: () => {}, mode: 'prompt' });
  assert.deepEqual(created[0].data.whisper, ['gm1']);
});

test('no recipient online: warn and post nothing', async () => {
  install({ users: [user('p1', { active: false }), user('gm1', { isGM: true, active: false })] });
  const result = await prompt({ actor: actorOf('p1'), featureId: 'f', title: 'T', apply: () => {}, mode: 'prompt' });
  assert.equal(result.status, 'no-recipient');
  assert.deepEqual(warnings, ['SARGAS_CA.Prompt.NoRecipient']);
  assert.equal(created.length, 0);
});

test('auto mode applies at once and posts an applied card that keeps the undo data', async () => {
  let applied = 0;
  const result = await prompt({
    actor: actorOf('p1'),
    featureId: 'f',
    title: 'Auto',
    apply: () => { applied++; return { before: 2 }; },
    undo: () => {},
    mode: 'auto',
  });
  assert.equal(applied, 1);
  assert.equal(result.status, 'applied');
  const state = created[0].flags[MOD].prompt;
  assert.equal(state.status, 'applied');
  assert.equal(state.auto, true);
  assert.equal(state.hasUndo, true);
  assert.deepEqual(state.undoData, { before: 2 });
  assert.equal(state.appliedBy, 'p1');
});

test('auto mode: a failing apply posts a failed card instead of throwing', async () => {
  const result = await prompt({ actor: actorOf('p1'), featureId: 'f', title: 'T', apply: () => { throw new Error('nope'); }, mode: 'auto' });
  assert.equal(result.status, 'failed');
  assert.equal(created[0].flags[MOD].prompt.error, 'nope');
});

test('a prompt needs something to run, and handler data must be JSON', async () => {
  await assert.rejects(prompt({ actor: actorOf('p1'), featureId: 'f', title: 'T', mode: 'prompt' }), /apply function or a registered handler/);
  registerPromptHandler('test.json-data', { apply: () => {} });
  const cyclic = {};
  cyclic.self = cyclic;
  await assert.rejects(prompt({ actor: actorOf('p1'), featureId: 'f', title: 'T', handler: 'test.json-data', data: cyclic, mode: 'prompt' }), /data must be JSON/);
});

test('a registered handler card records the handler name, data and undo support', async () => {
  registerPromptHandler('test.handler', { apply: () => ({ ok: true }), undo: () => {} });
  await prompt({ actor: actorOf('p1'), featureId: 'f', title: 'T', handler: 'test.handler', data: { amount: 3 }, mode: 'prompt' });
  const state = created[0].flags[MOD].prompt;
  assert.equal(state.handler, 'test.handler');
  assert.deepEqual(state.data, { amount: 3 });
  assert.equal(state.hasUndo, true);
});

/* The claim: the first click wins, and only the recipient or a GM may click. */

async function claim(as, action, messageUuid) {
  // The claim runs on the GM client on behalf of user `as`.
  const saved = globalThis.game.user;
  globalThis.game.user = globalThis.game.users.get('gm1');
  try {
    return await handleQuery({ op: 'claimPrompt', payload: { messageUuid, action, by: as }, requesterId: as });
  } finally {
    globalThis.game.user = saved;
  }
}

test('claiming: the recipient wins once, a second claim is refused', async () => {
  globalThis.game.user = globalThis.game.users.get('gm1');
  await prompt({ actor: actorOf('p1'), featureId: 'f', title: 'T', apply: () => {}, undo: () => {}, mode: 'prompt', preferUserId: 'p1' });
  const uuid = created[0].uuid;
  const first = await claim('gm1', 'apply', uuid);
  assert.deepEqual(first, { ok: true, result: { claimed: true, status: 'applied' } });
  const second = await claim('gm1', 'apply', uuid);
  assert.equal(second.result.claimed, false);
  assert.equal(second.result.reason, 'wrong-state');
  const state = created[0].flags[MOD].prompt;
  assert.equal(state.status, 'applied');
  assert.equal(state.appliedBy, 'gm1');
});

test('claiming: a user who is neither recipient nor GM is refused', async () => {
  await prompt({ actor: actorOf('p1'), featureId: 'f', title: 'T', apply: () => {}, mode: 'prompt' });
  globalThis.game.user = globalThis.game.users.get('gm1');
  const result = await handleQuery({ op: 'claimPrompt', payload: { messageUuid: created[0].uuid, action: 'apply', by: 'p2' }, requesterId: 'p2' });
  assert.equal(result.result.claimed, false);
  assert.equal(result.result.reason, 'not-allowed');
  assert.equal(created[0].flags[MOD].prompt.status, 'pending');
});

test('claiming: skip, then nothing else; undo only after apply', async () => {
  globalThis.game.user = globalThis.game.users.get('gm1');
  await prompt({ actor: actorOf('p1'), featureId: 'f', title: 'T', apply: () => {}, undo: () => {}, mode: 'prompt' });
  const uuid = created[0].uuid;
  assert.equal((await claim('p1', 'undo', uuid)).result.claimed, false);
  assert.equal((await claim('p1', 'skip', uuid)).result.status, 'skipped');
  assert.equal((await claim('p1', 'apply', uuid)).result.claimed, false);
  assert.equal(created[0].flags[MOD].prompt.skippedBy, 'p1');

  await prompt({ actor: actorOf('p1'), featureId: 'f', title: 'T2', apply: () => {}, undo: () => {}, mode: 'prompt' });
  const second = created[1].uuid;
  assert.equal((await claim('p1', 'apply', second)).result.status, 'applied');
  assert.equal((await claim('p1', 'undo', second)).result.status, 'undone');
  assert.equal(created[1].flags[MOD].prompt.undoneBy, 'p1');
});

/* Forwarding to the origin client: a closure created on the GM client, clicked by the owning player. */

/** Makes user `id` answer queries as that user's own client would. */
// Both "clients" share this process, so give the clicking client an empty closure map and the origin its own.
let originClosures = new Map();

function serveQueries(id, { runPrompt = handleRunPrompt } = {}) {
  const user = globalThis.game.users.get(id);
  user.query = async (name, data) => {
    const saved = globalThis.game.user;
    const clickerClosures = new Map(_testing.pending);
    globalThis.game.user = user;
    _testing.pending.clear();
    for (const [k, v] of originClosures) _testing.pending.set(k, v);
    try {
      if (name !== QUERY_NAME) {
        // The claim already updated the card, which re-rendered on the origin before this query arrived.
        const card = created.find((m) => m.uuid === data.messageUuid);
        if (card) _testing.settleCard(card.flags[MOD].prompt);
      }
      return name === QUERY_NAME ? await handleQuery(data) : await runPrompt(data);
    } finally {
      originClosures = new Map(_testing.pending);
      _testing.pending.clear();
      for (const [k, v] of clickerClosures) _testing.pending.set(k, v);
      globalThis.game.user = saved;
    }
  };
}

const click = async (as, action, message) => {
  const saved = globalThis.game.user;
  globalThis.game.user = globalThis.game.users.get(as);
  try {
    await _testing.onAction(message, action);
  } finally {
    globalThis.game.user = saved;
  }
};

/** Creates a card as the GM client, then moves its closures out of the way so the clicker's client has none. */
async function gmCard(extra = {}) {
  globalThis.game.user = globalThis.game.users.get('gm1');
  serveQueries('gm1');
  const ran = [];
  await prompt({ actor: actorOf('p1'), featureId: 'f', title: 'T', apply: () => { ran.push(['apply', globalThis.game.user.id]); return { was: 1 }; }, undo: () => { ran.push(['undo', globalThis.game.user.id]); }, mode: 'prompt', preferUserId: 'p1', ...extra });
  const id = created.at(-1).flags[MOD].prompt.id;
  originClosures.set(id, _testing.pending.get(id));
  _testing.pending.delete(id);
  return { ran, message: created.at(-1) };
}

beforeEach(() => { originClosures = new Map(); _testing.pending.clear(); });

test('the player clicks a card the GM client created: the closure runs on the GM client', async () => {
  const { ran, message } = await gmCard();
  assert.equal(message.flags[MOD].prompt.recipientId, 'p1');
  await click('p1', 'apply', message);
  assert.deepEqual(ran, [['apply', 'gm1']]);
  const state = message.flags[MOD].prompt;
  assert.equal(state.status, 'applied');
  assert.equal(state.appliedBy, 'p1');
  assert.deepEqual(state.undoData, { was: 1 });
  await click('p1', 'undo', message);
  assert.deepEqual(ran.at(-1), ['undo', 'gm1']);
  assert.equal(message.flags[MOD].prompt.status, 'undone');
});

test('origin offline: the card fails with a clear error and the warning shows', async () => {
  const { ran, message } = await gmCard();
  globalThis.game.users.get('gm1').active = false;
  await click('p1', 'apply', message);
  assert.deepEqual(ran, []);
  assert.ok(warnings.includes('SARGAS_CA.Prompt.CannotRunHere'));
  const state = message.flags[MOD].prompt;
  assert.equal(state.status, 'failed');
  assert.equal(state.error, 'SARGAS_CA.Prompt.OriginGone');
});

test('origin reloaded (runner gone): claimed, then failed with an error', async () => {
  const { message } = await gmCard();
  serveQueries('gm1', { runPrompt: async () => ({ ok: false, error: 'runner-gone' }) });
  await click('p1', 'apply', message);
  assert.ok(warnings.includes('SARGAS_CA.Prompt.CannotRunHere'));
  assert.equal(message.flags[MOD].prompt.status, 'failed');
  assert.equal(message.flags[MOD].prompt.error, 'SARGAS_CA.Prompt.OriginGone');
});

test('closures are dropped once a card reaches a final state', async () => {
  const origin = () => originClosures.size;
  originClosures = new Map();
  const settle = (message) => {
    // The creating client draws the updated card, which drops the closures.
    _testing.pending.clear();
    for (const [k, v] of originClosures) _testing.pending.set(k, v);
    _testing.settleCard(message.flags[MOD].prompt);
    originClosures = new Map(_testing.pending);
    _testing.pending.clear();
  };
  // Skipped by the player: the creator cleans up when it draws the card.
  const a = await gmCard();
  assert.equal(origin(), 1);
  await click('p1', 'skip', a.message);
  settle(a.message);
  assert.equal(origin(), 0);
  // Applied with undo: kept until undone.
  const b = await gmCard();
  await click('p1', 'apply', b.message);
  settle(b.message);
  assert.equal(origin(), 1);
  await click('p1', 'undo', b.message);
  assert.equal(origin(), 0);
  // Applied without undo, and failed.
  const c = await gmCard({ undo: undefined });
  await click('p1', 'apply', c.message);
  settle(c.message);
  assert.equal(origin(), 0);
  const d = await gmCard({ apply: () => { throw new Error('x'); } });
  await click('p1', 'apply', d.message);
  assert.equal(d.message.flags[MOD].prompt.status, 'failed');
  settle(d.message);
  assert.equal(origin(), 0);
  // Same-client use and auto mode.
  const base = pendingCount();
  globalThis.game.user = globalThis.game.users.get('gm1');
  await prompt({ actor: actorOf('p1'), featureId: 'f', title: 'T', apply: () => {}, mode: 'auto' });
  assert.equal(pendingCount(), base);
});

test('the re-render after the claim does not drop the closure before the origin has run it', async () => {
  // Apply without undo: the claimed card reads applied, and the closure must still run, then be cleaned up.
  const a = await gmCard({ undo: undefined });
  await click('p1', 'apply', a.message);
  assert.deepEqual(a.ran, [['apply', 'gm1']]);
  assert.equal(a.message.flags[MOD].prompt.status, 'applied');
  assert.equal(originClosures.size, 0);
  // Undo: the claimed card reads undone before the origin runs the undo closure.
  const b = await gmCard();
  await click('p1', 'apply', b.message);
  assert.equal(originClosures.size, 1);
  await click('p1', 'undo', b.message);
  assert.deepEqual(b.ran, [['apply', 'gm1'], ['undo', 'gm1']]);
  assert.equal(b.message.flags[MOD].prompt.status, 'undone');
  assert.equal(originClosures.size, 0);
});
