import { test } from 'node:test';
import assert from 'node:assert/strict';
import { actorHasMatch, findItem, findItems, findMatched, findStatusEffects, itemMatches, itemMatchesAny } from '../scripts/core/match.js';

const vigilant = { type: 'talent', name: 'Vigilant Stance', system: { id: 'vigilant-stance', modality: 'stance' } };
const flame = { type: 'talent', name: 'Flamestance', system: { id: 'flamestance', modality: 'stance' } };
const hardy = { type: 'talent', name: 'Hardy', system: { id: 'hardy' } };
const adhesion = { type: 'power', name: 'Adhesion', system: { id: 'adh' } };
const surgeTalent = { type: 'talent', name: 'Stormlight Reclamation', system: { id: 'stormlight-reclamation', power: 'adh' } };
const sword = { type: 'weapon', name: 'Longsword', system: {} };
const actor = { items: [vigilant, flame, hardy, adhesion, surgeTalent, sword] };

test('itemMatches checks type, id, power and modality together', () => {
  assert.ok(itemMatches(vigilant, { type: 'talent', id: 'vigilant-stance' }));
  assert.ok(itemMatches(vigilant, { modality: 'stance' }));
  assert.ok(itemMatches(surgeTalent, { type: 'talent', power: 'adh' }));
  assert.ok(!itemMatches(vigilant, { type: 'power', id: 'vigilant-stance' }));
  assert.ok(!itemMatches(hardy, { modality: 'stance' }));
});

test('array values mean any of', () => {
  assert.ok(itemMatches(flame, { id: ['vigilant-stance', 'flamestance'] }));
  assert.ok(!itemMatches(hardy, { id: ['vigilant-stance', 'flamestance'] }));
  assert.ok(itemMatches(adhesion, { type: ['talent', 'power'] }));
});

test('the item name is never consulted', () => {
  // A criteria object with a name key matches nothing (fail closed), and renaming an item changes nothing.
  assert.ok(!itemMatches(vigilant, { name: 'Vigilant Stance' }));
  assert.ok(!itemMatches(vigilant, { type: 'talent', name: 'Vigilant Stance' }));
  assert.ok(!itemMatches(vigilant, {}));
  const renamed = { ...vigilant, name: 'Totally Different' };
  assert.ok(itemMatches(renamed, { type: 'talent', id: 'vigilant-stance' }));
  const impostor = { type: 'talent', name: 'Vigilant Stance', system: { id: 'something-else' } };
  assert.ok(!itemMatches(impostor, { type: 'talent', id: 'vigilant-stance' }));
});

test('items without system data do not crash and do not match id criteria', () => {
  assert.ok(!itemMatches({ type: 'talent' }, { id: 'x' }));
  assert.ok(!itemMatches(null, { type: 'talent' }));
  assert.ok(!itemMatches(undefined, { type: 'talent' }));
});

test('findItems returns every match, or nothing when there is no restriction', () => {
  assert.deepEqual(findItems(actor, { modality: 'stance' }), [vigilant, flame]);
  assert.deepEqual(findItems(actor, [{ id: 'hardy' }, { type: 'weapon' }]), [hardy, sword]);
  assert.deepEqual(findItems(actor, { id: 'nope' }), []);
  assert.deepEqual(findItems(actor, null), []);
  assert.deepEqual(findItems(null, { type: 'talent' }), []);
  assert.deepEqual(findItems({}, { type: 'talent' }), []);
});

test('findItems accepts any iterable, such as a Map values view', () => {
  const collection = new Map([['a', hardy], ['b', sword]]).values();
  assert.deepEqual(findItems({ items: collection }, { id: 'hardy' }), [hardy]);
});

test('findItem returns the first match', () => {
  assert.equal(findItem(actor, { modality: 'stance' }), vigilant);
  assert.equal(findItem(actor, { id: 'nope' }), undefined);
});

test('actorHasMatch is true for an empty match and otherwise needs an item', () => {
  assert.ok(actorHasMatch(actor, null));
  assert.ok(actorHasMatch({ items: [] }, undefined));
  assert.ok(actorHasMatch(actor, { id: 'hardy' }));
  assert.ok(!actorHasMatch({ items: [sword] }, { id: 'hardy' }));
  assert.ok(!actorHasMatch(null, { id: 'hardy' }));
});

test('itemMatchesAny treats an empty match as unrestricted', () => {
  assert.ok(itemMatchesAny(sword, null));
  assert.ok(itemMatchesAny(sword, [{ id: 'hardy' }, { type: 'weapon' }]));
  assert.ok(!itemMatchesAny(sword, { id: 'hardy' }));
});

const effectFor = (status, extra = {}) => ({ statuses: new Set([status]), disabled: false, ...extra });
const withStatuses = (ids, effects = [], items = []) => ({ items, effects, statuses: new Set(ids) });

test('status criteria hold only while the actor has the status', () => {
  const prone = withStatuses(['prone'], [effectFor('prone')]);
  assert.ok(actorHasMatch(prone, { status: 'prone' }));
  assert.ok(!actorHasMatch(withStatuses([]), { status: 'prone' }));
  assert.ok(actorHasMatch(prone, { status: ['slowed', 'prone'] }));
  assert.ok(!actorHasMatch(null, { status: 'prone' }));
});

test('status mixed with item keys needs both', () => {
  const both = withStatuses(['prone'], [], [hardy]);
  assert.ok(actorHasMatch(both, { status: 'prone', id: 'hardy' }));
  assert.ok(!actorHasMatch(withStatuses([], [], [hardy]), { status: 'prone', id: 'hardy' }));
  assert.ok(!actorHasMatch(withStatuses(['prone']), { status: 'prone', id: 'hardy' }));
  assert.deepEqual(findItems(both, { status: 'prone', id: 'hardy' }), [hardy]);
  assert.deepEqual(findItems(withStatuses([], [], [hardy]), { status: 'prone', id: 'hardy' }), []);
});

test('a status-only criteria matches no item and an unknown key still fails closed', () => {
  assert.ok(!itemMatches(hardy, { status: 'prone' }));
  assert.ok(!actorHasMatch(withStatuses(['prone']), { status: 'prone', name: 'x' }));
});

test('status effects are exposed with stacks and flags, skipping disabled ones', () => {
  const exhausted = effectFor('exhausted', { system: { stacks: 3 }, flags: { 'sargas-cosmere-automations': { effect: { data: { a: 1 } } } } });
  const off = effectFor('exhausted', { disabled: true });
  const other = effectFor('prone');
  const actor = withStatuses(['exhausted'], [exhausted, off, other]);
  assert.deepEqual(findStatusEffects(actor, { status: 'exhausted' }), [exhausted]);
  assert.deepEqual(findMatched(actor, { status: 'exhausted' }), [exhausted]);
  assert.deepEqual(findStatusEffects(withStatuses([], [exhausted]), { status: 'exhausted' }), []);
});
