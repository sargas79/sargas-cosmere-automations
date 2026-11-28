import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canAct, isJsonSafe, nextStatus, resolveRecipient, viewOf } from '../scripts/rules/prompt-state.js';

const base = { ownerIds: ['p1', 'p2'], onlineIds: ['p1', 'p2', 'gm1'], gmIds: ['gm1'], activeGmId: 'gm1' };

test('the owning player who is online gets the prompt', () => {
  assert.equal(resolveRecipient({ ...base, ownerIds: ['p1'] }), 'p1');
});

test('among several online owners the user who triggered it wins, otherwise a stable pick', () => {
  assert.equal(resolveRecipient({ ...base, preferUserId: 'p2' }), 'p2');
  assert.equal(resolveRecipient({ ...base, preferUserId: 'gm1' }), 'p1');
  assert.equal(resolveRecipient({ ...base, ownerIds: ['p2', 'p1'] }), 'p1');
});

test('an offline owner is skipped; with no online owner the GM gets it', () => {
  assert.equal(resolveRecipient({ ...base, ownerIds: ['p1'], onlineIds: ['gm1'] }), 'gm1');
  assert.equal(resolveRecipient({ ...base, ownerIds: [] }), 'gm1');
});

test('send-all-to-GM overrides the owner', () => {
  assert.equal(resolveRecipient({ ...base, ownerIds: ['p1'], sendAllToGM: true }), 'gm1');
});

test('the active GM is preferred among several GMs; nobody online gives null', () => {
  assert.equal(resolveRecipient({ ownerIds: [], onlineIds: ['a', 'b'], gmIds: ['a', 'b'], activeGmId: 'b' }), 'b');
  assert.equal(resolveRecipient({ ownerIds: [], onlineIds: ['a'], gmIds: ['a'], activeGmId: null }), 'a');
  assert.equal(resolveRecipient({ ownerIds: ['p1'], onlineIds: [], gmIds: [] }), null);
  assert.equal(resolveRecipient({ ownerIds: [], onlineIds: [], gmIds: [], sendAllToGM: true }), null);
});

test('only the recipient or a GM may act', () => {
  assert.ok(canAct({ userId: 'p1', recipientId: 'p1', isGM: false }));
  assert.ok(canAct({ userId: 'gm1', recipientId: 'p1', isGM: true }));
  assert.ok(!canAct({ userId: 'p2', recipientId: 'p1', isGM: false }));
  assert.ok(!canAct({ userId: 'p1', recipientId: null, isGM: false }));
});

test('status transitions: apply or skip once, undo only after apply and only when offered', () => {
  assert.equal(nextStatus('pending', 'apply', false), 'applied');
  assert.equal(nextStatus('pending', 'skip', false), 'skipped');
  assert.equal(nextStatus('pending', 'undo', true), null);
  assert.equal(nextStatus('applied', 'apply', true), null);
  assert.equal(nextStatus('applied', 'skip', true), null);
  assert.equal(nextStatus('applied', 'undo', true), 'undone');
  assert.equal(nextStatus('applied', 'undo', false), null);
  assert.equal(nextStatus('skipped', 'apply', true), null);
  assert.equal(nextStatus('undone', 'undo', true), null);
  assert.equal(nextStatus('failed', 'apply', true), null);
});

test('viewOf shows buttons to the recipient, a waiting note to others, undo after apply', () => {
  const pending = { status: 'pending', hasUndo: true, recipientId: 'p1' };
  assert.deepEqual(viewOf(pending, { userId: 'p1', isGM: false }), { showButtons: true, showWaiting: false, showUndo: false });
  assert.deepEqual(viewOf(pending, { userId: 'p2', isGM: false }), { showButtons: false, showWaiting: true, showUndo: false });
  assert.deepEqual(viewOf(pending, { userId: 'gm1', isGM: true }), { showButtons: true, showWaiting: false, showUndo: false });
  const applied = { status: 'applied', hasUndo: true, recipientId: 'p1' };
  assert.deepEqual(viewOf(applied, { userId: 'p1', isGM: false }), { showButtons: false, showWaiting: false, showUndo: true });
  assert.equal(viewOf({ ...applied, hasUndo: false }, { userId: 'p1', isGM: false }).showUndo, false);
  assert.equal(viewOf({ status: 'skipped', hasUndo: true, recipientId: 'p1' }, { userId: 'p1', isGM: false }).showUndo, false);
});

test('isJsonSafe rejects undefined, functions and cycles', () => {
  assert.ok(isJsonSafe({ a: 1 }) && isJsonSafe(null) && isJsonSafe('x') && isJsonSafe(0));
  assert.ok(!isJsonSafe(undefined));
  assert.ok(!isJsonSafe(() => 1));
  const cyclic = {};
  cyclic.self = cyclic;
  assert.ok(!isJsonSafe(cyclic));
});
