import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { BRINK_COST, isProgressionDiceItem, surgeFaces, swiftFaces } from '../scripts/rules/edgedancer.js';
import { clearFeatures } from '../scripts/core/feature-store.js';
import { registry } from '../scripts/core/registry.js';
import { currentInvestiture } from '../scripts/core/investiture.js';
import { brinkHandler, fromTheBrink, injuryRegrowth, injuryRegrowthHandler, regrowable, reliableDice, reliableProgression, swiftInjuryBonus, swiftRegenerate, swiftRegeneration } from '../scripts/features/surges/progression/progression.js';
import { installWorld, worldActor } from './helpers/envoy.js';
import { uninstallGame } from './helpers/talents.js';

test('the surge die follows the ranks, and Swift Regeneration starts at 2 ranks', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(surgeFaces), [null, 4, 6, 8, 10, 12]);
  assert.deepEqual([1, 2, 3].map(swiftFaces), [null, 6, 8]);
  assert.equal(BRINK_COST, 3);
});

test('items that roll Progression dice are told by power or id', () => {
  assert.equal(isProgressionDiceItem({ power: 'prg' }), true);
  assert.equal(isProgressionDiceItem({ id: 'overgrowth' }), true);
  assert.equal(isProgressionDiceItem({ id: 'strike' }), false);
  assert.equal(isProgressionDiceItem(null), false);
});

class Term {
  constructor(data) {
    Object.assign(this, data);
  }
}

/** A tiny stand-in for Roll that parses `1d6 + 2` into terms. */
class FakeRoll {
  constructor(formula) {
    this.options = {};
    this.terms = String(formula)
      .split(/\s*([+-])\s*/)
      .map((part) => {
        const die = /^(\d+)d(\d+)$/.exec(part);
        if (die) return new Term({ number: Number(die[1]), faces: Number(die[2]) });
        if (part === '+' || part === '-') return new Term({ operator: part });
        return new Term({ number: Number(part) });
      });
    this.resetFormula();
  }
  resetFormula() {
    this.formula = this.terms.map((term) => (term.operator ?? (term.faces ? `${term.number}d${term.faces}` : String(term.number)))).join(' ');
  }
}

let dancer;
let patient;
let prompts;
let answers;
let docs;

const injury = (uuid, type, owner) => {
  const item = {
    type: 'injury',
    uuid,
    name: uuid,
    documentName: 'Item',
    deleted: false,
    system: { type, duration: { remaining: null } },
    canUserModify: () => true,
    async delete() {
      item.deleted = true;
    },
  };
  docs.set(uuid, item);
  owner.items.push(item);
  return item;
};

beforeEach(() => {
  clearFeatures();
  docs = new Map();
  dancer = worldActor({
    uuid: 'Actor.dancer',
    name: 'Dancer',
    talents: ['from-the-brink', 'injury-regrowth', 'reliable-progression', 'swift-regeneration'],
    system: { tier: 2, skills: { prg: { rank: 3 } }, resources: { inv: { value: 4, max: { value: 6 } }, hea: { value: 10 } } },
  });
  for (const item of dancer.items) item.system.power = 'prg';
  dancer.getSkillMod = (key) => ({ prg: 5 })[key] ?? 0;
  patient = worldActor({ uuid: 'Actor.patient', name: 'Patient', system: { resources: { hea: { value: 3 } } } });
  installWorld([dancer, patient]);
  const byUuid = globalThis.fromUuid;
  globalThis.fromUuid = async (uuid) => docs.get(uuid) ?? byUuid(uuid);
  globalThis.CONFIG.statusEffects.push({ id: 'dead', name: 'dead', img: '' });
  globalThis.Roll = FakeRoll;
  globalThis.foundry = { ...globalThis.foundry, dice: { terms: { OperatorTerm: Term, NumericTerm: Term } }, applications: { api: { DialogV2: { prompt: async () => answers.shift() } } } };
  globalThis.game.user.targets = new Set();
  prompts = [];
  answers = [];
  registry.setContextBinder((ctx) => {
    ctx.prompt = (options) => prompts.push({ ...options, featureId: ctx.feature.id });
  });
  for (const feature of [fromTheBrink, injuryRegrowth, reliableProgression, swiftRegeneration]) registry.register(feature);
});
afterEach(() => {
  clearFeatures();
  registry.setContextBinder(() => {});
  delete globalThis.Roll;
  uninstallGame();
});

