import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { FORM_IDS, NIGHT_POOL, NIGHT_SIZE, activeFormId, artformMod, relayMod } from '../scripts/rules/singer.js';
import { combineModifiers } from '../scripts/rules/roll-mods.js';
import { HANDBOOK_IDS } from '../scripts/data/handbook-ids.js';
import { clearFeatures } from '../scripts/core/feature-store.js';
import { registry } from '../scripts/core/registry.js';
import { poolSpec, poolValues } from '../scripts/core/d20-pool.js';
import { ignoredConditions, ignoresCondition } from '../scripts/core/condition-ignore.js';
import { blockRecovery, consumeRecoveryBlock, isRecoveryBlocked } from '../scripts/core/recovery-block.js';
import { giveFocus } from '../scripts/core/focus.js';
import { applyCostMods } from '../scripts/rules/consumption.js';
import { runRecover } from '../scripts/features/recover/recover.js';
import { exhausted } from '../scripts/features/conditions/exhausted.js';
import { slowed } from '../scripts/features/conditions/movement.js';
import { ambitiousMind } from '../scripts/features/ancestry/singer/ambitious-mind.js';
import { formsOfDestruction, formsOfExpansion, formsOfFinesse, formsOfMystery, formsOfResolve, formsOfWisdom, lightningHandler, relayFocusHandler, touchHandler } from '../scripts/features/ancestry/singer/forms.js';
import { MODULE_ID } from '../scripts/constants.js';
import { resolved, setupDustbringer, teardownDustbringer } from './helpers/dustbringer.js';
import { uninstallGame } from './helpers/talents.js';

let dust;
let enemy;
let prompts;
let answers;

/** Puts the singer in a form the way the system stores it. @param {string | null} form */
function enterForm(form) {
  const original = dust._baseGetFlag ?? dust.getFlag;
  dust._baseGetFlag = original;
  dust.getFlag = (scope, key) => (scope === 'cosmere-rpg' && key === 'mode.singer-form' ? form : original(scope, key));
}

const talent = (id) => ({ type: 'talent', name: id, system: { id }, effects: [], actor: dust });
const action = (id) => ({ type: 'action', name: id, system: { id }, effects: [], actor: dust });

beforeEach(() => {
  clearFeatures();
  ({ dust, enemy, prompts, answers } = setupDustbringer([exhausted, slowed, formsOfFinesse, formsOfResolve, formsOfWisdom, formsOfDestruction, formsOfExpansion, formsOfMystery, ambitiousMind]));
  dust.items.length = 0;
  for (const id of ['forms-of-finesse', 'forms-of-resolve', 'forms-of-wisdom', 'forms-of-destruction', 'forms-of-expansion', 'forms-of-mystery', 'ambitious-mind']) dust.items.push(talent(id));
  dust.system.movement = { walk: { rate: { derived: 30 } } };
});
afterEach(() => {
  clearFeatures();
  teardownDustbringer();
  uninstallGame();
});

/* --- Rules --- */

test('the active form is the flag value, and nothing when it is unset', () => {
  assert.equal(activeFormId('artform'), 'artform');
  assert.equal(activeFormId(''), null);
  assert.equal(activeFormId(undefined), null);
  assert.equal(activeFormId(3), null);
});

test('every form has a Handbook id entry whose id is its name in lowercase', () => {
  assert.equal(FORM_IDS.length, 14);
  for (const id of FORM_IDS) assert.equal(HANDBOOK_IDS[`form.${id}`]?.id, id);
  for (const id of ['artform', 'nimbleform', 'dullform', 'mateform']) assert.equal(HANDBOOK_IDS[`form.${id}`].verified, true);
});

test('Artform: Crafting is a plain advantage, any other test is an advantage the player switches on', () => {
  const text = { label: 'Artform', optionLabel: 'entertaining' };
  assert.deepEqual(artformMod({ skillId: 'cra' }, text), { advantage: true, label: 'Artform' });
  const other = artformMod({ skillId: 'prs' }, text);
  assert.equal(other.optional.defaultOff, true);
  const entries = [{ featureId: 'f', featureLabel: 'f', modifier: other }];
  assert.equal(combineModifiers(entries, {}).advantageMode, 'none');
  assert.equal(combineModifiers(entries, {}, { enabled: ['artform-entertain'] }).advantageMode, 'advantage');
});

test('Relayform offers its advantage on Agility, Stealth and Thievery tests, and only with a focus to spend', () => {
  const text = { label: 'Relayform', optionLabel: 'focus' };
  for (const skillId of ['agi', 'stl', 'thv']) assert.equal(relayMod({ skillId }, 1, text).optional.id, 'relayform-focus');
  assert.equal(relayMod({ skillId: 'ath' }, 3, text), null);
  assert.equal(relayMod({ skillId: 'agi' }, 0, text), null);
  assert.equal(relayMod({ skillId: 'agi', isAttack: true }, 3, text), null);
});

/* --- Ignoring conditions --- */

