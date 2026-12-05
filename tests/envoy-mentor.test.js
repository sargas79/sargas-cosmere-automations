import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { GAIN_ADVANTAGE_IDS, GUIDED_ADVANTAGE, rallyHeal } from '../scripts/rules/envoy.js';
import { clearFeatures } from '../scripts/core/feature-store.js';
import { registry } from '../scripts/core/registry.js';
import { hasMarker } from '../scripts/core/markers.js';
import { rousingHandler, rousingPresence } from '../scripts/features/talents/envoy/rousing-presence.js';
import { guidedAdvantage, guidingHandler, guidingOration, instillConfidence, lessonsHandler, lessonsInPatience, practicalDemonstration, rallyingHandler, rallyingShout, soundAdvice } from '../scripts/features/talents/envoy/mentor.js';
import { mighty } from '../scripts/features/talents/agent/spy.js';
import { giveStatus, installWorld, worldActor } from './helpers/envoy.js';
import { uninstallGame } from './helpers/talents.js';

test('Rallying Shout heals the recovery die plus Leadership ranks', () => {
  assert.equal(rallyHeal(4, 3), 7);
  assert.equal(rallyHeal(0, 3), 3);
  assert.equal(rallyHeal(-1, -2), 0);
  assert.ok(GAIN_ADVANTAGE_IDS.includes('gain_advantage'), 'the system writes the action id with an underscore');
});

const token = (x, disposition) => ({ center: { x, y: 0 }, document: { disposition } });

let envoy;
let ally;
let far;
let enemy;
let prompts;

const TALENTS = ['rousing-presence', 'instill-confidence', 'lessons-in-patience', 'rallying-shout', 'practical-demonstration', 'sound-advice', 'guiding-oration'];

beforeEach(() => {
  clearFeatures();
  envoy = worldActor({ uuid: 'Actor.envoy', name: 'Envoy', talents: TALENTS, tokens: [token(0, 1)], system: { skills: { lea: { rank: 3 } }, resources: { foc: { value: 5, max: { value: 8 } } } } });
  ally = worldActor({ uuid: 'Actor.ally', name: 'Ally', tokens: [token(5, 1)], system: { recovery: { die: { value: 'd6' } }, resources: { hea: { value: 0 }, foc: { value: 1, max: { value: 6 } } } } });
  far = worldActor({ uuid: 'Actor.far', name: 'Far', tokens: [token(30, 1)], system: { resources: { foc: { value: 0, max: { value: 6 } } } } });
  enemy = worldActor({ uuid: 'Actor.enemy', name: 'Enemy', type: 'adversary', tokens: [token(3, -1)] });
  installWorld([envoy, ally, far, enemy]);
  globalThis.game.combat = [...globalThis.game.combats][0];
  globalThis.game.combat.combatants.forEach((c, i) => (c.id = `c${i}`));
  globalThis.game.combats = [globalThis.game.combat];
  globalThis.canvas = {
    scene: { tokens: [{ actor: envoy }, { actor: ally }, { actor: far }, { actor: enemy }] },
    grid: { measurePath: ([a, b]) => ({ distance: Math.abs(a.x - b.x) }) },
  };
  prompts = [];
  registry.setContextBinder((ctx) => {
    ctx.prompt = (options) => prompts.push({ ...options, featureId: ctx.feature.id });
  });
  for (const feature of [rousingPresence, instillConfidence, lessonsInPatience, rallyingShout, practicalDemonstration, soundAdvice, guidingOration, guidedAdvantage, mighty]) registry.register(feature);
});
afterEach(() => {
  clearFeatures();
  registry.setContextBinder(() => {});
  delete globalThis.canvas;
  delete globalThis.Roll;
  delete globalThis.ChatMessage;
  uninstallGame();
});

const rousing = (targets) => ({ actor: envoy, targets, condition: 'determined', source: 'use' });

