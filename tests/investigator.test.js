import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { closeTheCaseMod, gathersEvidence, isCognitiveAttribute, sleuthMod } from '../scripts/rules/investigator.js';
import { clearFeatures } from '../scripts/core/feature-store.js';
import { registry } from '../scripts/core/registry.js';
import { opportunist } from '../scripts/features/talents/agent/opportunist.js';
import { hardy } from '../scripts/features/talents/agent/hardy.js';
import { closeTheCase, gatherEvidence, getEmTalking, sleuthsInstincts, watchfulEye } from '../scripts/features/talents/agent/investigator.js';
import { fakeActor, installGame, uninstallGame } from './helpers/talents.js';

const known = (list) => (target) => list.includes(target.uuid);
const guard = { uuid: 'Actor.guard', name: 'Guard' };
const thug = { uuid: 'Actor.thug', name: 'Thug' };

test('only Intellect and Willpower tests are cognitive', () => {
  assert.deepEqual(['int', 'wil', 'str', 'awa', 'pre', 'spd', null].map(isCognitiveAttribute), [true, true, false, false, false, false, false]);
});

test("Sleuth's Instincts needs a cognitive test and every target's motivation known", () => {
  assert.deepEqual(sleuthMod({ attributeId: 'int', targets: [guard] }, known(['Actor.guard']), 'S'), { advantage: true, label: 'S' });
  assert.equal(sleuthMod({ attributeId: 'int', targets: [guard, thug] }, known(['Actor.guard']), 'S'), null);
  assert.equal(sleuthMod({ attributeId: 'pre', targets: [guard] }, known(['Actor.guard']), 'S'), null);
  assert.equal(sleuthMod({ attributeId: 'int', targets: [] }, known([]), 'S'), null);
});

test('Close the Case has advantage with a known motivation, disadvantage without, and judges one target only', () => {
  assert.deepEqual(closeTheCaseMod({ targets: [guard] }, known(['Actor.guard']), 'C'), { advantage: true, label: 'C' });
  assert.deepEqual(closeTheCaseMod({ targets: [guard] }, known([]), 'C'), { disadvantage: true, label: 'C' });
  assert.equal(closeTheCaseMod({ targets: [guard, thug] }, known([]), 'C'), null);
  assert.equal(closeTheCaseMod({ targets: [] }, known([]), 'C'), null);
});

test('Gather Evidence needs a successful cognitive test against another character', () => {
  const base = { attributeId: 'wil', outcome: 'hit', actorUuid: 'Actor.kal', targetUuid: 'Actor.guard' };
  assert.equal(gathersEvidence(base), true);
  assert.equal(gathersEvidence({ ...base, outcome: 'miss' }), false);
  assert.equal(gathersEvidence({ ...base, attributeId: 'str' }), false);
  assert.equal(gathersEvidence({ ...base, targetUuid: 'Actor.kal' }), false);
  assert.equal(gathersEvidence({ ...base, targetUuid: undefined }), false);
});

/* --- The features --- */

let spy;
let ally;
let prompts;

beforeEach(() => {
  clearFeatures();
  spy = fakeActor({ talents: ['opportunist', 'watchful-eye', 'get-em-talking', 'sleuths-instincts', 'close-the-case', 'gather-evidence', 'hardy'] });
  ally = fakeActor({ uuid: 'Actor.ally', name: 'Ally' });
  installGame({ actors: [spy, ally, guard] });
  globalThis.Hooks = { on() {} };
  prompts = [];
  registry.setContextBinder((ctx) => {
    ctx.prompt = (options) => prompts.push(options);
  });
  for (const feature of [opportunist, watchfulEye, getEmTalking, sleuthsInstincts, closeTheCase, gatherEvidence, hardy]) registry.register(feature);
});
afterEach(() => {
  clearFeatures();
  registry.setContextBinder(() => {});
  uninstallGame();
});

const mods = (test) => registry.collect('rollMods', spy, test).map((c) => c.modifier);

test("Sleuth's Instincts reads the motivation marker on the roller", () => {
  const test = { attributeId: 'int', targets: [guard], item: { system: { id: 'use-a-skill' } } };
  assert.deepEqual(mods(test), []);
  spy.flags.markers = { 'motivation-known': [{ target: 'Actor.guard', scope: 'scene' }] };
  assert.deepEqual(mods(test).map((m) => m.advantage), [true]);
});

test('Close the Case only touches its own action', () => {
  const own = { attributeId: 'int', targets: [guard], item: { system: { id: 'close-the-case' } } };
  assert.deepEqual(mods(own).map((m) => Object.keys(m).find((k) => k !== 'label')), ['disadvantage']);
  spy.flags.markers = { 'motivation-known': [{ target: 'Actor.guard', scope: 'scene' }] };
  assert.deepEqual(mods(own).map((m) => Object.keys(m).find((k) => k !== 'label')), ['advantage', 'advantage']);
  assert.deepEqual(mods({ ...own, item: { system: { id: 'strike' } } }).length, 1);
});