test('Workform ignores Exhausted: the penalty goes, the status stays; other forms do not', () => {
  const stacks = [{ system: { stacks: 2 } }];
  const penalty = () => exhausted.rollMods({ actor: dust, matched: stacks });
  enterForm('artform');
  assert.equal(ignoresCondition(dust, 'exhausted'), false);
  assert.equal(penalty().bonus, -2);
  enterForm('workform');
  assert.equal(ignoresCondition(dust, 'exhausted'), true);
  assert.equal(penalty(), null);
  enterForm(null);
  assert.equal(penalty().bonus, -2);
});

test('Relayform ignores Slowed: the halving effect is gone, and it returns out of the form', () => {
  enterForm('warform');
  assert.equal(slowed.effects({ actor: dust }).length, 1);
  enterForm('relayform');
  assert.deepEqual([...ignoredConditions(dust)], ['slowed']);
  assert.deepEqual(slowed.effects({ actor: dust }), []);
  assert.deepEqual(registry.effectsFor(dust).find((entry) => entry.feature.id === 'condition.slowed')?.specs ?? [], []);
});

test('a form only lifts its own condition, and an actor without the talent lifts nothing', () => {
  enterForm('relayform');
  assert.equal(ignoresCondition(dust, 'exhausted'), false);
  dust.items.length = 0;
  assert.equal(ignoresCondition(dust, 'slowed'), false);
});

/* --- Forms of Finesse, Wisdom, Expansion --- */

const mods = (prop, extra = {}) => registry.collect(prop, dust, extra).map((entry) => entry.modifier);

test('Forms of Finesse only works in Artform', () => {
  enterForm('nimbleform');
  assert.deepEqual(mods('rollMods', { skillId: 'cra' }), []);
  enterForm('artform');
  assert.equal(mods('rollMods', { skillId: 'cra' })[0].advantage, true);
});

test('Mediationform makes Aid cost no focus and leaves other actions alone', () => {
  const cost = () => [{ type: 'resource', resource: 'foc', value: { min: 1, max: 1, actual: 1 } }];
  enterForm('mediationform');
  const entries = cost();
  assert.equal(applyCostMods(entries, mods('consumptionMods', { item: action('aid') })), true);
  assert.deepEqual(entries[0].value, { min: 0, max: 0, actual: 0 });
  const other = cost();
  assert.equal(applyCostMods(other, mods('consumptionMods', { item: action('dodge') })), false);
  enterForm('scholarform');
  assert.deepEqual(mods('consumptionMods', { item: action('aid') }), []);
});

test('Relayform: the focus advantage is a dialog switch, and the focus is asked for after a test rolled with it', async () => {
  enterForm('relayform');
  const option = mods('rollMods', { skillId: 'stl' });
  assert.equal(option.length, 1);
  const rolled = (notes) => ({ options: { [MODULE_ID]: { notes } } });
  registry.dispatch('skillRolled', [rolled([{ featureId: 'talent.forms-of-finesse', label: 'x', effects: [] }]), dust, {}]);
  assert.equal(prompts.length, 0, 'a test that did not use the switch costs nothing');
  registry.dispatch('skillRolled', [rolled([{ featureId: 'talent.forms-of-expansion', label: 'x', effects: [{ type: 'advantage', value: 1 }] }]), dust, {}]);
  assert.equal(prompts.filter((p) => p.handler === 'talent.forms-of-expansion.focus').length, 1);
  const out = await relayFocusHandler.apply({ actor: dust });
  assert.equal(dust.system.resources.foc.value, 3);
  await relayFocusHandler.undo({ actor: dust, undoData: out });
  assert.equal(dust.system.resources.foc.value, 4);
  dust.system.resources.foc.value = 0;
  assert.deepEqual(mods('rollMods', { skillId: 'stl' }), [], 'no focus, no option');
  await assert.rejects(() => relayFocusHandler.apply({ actor: dust }), /NoFocus/);
});

/* --- Forms of Destruction --- */

test('Unleash Lightning offers Disoriented on a hit in Stormform, once per target', async () => {
  const message = { id: 'm1', uuid: 'ChatMessage.m1', getFlag: () => undefined };
  enterForm('direform');
  registry.dispatch('attackResolved', [resolved(dust, enemy, 'hit', 'unleash-lightning', message)]);
  assert.equal(prompts.length, 0, 'not in Stormform');
  enterForm('stormform');
  registry.dispatch('attackResolved', [resolved(dust, enemy, 'miss', 'unleash-lightning', message)]);
  registry.dispatch('attackResolved', [resolved(dust, enemy, 'hit', 'strike', message)]);
  assert.equal(prompts.length, 0, 'a miss, or another attack');
  registry.dispatch('attackResolved', [resolved(dust, enemy, 'hit', 'unleash-lightning', message)]);
  registry.dispatch('attackResolved', [resolved(dust, enemy, 'hit', 'unleash-lightning', message)]);
  assert.equal(prompts.length, 1);
  assert.deepEqual(prompts[0].data, { targetUuid: 'Actor.enemy' });
  const out = await lightningHandler.apply({ data: prompts[0].data });
  assert.equal(enemy.statuses.has('disoriented'), true);
  await lightningHandler.undo({ data: prompts[0].data, undoData: out });
  assert.equal(enemy.statuses.has('disoriented'), false);
});