test('Lessons in Patience gives each Rousing Presence target 1 focus', async () => {
  registry.dispatch('rousingPresence', [rousing([ally, far])]);
  const card = prompts.find((p) => p.handler === 'talent.lessons-in-patience.recover');
  assert.deepEqual(card.data, { targetUuids: ['Actor.ally', 'Actor.far'] });
  await lessonsHandler.apply({ actor: envoy, data: card.data });
  assert.equal(ally.system.resources.foc.value, 2);
  assert.equal(far.system.resources.foc.value, 1);
});

test('Rallying Shout is offered only for Unconscious targets', () => {
  registry.dispatch('rousingPresence', [rousing([ally])]);
  assert.equal(prompts.some((p) => p.handler === 'talent.rallying-shout.revive'), false);
  giveStatus(ally, 'unconscious');
  registry.dispatch('rousingPresence', [rousing([ally, far])]);
  assert.deepEqual(prompts.find((p) => p.handler === 'talent.rallying-shout.revive').data, { targetUuids: ['Actor.ally'] });
});

test('Rallying Shout wakes an ally and, at 0 health, heals the recovery die plus Leadership ranks', async () => {
  globalThis.Roll = { create: (formula) => ({ formula, total: 4, evaluate: async () => {}, toMessage: async () => {} }) };
  globalThis.ChatMessage = { getSpeaker: () => ({}) };
  giveStatus(ally, 'unconscious');
  const out = await rallyingHandler.apply({ actor: envoy, data: { targetUuids: ['Actor.ally'] } });
  assert.equal(ally.statuses.has('unconscious'), false);
  assert.deepEqual(ally.healed, [{ amount: 7, type: 'heal' }]);
  assert.deepEqual(out.healed, [{ uuid: 'Actor.ally', amount: 7 }]);
});

test('Rallying Shout only wakes an ally who still has health', async () => {
  giveStatus(ally, 'unconscious');
  ally.system.resources.hea.value = 3;
  await rallyingHandler.apply({ actor: envoy, data: { targetUuids: ['Actor.ally'] } });
  assert.equal(ally.statuses.has('unconscious'), false);
  assert.deepEqual(ally.healed, []);
});

const hit = (item, extra = {}) => ({ attacker: envoy, target: enemy, outcome: 'hit', item, message: { id: 'm1' }, ...extra });

test('Practical Demonstration is offered after a hit or a successful Gain Advantage, once per card, with no target fixed', () => {
  registry.dispatch('attackResolved', [hit({ type: 'action', system: { id: 'strike' } })]);
  registry.dispatch('attackResolved', [hit({ type: 'action', system: { id: 'strike' } })]);
  registry.dispatch('attackResolved', [hit({ type: 'action', system: { id: 'strike' } }, { outcome: 'miss', message: { id: 'm2' } })]);
  registry.dispatch('testResolved', [hit({ system: { id: 'gain_advantage' } }, { message: { id: 'm3' } })]);
  registry.dispatch('testResolved', [hit({ system: { id: 'use-a-skill' } }, { message: { id: 'm4' } })]);
  const cards = prompts.filter((p) => p.featureId === 'talent.practical-demonstration');
  assert.equal(cards.length, 2);
  assert.deepEqual(cards[0].data, { targetUuids: [], cost: 0, source: 'practical-demonstration' });
});

test('Practical Demonstration applies without charging focus', async () => {
  // Instill Confidence is on too, so the player is asked for the ally and then for the condition.
  globalThis.foundry.applications = { api: { DialogV2: { prompt: async ({ content }) => (content.includes('sargas-ca-pick') ? ['Actor.ally'] : 'determined') } } };
  await rousingHandler.apply({ actor: envoy, data: { targetUuids: [], cost: 0, source: 'practical-demonstration' } });
  assert.equal(ally.statuses.has('determined'), true);
  assert.equal(envoy.system.resources.foc.value, 5);
});

const allyTest = (outcome, extra = {}) => {
  const buttons = [];
  registry.dispatch('allyTest', [{ actor: envoy, roller: ally, message: { id: 'm1' }, outcome, addButton: (spec) => buttons.push(spec), ...extra }]);
  return buttons;
};

