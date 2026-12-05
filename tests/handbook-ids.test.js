import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HANDBOOK_IDS, matchFor } from '../scripts/data/handbook-ids.js';
import { buildReport, editDistance } from '../scripts/rules/handbook-check.js';
import { slugify } from '../scripts/rules/slug.js';

test('slugify drops apostrophes and turns other punctuation into dashes', () => {
  assert.equal(slugify("Wit's End"), 'wits-end');
  assert.equal(slugify("Get 'Em Talking"), 'get-em-talking');
  assert.equal(slugify('First Ideal (Windrunner)'), 'first-ideal-windrunner');
  assert.equal(slugify('Flamestance'), 'flamestance');
});

test('every entry follows the slug rule unless it carries a note explaining the real id', () => {
  for (const [key, entry] of Object.entries(HANDBOOK_IDS)) {
    if (entry.note) continue;
    if (entry.type === 'power') continue;
    assert.equal(entry.id, slugify(entry.name), key);
  }
});

test('real ids that break the rule are recorded and verified', () => {
  assert.equal(HANDBOOK_IDS['talent.abr.distant-abrasion'].verified, true);
  assert.equal(HANDBOOK_IDS['talent.chs.distant-cohesion'].id, 'distant-cohesion');
  assert.equal(HANDBOOK_IDS['action.reactive_strike'].id, 'reactive_strike');
  assert.equal(HANDBOOK_IDS['talent.lingering-lightweavings'].power, undefined);
});

test('real ids from the character export are verified', () => {
  for (const key of ['stance.vigilant-stance', 'talent.forms-of-finesse', 'talent.combat-training', 'talent.change-form', 'talent.grv.flying-ace', 'talent.adh.binding-strike']) {
    assert.equal(HANDBOOK_IDS[key]?.verified, true, key);
  }
});

test('surge talents carry the surge key and a repeated name has one entry per surge', () => {
  const reclamation = Object.keys(HANDBOOK_IDS).filter((k) => k.endsWith('.stormlight-reclamation'));
  assert.deepEqual(reclamation.sort(), ['talent.abr.stormlight-reclamation', 'talent.adh.stormlight-reclamation', 'talent.ill.stormlight-reclamation', 'talent.tsn.stormlight-reclamation']);
  for (const key of reclamation) assert.equal(HANDBOOK_IDS[key].power, key.split('.')[1]);
  const powers = new Set(['abr', 'adh', 'chs', 'dvs', 'grv', 'ill', 'prg', 'tsn', 'trs', 'trp']);
  for (const entry of Object.values(HANDBOOK_IDS)) if (entry.power) assert.ok(powers.has(entry.power));
});

test('matchFor returns descriptor criteria and rejects unknown keys', () => {
  assert.deepEqual(matchFor('stance.vigilant-stance'), { type: 'talent', id: 'vigilant-stance', modality: 'stance' });
  assert.deepEqual(matchFor('talent.grv.flying-ace'), { type: 'talent', id: 'flying-ace', power: 'grv' });
  assert.throws(() => matchFor('talent.nope'), /No Handbook id/);
});

const item = (id, extra = {}) => ({ name: id, type: 'talent', pack: 'hb.talents', system: { id, power: null, modality: null }, ...extra });

test('the report lists missing ids with the closest pack id as a suggestion', () => {
  const map = { 'talent.wits-end': { type: 'talent', id: 'wits-end', verified: false }, 'talent.hardy': { type: 'talent', id: 'hardy', verified: true } };
  const report = buildReport(map, [item('wit-s-end'), item('hardy')]);
  assert.equal(report.checked, 2);
  assert.equal(report.found, 1);
  assert.equal(report.missing.length, 1);
  assert.equal(report.missing[0].feature, 'talent.wits-end');
  assert.equal(report.missing[0].suggestion?.id, 'wit-s-end');
  assert.deepEqual(report.unverified, ['talent.wits-end']);
  assert.deepEqual(report.unverifiedAndMissing, ['talent.wits-end']);
});

test('a missing id with nothing close has no suggestion, and power must match when given', () => {
  const map = { 'talent.abr.x': { type: 'talent', id: 'stormlight-reclamation', power: 'abr', verified: true } };
  const report = buildReport(map, [item('zzzzzzzzzzzzzzzzzzzzzzzzzzzz'), { ...item('stormlight-reclamation'), system: { id: 'stormlight-reclamation', power: 'adh' } }]);
  assert.equal(report.missing.length, 1);
  assert.equal(report.missing[0].suggestion?.id, 'stormlight-reclamation');
  const none = buildReport(map, [item('zzzzzzzzzzzzzzzzzzzzzzzzzzzz')]);
  assert.equal(none.missing[0].suggestion, null);
});

test('an id shared by several surges is ambiguous only when the entry has no power', () => {
  const shared = ['abr', 'adh'].map((power) => ({ ...item('stormlight-reclamation'), system: { id: 'stormlight-reclamation', power } }));
  const loose = buildReport({ a: { type: 'talent', id: 'stormlight-reclamation', verified: true } }, shared);
  assert.deepEqual(loose.ambiguous, [{ feature: 'a', count: 2, powers: ['abr', 'adh'] }]);
  const exact = buildReport({ a: { type: 'talent', id: 'stormlight-reclamation', power: 'abr', verified: true } }, shared);
  assert.deepEqual(exact.ambiguous, []);
  assert.equal(exact.found, 1);
});

test('matched items that carry effects with changes are listed', () => {
  const map = { 'talent.hardy': { type: 'talent', id: 'hardy', verified: true }, 'talent.mighty': { type: 'talent', id: 'mighty', verified: true } };
  const report = buildReport(map, [item('hardy', { effects: [{ changes: [{ key: 'x' }] }, { changes: [] }] }), item('mighty', { effects: [{ changes: [] }] })]);
  assert.deepEqual(report.withEffects, [{ feature: 'talent.hardy', item: 'hardy', pack: 'hb.talents', effects: 1 }]);
});

test('editDistance', () => {
  assert.equal(editDistance('kitten', 'sitting'), 3);
  assert.equal(editDistance('', 'abc'), 3);
});

test('the check skips ids that carry an order suffix and are matched by pattern', () => {
  const map = { 'goal.speak-the-first-ideal': { type: 'goal', id: 'speak-the-first-ideal', verified: true, pattern: true } };
  const report = buildReport(map, []);
  assert.equal(report.checked, 0);
  assert.deepEqual(report.missing, []);
});