/* --- Forms of Mystery --- */

test('Nightform keeps two prerolled d20s for enemies and allies, only while in that form', () => {
  const spec = poolSpec(NIGHT_POOL);
  assert.equal(spec.size(dust), NIGHT_SIZE);
  assert.deepEqual([...spec.who], ['ally', 'enemy']);
  enterForm('nightform');
  assert.equal(spec.active(dust), true);
  enterForm('workform');
  assert.equal(spec.active(dust), false);
});

test('taking Nightform with an empty pool rolls the two d20s; a pool with numbers left is kept', async () => {
  globalThis.Roll = class {
    async evaluate() {
      this.dice = [{ results: [{ result: 7 }, { result: 13 }] }];
      return this;
    }
    async toMessage() {}
  };
  enterForm('nightform');
  registry.dispatch('modeActivateItem', [{ ...action('nightform'), actor: dust }]);
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.deepEqual(poolValues(dust, NIGHT_POOL), [7, 13]);
  await dust.setFlag(MODULE_ID, 'd20Pools.nightform', [4]);
  registry.dispatch('modeActivateItem', [{ ...action('nightform'), actor: dust }]);
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.deepEqual(poolValues(dust, NIGHT_POOL), [4]);
});

test('Decaying Touch needs Decayform and a target, then pays focus or Investiture and blocks the next recovery', async () => {
  const touch = action('decaying-touch');
  registry.dispatch('useItem', [touch, {}]);
  assert.equal(prompts.length, 0, 'not in Decayform');
  enterForm('decayform');
  registry.dispatch('useItem', [touch, {}]);
  assert.equal(prompts.length, 0, 'no target');
  globalThis.game.user.targets = new Set([{ actor: enemy }]);
  registry.dispatch('useItem', [touch, {}]);
  assert.equal(prompts.length, 1);
  const data = prompts[0].data;
  answers.push('foc');
  const out = await touchHandler.apply({ actor: dust, data });
  assert.equal(dust.system.resources.foc.value, 3);
  assert.equal(isRecoveryBlocked(enemy), true);
  await touchHandler.undo({ actor: dust, data, undoData: out });
  assert.equal(dust.system.resources.foc.value, 4);
  assert.equal(isRecoveryBlocked(enemy), false);
  answers.push('inv');
  await touchHandler.apply({ actor: dust, data });
  assert.equal(dust.system.resources.inv.value, 4);
  assert.equal(isRecoveryBlocked(enemy), true);
});

test('a blocked recovery restores nothing once, and the block is then gone', async () => {
  enemy.system.resources.foc = { value: 1, max: { value: 5 } };
  await blockRecovery(enemy, dust);
  assert.deepEqual(await giveFocus(enemy, 2), { gained: 0, bonus: 0 });
  assert.equal(enemy.system.resources.foc.value, 1);
  assert.equal(isRecoveryBlocked(enemy), false);
  assert.equal(await consumeRecoveryBlock(enemy), false);
  assert.equal((await giveFocus(enemy, 2)).gained, 2);
});

test('a blocked Recover restores nothing and spends the card', async () => {
  dust.system.resources.hea.max = { value: 20 };
  dust.system.resources.foc.max = { value: 8 };
  await blockRecovery(dust, enemy);
  const marked = [];
  const applied = [];
  const input = { actor: dust, message: { uuid: 'ChatMessage.r1' }, total: 6, mode: 'auto' };
  const deps = { apply: async (_actor, split) => applied.push(split), announce: async () => {}, mark: async (_m, value) => marked.push(value) };
  assert.deepEqual(await runRecover(input, deps), { health: 0, focus: 0 });
  assert.equal(applied.length, 0);
  assert.equal(marked[0].applied, true);
  assert.equal(isRecoveryBlocked(dust), false);
  assert.ok((await runRecover(input, deps)).health > 0, 'the next one works');
});

/* --- Ambitious Mind --- */

test('Ambitious Mind adds Cognitive defense +2, unless the Handbook item already has it', () => {
  const [spec] = ambitiousMind.effects({ actor: dust, matched: dust.items.filter((i) => i.system.id === 'ambitious-mind') });
  assert.deepEqual(spec.changes.map((c) => [c.key, c.value]), [['system.defenses.cog.bonus', '2']]);
  const item = { ...talent('ambitious-mind'), effects: [{ transfer: true, changes: [{ key: 'system.defenses.cog.bonus', mode: 2, value: '2' }] }] };
  assert.deepEqual(ambitiousMind.effects({ actor: dust, matched: [item] }), []);
});
