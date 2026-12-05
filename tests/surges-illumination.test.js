import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { defenseTypeFor } from '../scripts/rules/attack-outcome.js';
import { clearFeatures } from '../scripts/core/feature-store.js';
import { registry } from '../scripts/core/registry.js';
import { hasMarker } from '../scripts/core/markers.js';
import { _testing } from '../scripts/core/attack-outcome.js';
import {
  disorientingFlash,
  distractingIllusion,
  distractingIllusionTarget,
  flashHandler,
  ILLUSION_MARKER,
  illusionHandler,
  painfulTruth,
  spiritualHandler,
  spiritualIllumination,
  truthHandler,
} from '../scripts/features/surges/illumination/illumination.js';
import { card, resolved, setupDustbringer, teardownDustbringer } from './helpers/dustbringer.js';
import { uninstallGame } from './helpers/talents.js';

let dust;
let enemy;
let ally;
let prompts;

beforeEach(() => {
  clearFeatures();
  ({ dust, enemy, ally, prompts } = setupDustbringer([disorientingFlash, distractingIllusion, distractingIllusionTarget, painfulTruth, spiritualIllumination]));
  for (const id of ['disorienting-flash', 'distracting-illusion', 'painful-truth', 'spiritual-illumination']) dust.items.push({ type: 'talent', name: id, system: { id, power: 'ill' }, effects: [], actor: dust });
  dust.system.skills.ill = { rank: 3 };
});
afterEach(() => {
  clearFeatures();
  teardownDustbringer();
  uninstallGame();
});

const talent = (id) => dust.items.find((item) => item.system.id === id);
const asTest = (id, outcome, message, target = enemy) => ({ attacker: dust, target, outcome, item: talent(id), message });

test('Disorienting Flash tests Cognitive defense and Painful Truth Spiritual defense', () => {
  assert.equal(defenseTypeFor(undefined, 'disorienting-flash'), 'cog');
  assert.equal(defenseTypeFor(undefined, 'painful-truth'), 'spi');
});

test('Disorienting Flash offers Disoriented per target that was hit', async () => {
  registry.dispatch('testResolved', [asTest('disorienting-flash', 'hit', card('f1', ''))]);
  registry.dispatch('testResolved', [asTest('disorienting-flash', 'hit', card('f1', ''))]);
  registry.dispatch('testResolved', [asTest('disorienting-flash', 'hit', card('f1', ''), ally)]);
  registry.dispatch('testResolved', [asTest('disorienting-flash', 'miss', card('f2', ''))]);
  registry.dispatch('testResolved', [resolved(dust, enemy, 'hit', 'strike', card('f3', ''))]);
  const mine = prompts.filter((p) => p.featureId === 'talent.ill.disorienting-flash');
  assert.deepEqual(mine.map((p) => p.data.targetUuid), ['Actor.enemy', 'Actor.ally']);
  const out = await flashHandler.apply({ data: { targetUuid: 'Actor.enemy' } });
  assert.deepEqual(out.added, ['disoriented']);
  assert.equal(enemy.statuses.has('disoriented'), true);
  await flashHandler.undo({ undoData: out });
  assert.equal(enemy.statuses.has('disoriented'), false);
});

test('Painful Truth offers Slowed on a hit and notes the focus choice', async () => {
  registry.dispatch('testResolved', [asTest('painful-truth', 'hit', card('p1', ''))]);
  const mine = prompts.filter((p) => p.featureId === 'talent.ill.painful-truth');
  assert.equal(mine.length, 1);
  assert.match(mine[0].summary, /"focus":3/);
  const out = await truthHandler.apply({ actor: dust, data: { targetUuid: 'Actor.enemy', messageUuid: null } });
  assert.deepEqual(out.added, ['slowed']);
  assert.equal(enemy.statuses.has('slowed'), true);
  await truthHandler.undo({ undoData: out });
  assert.equal(enemy.statuses.has('slowed'), false);
});

test('Spiritual Illumination gives the targeted ally Determined and Focused, or fails without a target', async () => {
  registry.dispatch('useItem', [talent('spiritual-illumination'), {}]);
  assert.equal(prompts.filter((p) => p.featureId === 'talent.ill.spiritual-illumination').length, 1);
  await assert.rejects(() => spiritualHandler.apply({ actor: dust }), /NoTarget/);
  globalThis.game.user.targets = new Set([{ actor: ally }]);
  const out = await spiritualHandler.apply({ actor: dust });
  assert.deepEqual(out.added, ['determined', 'focused']);
  assert.equal(ally.statuses.has('determined') && ally.statuses.has('focused'), true);
  await spiritualHandler.undo({ undoData: out });
  assert.equal(ally.statuses.has('determined') || ally.statuses.has('focused'), false);
});

test('Distracting Illusion marks the target, gives attackers a disadvantage and flags grazes, until it is undone', async () => {
  const against = (actor) => registry.collect('targetRollMods', actor, { isAttack: true, attacker: enemy, target: actor }).map((m) => m.modifier.disadvantage);
  registry.dispatch('useItem', [talent('distracting-illusion'), {}]);
  assert.equal(prompts.filter((p) => p.featureId === 'talent.ill.distracting-illusion').length, 1);
  assert.deepEqual(against(ally), []);
  globalThis.game.user.targets = new Set([{ actor: ally }]);
  const out = await illusionHandler.apply({ actor: dust });
  assert.equal(out.subjectUuid, 'Actor.ally');
  assert.equal(hasMarker(ally, ILLUSION_MARKER, ally), true);
  assert.deepEqual(against(ally), [1]);
  assert.deepEqual(against(dust), []);
  assert.deepEqual(registry.collect('targetRollMods', ally, { isAttack: false }).length, 0, 'attacks only');
  const warnings = [];
  globalThis.ui.notifications.warn = (m) => warnings.push(m);
  registry.dispatch('attackResolvedAsTarget', [resolved(enemy, ally, 'graze', 'strike', card('g1', '1d6'))]);
  assert.equal(warnings.length, 1);
  registry.dispatch('attackResolvedAsTarget', [resolved(enemy, ally, 'hit', 'strike', card('g2', '1d6'))]);
  assert.equal(warnings.length, 1);
  await illusionHandler.undo({ undoData: out });
  assert.deepEqual(against(ally), []);
});

test('Distracting Illusion without a target protects the user, and a miss ends it', async () => {
  await illusionHandler.apply({ actor: dust });
  assert.equal(hasMarker(dust, ILLUSION_MARKER, dust), true);
  assert.equal(_testing.missMarkerKinds.has(ILLUSION_MARKER), true);
  await _testing.clearMissMarkers(dust);
  assert.equal(hasMarker(dust, ILLUSION_MARKER, dust), false);
});
