import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { changedPicks, eruditionBonuses, isEruditionSkill, planChangesAnything, planEruditionSync } from '../scripts/rules/scholar.js';
import { clearFeatures } from '../scripts/core/feature-store.js';
import { HOOK_ADAPTERS, registry } from '../scripts/core/registry.js';
import { syncErudition } from '../scripts/core/erudition.js';
import { contemplationHandler, deepContemplation, deepStudy, emotionalIntelligence, erudition, eruditionOwned, mindAndBody, reassignHandler } from '../scripts/features/talents/scholar/erudition.js';
import { uninstallGame } from './helpers/talents.js';
import { installWorld, worldActor } from './helpers/envoy.js';

test('the widening talents add up: Deep Study two skills and an expertise, the others one skill and a skill group', () => {
  assert.deepEqual(eruditionBonuses({}), { skills: 0, expertises: 0, groups: [] });
  assert.deepEqual(eruditionBonuses({ deepStudy: true }), { skills: 2, expertises: 1, groups: [] });
  assert.deepEqual(eruditionBonuses({ mindAndBody: true }), { skills: 1, expertises: 0, groups: ['phy'] });
  assert.deepEqual(eruditionBonuses({ deepStudy: true, mindAndBody: true, emotionalIntelligence: true }), { skills: 4, expertises: 1, groups: ['phy', 'spi'] });
});

test('a sync plan applies only the difference to what was already applied', () => {
  const desired = eruditionBonuses({ deepStudy: true, mindAndBody: true });
  const first = planEruditionSync(desired, null);
  assert.deepEqual(first, { skills: 3, expertises: 1, addGroups: ['phy'], removeGroups: [] });
  assert.equal(planChangesAnything(planEruditionSync(desired, desired)), false, 'running again changes nothing');
  const later = planEruditionSync(eruditionBonuses({ mindAndBody: true }), desired);
  assert.deepEqual(later, { skills: -2, expertises: -1, addGroups: [], removeGroups: [] });
  assert.deepEqual(planEruditionSync(eruditionBonuses({}), desired).removeGroups, ['phy']);
});

test('changed picks count a swapped skill once and a swapped expertise once', () => {
  const before = { skills: ['lor', 'ded'], expertises: [{ type: 'cultural', id: 'alethi' }] };
  assert.equal(changedPicks(before, before), 0);
  assert.equal(changedPicks(before, { skills: ['lor', 'sur'], expertises: before.expertises }), 1);
  assert.equal(changedPicks(before, { skills: ['sur', 'med'], expertises: [{ type: 'utility', id: 'diagnosis' }] }), 3);
});

test('an Erudition skill check passes when the skill is a pick or unknown', () => {
  assert.equal(isEruditionSkill('lor', ['lor']), true);
  assert.equal(isEruditionSkill('ath', ['lor']), false);
  assert.equal(isEruditionSkill(null, ['lor']), true);
});

let scholar;
let prompts;
let calls;

function setup(modes = {}) {
  clearFeatures();
  scholar = worldActor({ uuid: 'Actor.scholar', name: 'Scholar', talents: ['erudition', 'deep-study', 'mind-and-body', 'deep-contemplation'], flags: {} });
  scholar.getFlag = (scope, key) => (scope === 'cosmere-rpg' ? scholar.systemFlags?.[key] : key.split('.').reduce((o, k) => o?.[k], scholar.flags));
  scholar.systemFlags = { 'talent.erudition.skills.selected': ['lor'], 'talent.erudition.expertises.selected': [{ type: 'cultural', id: 'alethi' }] };
  installWorld([scholar], { modes });
  prompts = [];
  calls = [];
  registry.setContextBinder((ctx) => {
    ctx.prompt = (options) => prompts.push({ ...options, featureId: ctx.feature.id });
  });
  globalThis.cosmereRPG = {
    utils: {
      macros: {
        talents: {
          erudition: {
            modifySkillsCount: async (_actor, n) => calls.push(['skills', n]),
            modifyExpertisesCount: async (_actor, n) => calls.push(['expertises', n]),
            addSkillsAttributeGroup: async (_actor, g) => calls.push(['addGroup', g]),
            removeSkillsAttributeGroup: async (_actor, g) => calls.push(['removeGroup', g]),
            choose: async () => calls.push(['choose']),
          },
        },
      },
    },
  };
  for (const feature of [erudition, deepStudy, mindAndBody, emotionalIntelligence, deepContemplation]) registry.register(feature);
}