const target = (...actors) => (globalThis.game.user.targets = new Set(actors.map((actor) => ({ actor }))));
const talent = (id) => ({ actor: dancer, type: 'talent', system: { id } });

test('using From the Brink or Injury Regrowth raises their prompt, once, for the talent only', () => {
  registry.dispatch('useItem', [talent('from-the-brink'), {}]);
  registry.dispatch('useItem', [talent('injury-regrowth'), {}]);
  registry.dispatch('useItem', [talent('something-else'), {}]);
  assert.deepEqual(prompts.map((p) => p.handler), ['talent.prg.from-the-brink.revive', 'talent.prg.injury-regrowth.heal']);
});

test('From the Brink pays 3 Investiture, removes the death mark and leaves the target Unconscious at 0 health', async () => {
  target(patient);
  patient.statuses.add('dead');
  const out = await brinkHandler.apply({ actor: dancer });
  assert.equal(currentInvestiture(dancer), 1);
  assert.equal(patient.statuses.has('dead'), false);
  assert.equal(patient.statuses.has('unconscious'), true);
  assert.equal(patient.system.resources.hea.value, 0);
  assert.deepEqual(out.marks, ['dead']);
  await brinkHandler.undo({ actor: dancer, undoData: out });
  assert.equal(currentInvestiture(dancer), 4);
  assert.equal(patient.statuses.has('dead'), true);
  assert.equal(patient.statuses.has('unconscious'), false);
  assert.equal(patient.system.resources.hea.value, 3);
});

test('From the Brink needs another character targeted and the Investiture', async () => {
  await assert.rejects(() => brinkHandler.apply({ actor: dancer }), /NeedTarget/);
  target(patient);
  dancer.system.resources.inv.value = 2;
  await assert.rejects(() => brinkHandler.apply({ actor: dancer }), /NoInvestiture/);
  assert.equal(patient.statuses.has('unconscious'), false);
});

test('Injury Regrowth heals the targeted character: 2 Investiture for a temporary injury, 3 for a permanent one', async () => {
  const flesh = injury('Item.flesh', 'flesh_wound', patient);
  injury('Item.perm', 'permanent_injury', patient);
  injury('Item.dead', 'death', patient);
  target(patient);
  assert.deepEqual(regrowable(dancer, patient).map((o) => o.cost), [2, 3]);
  answers.push('Item.flesh');
  const out = await injuryRegrowthHandler.apply({ actor: dancer });
  assert.equal(out.cost, 2);
  assert.equal(flesh.deleted, true);
  assert.equal(currentInvestiture(dancer), 2);
  assert.equal(regrowable(dancer, patient).some((o) => o.cost === 3), false, 'a permanent injury needs 3 and only 2 is left');
});

test('Injury Regrowth acts on the user without a target, and refuses when nothing can be paid', async () => {
  const own = injury('Item.own', 'permanent_injury', dancer);
  answers.push('Item.own');
  await injuryRegrowthHandler.apply({ actor: dancer });
  assert.equal(own.deleted, true);
  assert.equal(currentInvestiture(dancer), 1);
  await assert.rejects(() => injuryRegrowthHandler.apply({ actor: dancer }), /Nothing/);
});

const rolled = (dice) => ({
  options: {},
  dice,
  _total: 0,
  _evaluateTotal() {
    return this.dice.reduce((sum, d) => sum + d.results.reduce((s, r) => s + r.result, 0), 0);
  },
});