test("Get 'Em Talking offers the marker after a hit, once, and only for its own action", () => {
  const payload = { attacker: spy, target: guard, outcome: 'hit', item: { system: { id: 'get-em-talking' } }, message: { id: 'm1' } };
  registry.dispatch('attackResolved', [payload]);
  assert.equal(prompts.length, 1);
  assert.equal(prompts[0].handler, 'talent.get-em-talking.mark');
  assert.deepEqual(prompts[0].data, { targetUuid: 'Actor.guard' });
  registry.dispatch('attackResolved', [payload]);
  assert.equal(prompts.length, 1);
  registry.dispatch('attackResolved', [{ ...payload, message: { id: 'm2' }, outcome: 'miss' }]);
  registry.dispatch('attackResolved', [{ ...payload, message: { id: 'm3' }, item: { system: { id: 'strike' } } }]);
  assert.equal(prompts.length, 1);
});

test('Gather Evidence offers Focused after a successful cognitive test, once per test', () => {
  const payload = { attacker: spy, target: guard, outcome: 'hit', attributeId: 'int', message: { id: 'g1' } };
  registry.dispatch('testResolved', [payload]);
  registry.dispatch('testResolved', [{ ...payload, target: thug }]);
  assert.equal(prompts.length, 1);
  assert.equal(prompts[0].handler, 'talent.gather-evidence.focus');
  registry.dispatch('testResolved', [{ ...payload, message: { id: 'g2' }, outcome: 'miss' }]);
  registry.dispatch('testResolved', [{ ...payload, message: { id: 'g3' }, attributeId: 'str' }]);
  assert.equal(prompts.length, 1);
});

test("Watchful Eye offers the reroll on an ally's die when the ally is in range, and uses the same round use", async () => {
  const token = (disposition) => ({ document: { disposition }, center: { x: 0, y: 0 } });
  spy.getActiveTokens = () => [token(1)];
  ally.getActiveTokens = () => [token(1)];
  globalThis.canvas = { grid: { measurePath: () => ({ distance: 15 }) } };
  try {
    const ctx = { message: {}, rollIndex: 0, face: 1, state: null, roller: ally, handle: {} };
    const offered = registry.collect('plotDieActions', spy, ctx).map((c) => c.modifier.id);
    assert.deepEqual(offered, ['watchful-eye.reroll']);

    globalThis.canvas = { grid: { measurePath: () => ({ distance: 25 }) } };
    assert.deepEqual(registry.collect('plotDieActions', spy, ctx), []);

    globalThis.canvas = { grid: { measurePath: () => ({ distance: 15 }) } };
    ally.getActiveTokens = () => [token(-1)];
    assert.deepEqual(registry.collect('plotDieActions', spy, ctx), []);
    ally.getActiveTokens = () => [token(1)];

    const rerolls = [];
    const [{ modifier }] = registry.collect('plotDieActions', spy, ctx);
    await modifier.run({ reroll: async (o) => rerolls.push(o) });
    assert.deepEqual(rerolls, [{ by: spy.uuid }]);
    assert.deepEqual(spy.flags.uses.opportunist, { scope: 'round', count: 1 });
    assert.deepEqual(registry.collect('plotDieActions', spy, ctx), []);
  } finally {
    delete globalThis.canvas;
  }
});

test('Watchful Eye does nothing for the character\'s own die (Opportunist covers it)', () => {
  const ctx = { message: {}, rollIndex: 0, face: 1, state: null, roller: spy, handle: {} };
  assert.deepEqual(registry.collect('plotDieActions', spy, ctx).map((c) => c.modifier.id), ['opportunist.reroll']);
});

test('Hardy adds the level to maximum health, unless the Handbook item already does', () => {
  const [{ specs }] = registry.effectsFor(spy).filter((e) => e.feature.id === 'talent.hardy');
  assert.equal(specs.length, 1);
  assert.deepEqual(specs[0].changes, [{ key: 'system.resources.hea.max.bonus', mode: 2, value: '6' }]);

  spy.items.find((i) => i.system.id === 'hardy').effects = [{ transfer: true, changes: [{ key: 'system.resources.hea.max.bonus', mode: 2, value: '6' }] }];
  const [{ specs: covered }] = registry.effectsFor(spy).filter((e) => e.feature.id === 'talent.hardy');
  assert.deepEqual(covered, []);

  spy.system.level = undefined;
  spy.items.find((i) => i.system.id === 'hardy').effects = [];
  assert.deepEqual(registry.effectsFor(spy).find((e) => e.feature.id === 'talent.hardy').specs, []);
});