beforeEach(() => setup());
afterEach(() => {
  clearFeatures();
  registry.setContextBinder(() => {});
  delete globalThis.cosmereRPG;
  uninstallGame();
});

test('which widening talents apply to an actor, and none without Erudition', () => {
  assert.deepEqual(eruditionOwned(scholar), { deepStudy: true, mindAndBody: true, emotionalIntelligence: false });
  assert.equal(eruditionOwned(worldActor({ talents: ['deep-study'] })), null);
});

test('the sync calls the system functions with the difference once, and records it', async () => {
  const owned = eruditionOwned(scholar);
  const changed = await syncErudition(scholar, owned);
  assert.equal(changed, true);
  assert.deepEqual(calls, [['skills', 3], ['expertises', 1], ['addGroup', 'phy']]);
  assert.deepEqual(scholar.flags.erudition, { skills: 3, expertises: 1, groups: ['phy'] });
  calls.length = 0;
  assert.equal(await syncErudition(scholar, owned), false);
  assert.deepEqual(calls, []);
});

test('a long rest offers the Erudition dialog; a short rest does not', async () => {
  registry.dispatch('rest', [scholar, 'short']);
  assert.equal(prompts.length, 0);
  registry.dispatch('rest', [scholar, 'long']);
  assert.equal(prompts.length, 1);
  assert.equal(prompts[0].handler, 'talent.erudition.reassign');
  await new Promise((resolve) => setTimeout(resolve, 0));
});

test('the reassign card opens the system dialog', async () => {
  await reassignHandler.apply({ actor: scholar });
  assert.deepEqual(calls, [['choose']]);
  delete globalThis.cosmereRPG;
  await assert.rejects(() => reassignHandler.apply({ actor: scholar }), /NoApi/);
});

test('adding or removing an item is heard by an Erudition owner, only on the client that made the change', () => {
  const item = { parent: { documentName: 'Actor', ...scholar } };
  assert.deepEqual(HOOK_ADAPTERS.itemAdded.subjects([item, {}, 'u1']).length, 1);
  assert.deepEqual(HOOK_ADAPTERS.itemAdded.subjects([item, {}, 'other']), []);
  assert.deepEqual(HOOK_ADAPTERS.itemRemoved.subjects([{ parent: { documentName: 'Scene' } }, {}, 'u1']), []);
});

test('Deep Contemplation offers a check on use and refuses more reassigned picks than it allows', async () => {
  registry.dispatch('useItem', [{ actor: scholar, system: { id: 'deep-contemplation' } }, {}]);
  assert.equal(prompts.length, 1);
  const before = prompts[0].data.before;
  assert.deepEqual(before.skills, ['lor']);
  assert.deepEqual(await contemplationHandler.apply({ actor: scholar, data: { before } }), { changed: 0 });
  scholar.systemFlags['talent.erudition.skills.selected'] = ['sur'];
  assert.deepEqual(await contemplationHandler.apply({ actor: scholar, data: { before } }), { changed: 1 });
  scholar.systemFlags['talent.erudition.skills.selected'] = ['sur', 'med', 'ded'];
  scholar.systemFlags['talent.erudition.expertises.selected'] = [{ type: 'utility', id: 'diagnosis' }];
  await assert.rejects(() => contemplationHandler.apply({ actor: scholar, data: { before } }), /TooMany/);
  registry.dispatch('useItem', [{ actor: scholar, system: { id: 'other' } }, {}]);
  assert.equal(prompts.length, 1);
});