test('Reliable Progression raises low Progression dice to the ranks, on the surge talents\' items only', () => {
  const roll = rolled([{ faces: 8, results: [{ result: 1 }, { result: 5 }] }]);
  assert.equal(reliableDice(roll, dancer, { system: { id: 'explosive-growth', power: 'prg' } }), 1);
  assert.deepEqual(roll.dice[0].results.map((r) => r.result), [3, 5]);
  assert.equal(roll._total, 8);
  const other = rolled([{ faces: 8, results: [{ result: 1 }] }]);
  assert.equal(reliableDice(other, dancer, { system: { id: 'strike' } }), 0);
  assert.equal(other.dice[0].results[0].result, 1);
});

test('Reliable Progression runs on the damageRoll hook of the roller and counts a Swift Regeneration roll', () => {
  const roll = rolled([{ faces: 8, results: [{ result: 1 }] }]);
  roll.options.sargasProgressionDice = true;
  registry.dispatch('damageRolled', [roll, { documentName: 'Item', actor: dancer, system: { id: 'regenerate' } }, {}]);
  assert.equal(roll.dice[0].results[0].result, 3);
  const stranger = rolled([{ faces: 8, results: [{ result: 1 }] }]);
  registry.dispatch('damageRolled', [stranger, { documentName: 'Item', actor: patient, system: { id: 'explosive-growth', power: 'prg' } }, {}]);
  assert.equal(stranger.dice[0].results[0].result, 1, 'a character without the talent is not helped');
});

test('Swift Regeneration rolls the Progression die and modifier when that heals more', () => {
  const roll = new FakeRoll('1d6 + 2');
  assert.equal(swiftRegenerate(roll, dancer), '1d8 + 5');
  assert.equal(roll.formula, '1d8 + 5');
  assert.equal(roll.options.sargasProgressionDice, true);
});

test('Swift Regeneration leaves a roll alone when it is not the plain one or is no better', () => {
  assert.equal(swiftRegenerate(new FakeRoll('2d6 + 2'), dancer), null);
  dancer.getSkillMod = () => 0;
  assert.equal(swiftRegenerate(new FakeRoll('1d6 + 5'), dancer), null);
  dancer.system.skills.prg.rank = 1;
  assert.equal(swiftRegenerate(new FakeRoll('1d6 + 2'), dancer), null, 'below 2 ranks');
});

test('only the Regenerate action of the talent owner is changed by the hook', () => {
  const regenerate = { documentName: 'Item', actor: dancer, system: { id: 'regenerate' } };
  const roll = new FakeRoll('1d6 + 2');
  registry.dispatch('preDamageRolled', [roll, regenerate, {}]);
  assert.equal(roll.formula, '1d8 + 5');
  const strike = new FakeRoll('1d6 + 2');
  registry.dispatch('preDamageRolled', [strike, { documentName: 'Item', actor: dancer, system: { id: 'strike' } }, {}]);
  assert.equal(strike.formula, '1d6 + 2');
});

test('Swift Regeneration adds the Progression modifier to injury rolls while there is Investiture', () => {
  const roll = new FakeRoll('1d20 + 2');
  assert.equal(swiftInjuryBonus(roll, dancer), 5);
  assert.equal(roll.formula, '1d20 + 2 + 5');
  const blocked = new FakeRoll('1d20 + 2');
  dancer.system.resources.inv.value = 0;
  assert.equal(swiftInjuryBonus(blocked, dancer), 0);
  assert.equal(blocked.formula, '1d20 + 2');
});

test('the injury roll hook reaches the owner of the talent only', () => {
  const roll = new FakeRoll('1d20 + 2');
  registry.dispatch('preInjuryRoll', [roll, dancer]);
  assert.equal(roll.formula, '1d20 + 2 + 5');
  const other = new FakeRoll('1d20 + 2');
  registry.dispatch('preInjuryRoll', [other, patient]);
  assert.equal(other.formula, '1d20 + 2');
});

test('the Progression features sit in their group with the specified modes', () => {
  assert.deepEqual([fromTheBrink, injuryRegrowth, reliableProgression, swiftRegeneration].map((f) => [f.group, f.defaultMode]), [
    ['surges.progression', 'prompt'],
    ['surges.progression', 'prompt'],
    ['surges.progression', 'auto'],
    ['surges.progression', 'auto'],
  ]);
});
