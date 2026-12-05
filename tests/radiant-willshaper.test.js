import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { COHESION_BONUS, COHESION_MARKER, cohesionTargets } from '../scripts/rules/willshaper.js';
import { clearFeatures } from '../scripts/core/feature-store.js';
import { registry } from '../scripts/core/registry.js';
import { hasMarker } from '../scripts/core/markers.js';
import { guardHandler, rallyHandler, spiritualCohesion } from '../scripts/features/radiant/willshaper/spiritual-cohesion.js';
import { setupDustbringer, teardownDustbringer } from './helpers/dustbringer.js';
import { uninstallGame } from './helpers/talents.js';

test('Spiritual Cohesion reaches as many allies as the Ideal spoken, at least one', () => {
  assert.deepEqual([0, 1, 2, 4].map(cohesionTargets), [1, 1, 2, 4]);
  assert.equal(COHESION_BONUS, 2);
});

let dust;
let ally;
let prompts;
let answers;

beforeEach(() => {
  clearFeatures();
  ({ dust, ally, prompts, answers } = setupDustbringer([spiritualCohesion]));
  dust.items.push({ type: 'talent', name: 'spiritual-cohesion', system: { id: 'spiritual-cohesion' }, effects: [], actor: dust });
  dust.items.push({ type: 'goal', name: 'g', system: { id: 'speak-the-second-ideal-willshaper', level: 3 }, effects: [], actor: dust });
});
afterEach(() => {
  clearFeatures();
  teardownDustbringer();
  uninstallGame();
});

test('using the talent action offers the rally, other actions do not', () => {
  registry.dispatch('useItem', [{ actor: dust, type: 'talent', system: { id: 'spiritual-cohesion' } }, {}]);
  registry.dispatch('useItem', [{ actor: dust, type: 'action', system: { id: 'aid' } }, {}]);
  assert.equal(prompts.filter((p) => p.handler === 'talent.spiritual-cohesion.rally').length, 1);
});

test('the rally makes the chosen allies Determined and marks them, once per scene', async () => {
  answers.push(['Actor.ally']);
  const out = await rallyHandler.apply({ actor: dust, data: {} });
  assert.equal(out.rallied.length, 1);
  assert.equal(ally.statuses.has('determined'), true);
  assert.equal(hasMarker(ally, COHESION_MARKER, dust), true);
  await rallyHandler.undo({ actor: dust, data: {}, undoData: out });
  assert.equal(ally.statuses.has('determined'), false);
  assert.equal(hasMarker(ally, COHESION_MARKER, dust), false);
});

test('a marked ally using Determined is offered the defense bonus, once', async () => {
  answers.push(['Actor.ally']);
  await rallyHandler.apply({ actor: dust, data: {} });
  const payload = { user: ally, message: { id: 'm1' }, candidates: [dust] };
  registry.dispatch('determinedUsed', [payload]);
  registry.dispatch('determinedUsed', [payload]);
  const mine = prompts.filter((p) => p.handler === 'talent.spiritual-cohesion.guard');
  assert.equal(mine.length, 1);
  assert.deepEqual(mine[0].data, { allyUuid: 'Actor.ally' });
});

test('an unmarked ally using Determined is not offered the bonus', () => {
  registry.dispatch('determinedUsed', [{ user: ally, message: { id: 'm2' }, candidates: [dust] }]);
  assert.equal(prompts.filter((p) => p.handler === 'talent.spiritual-cohesion.guard').length, 0);
});

test('the guard adds +2 Cognitive and Spiritual defense, spends the marker, and undo restores it', async () => {
  answers.push(['Actor.ally']);
  await rallyHandler.apply({ actor: dust, data: {} });
  const out = await guardHandler.apply({ actor: dust, data: { allyUuid: 'Actor.ally' } });
  const effect = ally.effects.find((e) => e.flags?.['sargas-cosmere-automations']?.effect?.feature === 'talent.spiritual-cohesion');
  assert.deepEqual(effect.changes.map((c) => [c.key, c.value]), [['system.defenses.cog.bonus', '2'], ['system.defenses.spi.bonus', '2']]);
  assert.equal(hasMarker(ally, COHESION_MARKER, dust), false);
  await guardHandler.undo({ actor: dust, data: {}, undoData: out });
  assert.equal(ally.effects.some((e) => e.flags?.['sargas-cosmere-automations']?.effect?.feature === 'talent.spiritual-cohesion'), false);
  assert.equal(hasMarker(ally, COHESION_MARKER, dust), true);
});