test('Sound Advice puts a button on an ally test that may have failed, and the button offers Rousing Presence for 1 focus', () => {
  const [button] = allyTest('failure');
  assert.equal(button.id, 'sound-advice');
  assert.equal(allyTest('unknown').length, 1);
  assert.equal(allyTest('success').length, 0);
  button.run();
  assert.equal(prompts[0].handler, 'talent.rousing-presence.apply');
  assert.deepEqual(prompts[0].data, { targetUuids: ['Actor.ally'], cost: 1, source: 'sound-advice' });
});

test('Sound Advice needs 1 focus to be offered', () => {
  envoy.system.resources.foc.value = 0;
  assert.equal(allyTest('failure').length, 0);
});

test('Guiding Oration is offered after a successful Gain Advantage only', () => {
  registry.dispatch('testResolved', [hit({ system: { id: 'gain_advantage' } })]);
  registry.dispatch('testResolved', [hit({ system: { id: 'gain_advantage' } }, { outcome: 'miss', message: { id: 'm2' } })]);
  registry.dispatch('testResolved', [hit({ system: { id: 'something-else' } }, { message: { id: 'm3' } })]);
  const cards = prompts.filter((p) => p.handler === 'talent.guiding-oration.guide');
  assert.equal(cards.length, 1);
  assert.deepEqual(cards[0].data, { targetUuid: 'Actor.enemy' });
});

test('the guided ally gets one advantage against the target and the first test against it spends the marker', async () => {
  let offered;
  globalThis.foundry.applications = {
    api: {
      DialogV2: {
        prompt: async ({ content }) => {
          offered = content;
          return 'Actor.ally';
        },
      },
    },
  };
  const out = await guidingHandler.apply({ actor: envoy, data: { targetUuid: 'Actor.enemy' } });
  assert.ok(offered.includes('Actor.ally') && !offered.includes('Actor.far'), 'only allies within 10 feet of the target');
  assert.equal(out.allyUuid, 'Actor.ally');
  assert.equal(hasMarker(ally, GUIDED_ADVANTAGE, enemy), true);
  assert.deepEqual(ally.flags.markers[GUIDED_ADVANTAGE][0].expires, { kind: 'turnEnd', round: 1 });

  const mods = (targets) => registry.collect('rollMods', ally, { targets, context: 'Skill' }).map((m) => m.modifier.advantage);
  assert.deepEqual(mods([enemy]), [true]);
  assert.deepEqual(mods([far]), []);
  assert.deepEqual(mods([]), []);
  assert.deepEqual(registry.collect('rollMods', far, { targets: [enemy] }), [], 'an unmarked character gets nothing');

  registry.dispatch('testResolved', [{ attacker: ally, target: enemy, outcome: 'miss', item: { system: { id: 'x' } }, message: { id: 'm9' } }]);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(hasMarker(ally, GUIDED_ADVANTAGE, enemy), false);
  assert.deepEqual(mods([enemy]), []);
});

test('Guiding Oration undo removes the marker, and no ally in reach says so', async () => {
  globalThis.foundry.applications = { api: { DialogV2: { prompt: async () => 'Actor.ally' } } };
  const out = await guidingHandler.apply({ actor: envoy, data: { targetUuid: 'Actor.enemy' } });
  await guidingHandler.undo({ data: { targetUuid: 'Actor.enemy' }, undoData: out });
  assert.equal(hasMarker(ally, GUIDED_ADVANTAGE, enemy), false);
  ally.getActiveTokens = () => [token(50, 1)];
  const none = await guidingHandler.apply({ actor: envoy, data: { targetUuid: 'Actor.enemy' } });
  assert.deepEqual(none, {});
});

test('Mighty, shared from the Agent path, is a registered weapon-hit feature for the Envoy too', () => {
  envoy.items.push({ type: 'talent', system: { id: 'mighty' }, effects: [] });
  assert.equal(registry.get('talent.mighty').match.id, 'mighty');
  assert.equal(registry.isActive(registry.get('talent.mighty')), true);
});
